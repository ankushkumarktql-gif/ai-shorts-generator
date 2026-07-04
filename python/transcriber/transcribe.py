import sys
import os
import json
import logging
import subprocess
from pathlib import Path
from datetime import timedelta

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config

logger = logging.getLogger("Transcriber")

def get_nvidia_gpu_name() -> str:
    """Detects NVIDIA GPU name dynamically using nvidia-smi."""
    try:
        res = subprocess.run(["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False)
        if res.returncode == 0:
            return res.stdout.strip().split("\n")[0].replace("NVIDIA ", "").replace("GeForce ", "")
    except Exception:
        pass
    return "RTX 3050"

class Transcriber:
    def __init__(self, model_size: str = config.WHISPER_MODEL_SIZE):
        self.model_size = model_size
        self.model = None

        if not config.USE_GPU:
            logger.info("GPU disabled by configuration. Using CPU.")
            self.device = "cpu"
            self.compute_type = "int8"
            from faster_whisper import WhisperModel
            self.model = WhisperModel(self.model_size, device=self.device, compute_type=self.compute_type)
            return

        # CUDA check
        cuda_available = False
        try:
            import ctranslate2 as _ctrans
            if hasattr(_ctrans, "get_cuda_device_count") and _ctrans.get_cuda_device_count() > 0:
                cuda_available = True
        except Exception:
            cuda_available = False

        if cuda_available:
            try:
                self._init_model("cuda")
                return
            except Exception as e:
                if self.model is not None:
                    del self.model
                    self.model = None
                import gc
                gc.collect()
                logger.warning(f"CUDA initialization failed: {e}. Falling back to CPU.")

        # Default/fallback CPU loading
        try:
            self._init_model("cpu")
            logger.info(f"Faster-Whisper model '{self.model_size}' loaded successfully on CPU.")
        except Exception as e:
            logger.error(f"Failed to load WhisperModel on CPU: {e}")
            raise

    def _init_model(self, device: str):
        import gc
        from faster_whisper import WhisperModel

        if hasattr(self, "model") and self.model is not None:
            del self.model
            self.model = None
            gc.collect()

        if device == "cuda":
            self.device = "cuda"
            self.compute_type = "float16"
            self.model = WhisperModel(self.model_size, device=self.device, compute_type=self.compute_type)
            
            # Logs for CUDA initialization success
            gpu_name = get_nvidia_gpu_name()
            logger.info("✓ CUDA initialized successfully")
            logger.info(f"✓ Device: {gpu_name}")
            logger.info(f"✓ Compute Type: {self.compute_type}")
        else:
            self.device = "cpu"
            self.compute_type = "int8"
            self.model = WhisperModel(self.model_size, device=self.device, compute_type=self.compute_type)

    def _get_audio_chunks(self, video_path: Path) -> list:
        """Extracts and splits audio from video into 5-minute WAV chunks using FFmpeg."""
        temp_pattern = config.TEMP_DIR / "chunk_%03d.wav"
        
        # Clean any existing wav chunks first
        for f in config.TEMP_DIR.glob("chunk_*.wav"):
            try:
                f.unlink()
            except Exception:
                pass

        cmd = [
            "ffmpeg",
            "-i", str(video_path),
            "-f", "segment",
            "-segment_time", "300",
            "-c:a", "pcm_s16le",
            "-ar", "16000",
            "-ac", "1",
            "-y",
            str(temp_pattern)
        ]
        
        logger.info(f"Extracting and splitting audio into 5-minute chunks...")
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False)
        if res.returncode != 0:
            raise RuntimeError(f"FFmpeg audio splitting failed: {res.stderr}")

        chunks = sorted(list(config.TEMP_DIR.glob("chunk_*.wav")))
        
        chunk_data = []
        for idx, chunk in enumerate(chunks):
            offset = idx * 300.0
            chunk_data.append((chunk, offset))
            
        return chunk_data

    def transcribe(self, video_path: Path) -> dict:
        """
        Transcribes the video file audio using Faster-Whisper.
        Splits long audio into 5-minute chunks, transcribes them, and merges results.
        Saves transcription to temp/transcript.json.
        """
        video_path = Path(video_path)
        if not video_path.exists():
            logger.error(f"Video input file not found: {video_path}")
            raise FileNotFoundError(f"Input file not found at: {video_path}")

        logger.info(f"Starting audio transcription for: {video_path.name}")
        
        try:
            return self._run_transcription_chunks(video_path)
        except Exception as e:
            if self.device == "cuda":
                # CUDA failed during transcription runtime
                logger.warning(f"CUDA runtime transcription failed: {e}. Falling back to CPU...")
                if self.model is not None:
                    del self.model
                    self.model = None
                import gc
                gc.collect()
                
                # Recreate model on CPU
                try:
                    self._init_model("cpu")
                except Exception as cpu_init_err:
                    logger.error(f"Failed to load WhisperModel on CPU after CUDA fallback: {cpu_init_err}")
                    raise cpu_init_err
                
                # Retry transcription automatically on CPU
                logger.info("Retrying transcription on CPU...")
                return self._run_transcription_chunks(video_path)
            else:
                logger.error(f"Transcription process encountered an error on CPU: {e}")
                raise e

    def _run_transcription_chunks(self, video_path: Path) -> dict:
        """Splits audio, transcribes each chunk, merges results, and cleans up."""
        chunks = self._get_audio_chunks(video_path)
        
        all_segments = []
        full_text_list = []
        
        for chunk_path, offset in chunks:
            logger.info(f"Transcribing audio chunk {chunk_path.name} with time offset {offset}s...")
            segments, info = self.model.transcribe(
                str(chunk_path),
                beam_size=5,
                word_timestamps=True
            )
            
            for segment in segments:
                words = []
                if segment.words:
                    for w in segment.words:
                        words.append({
                            "word": w.word.strip(),
                            "start": round(w.start + offset, 2),
                            "end": round(w.end + offset, 2),
                            "probability": round(w.probability, 2)
                        })
                
                all_segments.append({
                    "start": round(segment.start + offset, 2),
                    "end": round(segment.end + offset, 2),
                    "text": segment.text.strip(),
                    "words": words
                })
                full_text_list.append(segment.text.strip())
                
            # Clean up the chunk file
            try:
                chunk_path.unlink()
            except Exception:
                pass
                
        output_data = {
            "text": " ".join(full_text_list),
            "segments": all_segments
        }
        
        # Save transcription inside config.TEMP_DIR / "transcript.json"
        output_file = config.TEMP_DIR / "transcript.json"
        with open(output_file, "w", encoding="utf-8") as f:
            json.dump(output_data, f, indent=2, ensure_ascii=False)
            
        logger.info(f"Chunked transcription complete. Saved {len(all_segments)} segments to: {output_file}")
        return output_data

if __name__ == "__main__":
    if len(sys.argv) > 1:
        tx = Transcriber()
        tx.transcribe(Path(sys.argv[1]))
    else:
        print("Usage: python transcribe.py <video_path>")
