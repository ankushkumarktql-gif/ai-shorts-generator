import sys
import os
import subprocess
import time
import logging
from pathlib import Path

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config

logger = logging.getLogger("SubtitleBurner")

def check_nvenc_available() -> bool:
    """Helper to check if the h264_nvenc encoder is available in local FFmpeg build."""
    try:
        result = subprocess.run(["ffmpeg", "-encoders"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False)
        return "h264_nvenc" in result.stdout
    except Exception:
        return False

class SubtitleBurner:
    def __init__(self, output_dir: Path = None):
        if output_dir is None:
            self.output_dir = config.OUTPUT_DIR
        else:
            self.output_dir = Path(output_dir)
            
        self.output_dir.mkdir(parents=True, exist_ok=True)

    def _execute_ffmpeg_lifecycle(self, cmd: list[str], output_path: Path, is_gpu: bool = False) -> tuple[bool, int]:
        """Executes FFmpeg using Popen, polling the lifecycle, streaming logs to UI, and verifying output."""
        cmd_str = " ".join(cmd)
        if is_gpu:
            logger.info("GPU Encoding Started")
            print("GPU Encoding Started", flush=True)
            logger.info(f"Executing GPU FFmpeg command: {cmd_str}")
            print(f"Executing GPU FFmpeg command: {cmd_str}", flush=True)
        else:
            logger.info(f"Executing CPU FFmpeg command: {cmd_str}")
            print(f"Executing CPU FFmpeg command: {cmd_str}", flush=True)
            
        process = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1
        )
        
        # Read stderr line-by-line dynamically while the process is running
        while True:
            line = process.stderr.readline()
            if not line:
                break
            line_str = line.strip()
            if line_str:
                logger.info(f"[FFmpeg] {line_str}")
                print(f"[FFmpeg] {line_str}", flush=True)
                if is_gpu:
                    logger.info("GPU Encoding Running...")
                    print("GPU Encoding Running...", flush=True)
                else:
                    logger.info("CPU Encoding Running...")
                    print("CPU Encoding Running...", flush=True)
        
        # Wait for the process to finish completely
        returncode = process.wait()
        stdout, _ = process.communicate()
        
        logger.info(f"FFmpeg exited with code {returncode}")
        
        if is_gpu:
            logger.info(f"GPU Attempt Return Code: {returncode}")
            logger.info(f"GPU Attempt STDOUT: {stdout}")
            print(f"Return Code: {returncode}", flush=True)
            
        # Display logs in UI console
        if stdout:
            for line in stdout.splitlines():
                logger.info(f"[FFmpeg STDOUT] {line}")
                print(f"[FFmpeg STDOUT] {line}", flush=True)
                
        success = (returncode == 0) and output_path.exists() and (output_path.stat().st_size > 0)
        
        if is_gpu:
            if success:
                logger.info("GPU Encoding Finished")
                logger.info("Using h264_nvenc")
                logger.info("Output Verified")
                print("GPU Encoding Finished", flush=True)
                print("Using h264_nvenc", flush=True)
                print("Output Verified", flush=True)
            else:
                logger.error("GPU Encoding Failed")
                print("GPU Encoding Failed", flush=True)
                
        return success, returncode

    def burn(self, video_path: Path, srt_path: Path, output_name: str) -> Path:
        """
        Burns styled subtitles from an ASS/SRT file onto the vertical video frame using FFmpeg.
        Uses h264_nvenc GPU encoding with automatic CPU fallback.
        """
        # Validate inputs
        video_path = Path(video_path)
        srt_path = Path(srt_path)
        
        if not video_path.exists():
            logger.error(f"Input video file not found for burning: {video_path}")
            raise FileNotFoundError(f"Source file not found at: {video_path}")
        if not srt_path.exists():
            logger.error(f"Subtitle file not found for burning: {srt_path}")
            raise FileNotFoundError(f"Subtitle file not found at: {srt_path}")

        # Clean output name
        clean_filename = "".join([c if c.isalnum() or c in "._-" else "_" for c in output_name])
        output_path = self.output_dir / f"{clean_filename}_final.mp4"

        # Remove existing file
        if output_path.exists():
            try:
                output_path.unlink()
            except Exception as e:
                logger.warning(f"Could not delete existing final file: {e}")

        # Escape backslashes and colons for Windows FFmpeg subtitles filter
        escaped_srt = str(srt_path.resolve()).replace("\\", "/").replace(":", "\\:")

        # If it is an ASS file, we use styling built into the file. Otherwise, apply default SRT styles.
        if srt_path.suffix.lower() == ".ass":
            vf_filter = f"subtitles='{escaped_srt}'"
        else:
            force_style = (
                "Fontname=Impact,"
                "Fontsize=22,"
                "PrimaryColour=&H0000FFFF,"
                "OutlineColour=&H00000000,"
                "BorderStyle=1,"
                "Outline=2.5,"
                "Shadow=0,"
                "Alignment=2,"
                "MarginV=140"
            )
            vf_filter = f"subtitles='{escaped_srt}':force_style='{force_style}'"

        # Check NVENC GPU availability
        nvenc_available = check_nvenc_available()
        success = False
        gpu_attempted = False
        last_gpu_exit_code = 0

        if nvenc_available:
            logger.info("✓ NVIDIA GPU detected")
            logger.info("✓ Using h264_nvenc")
            logger.info("✓ GPU Encoding Enabled")
            logger.info("Encoder: h264_nvenc")
            
            # Attempt 1: Full GPU Acceleration (GPU decode + subtitle filter + GPU encode)
            cmd_gpu_full = [
                "ffmpeg",
                "-hwaccel", "cuda",
                "-i", str(video_path),
                "-vf", vf_filter,
                "-c:v", "h264_nvenc",
                "-preset", "fast",
                "-cq", "20",
                "-c:a", "aac",
                "-b:a", "192k",
                "-movflags", "+faststart",
                "-y",
                str(output_path)
            ]
            
            gpu_attempted = True
            logger.info("Attempting full GPU acceleration (GPU decode + GPU subtitle filter + GPU encode)...")
            success, last_gpu_exit_code = self._execute_ffmpeg_lifecycle(cmd_gpu_full, output_path, is_gpu=True)
            
            # Attempt 2: Partial GPU Acceleration (CPU decode + GPU subtitle filter + GPU encode) if Attempt 1 fails
            if not success and last_gpu_exit_code != 0:
                logger.warning("Full GPU acceleration failed or was unsupported. Retrying with CPU decode + GPU subtitle filter + GPU encode...")
                cmd_gpu_partial = [
                    "ffmpeg",
                    "-i", str(video_path),
                    "-vf", vf_filter,
                    "-c:v", "h264_nvenc",
                    "-preset", "fast",
                    "-cq", "20",
                    "-c:a", "aac",
                    "-b:a", "192k",
                    "-movflags", "+faststart",
                    "-y",
                    str(output_path)
                ]
                success, last_gpu_exit_code = self._execute_ffmpeg_lifecycle(cmd_gpu_partial, output_path, is_gpu=True)

        if not success:
            should_fallback = True
            if gpu_attempted and last_gpu_exit_code == 0:
                should_fallback = False
                
            if should_fallback:
                logger.info("✓ Falling back to libx264")
                
                cmd_cpu = [
                    "ffmpeg",
                    "-i", str(video_path),
                    "-vf", vf_filter,
                    "-c:v", "libx264",
                    "-preset", "fast",
                    "-crf", "20",
                    "-c:a", "aac",
                    "-b:a", "192k",
                    "-movflags", "+faststart",
                    "-threads", "0",
                    "-y",
                    str(output_path)
                ]
                
                logger.info(f"Burning subtitles onto video with CPU (libx264)...")
                success, cpu_exit_code = self._execute_ffmpeg_lifecycle(cmd_cpu, output_path, is_gpu=False)

        if not success:
            raise RuntimeError("Pipeline failed: FFmpeg command returned error")

        # Runtime verification of encoding output
        try:
            probe = subprocess.run(
                ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "default=noprint_wrappers=1:nocSummary=1", str(output_path)],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False
            )
            codec = probe.stdout.strip().replace("codec_name=", "")
            logger.info(f"Verified output video stream codec is: {codec}")
        except Exception as e:
            logger.warning(f"Could not run ffprobe codec verification: {e}")

        logger.info(f"Successfully created subbed vertical video: {output_path} ({round(output_path.stat().st_size / (1024 * 1024), 2)} MB)")
        return output_path

if __name__ == "__main__":
    burner = SubtitleBurner()
    print("SubtitleBurner loaded.")
