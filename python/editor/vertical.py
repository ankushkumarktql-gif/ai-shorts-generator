import sys
import os
import json
import subprocess
import time
import logging
from pathlib import Path

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config

logger = logging.getLogger("VerticalConverter")

def check_nvenc_available() -> bool:
    """Helper to check if the h264_nvenc encoder is available in local FFmpeg build."""
    try:
        result = subprocess.run(["ffmpeg", "-encoders"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False)
        return "h264_nvenc" in result.stdout
    except Exception:
        return False

class VerticalConverter:
    def __init__(self, output_dir: Path = None):
        if output_dir is None:
            self.output_dir = config.TEMP_DIR
        else:
            self.output_dir = Path(output_dir)
            
        self.output_dir.mkdir(parents=True, exist_ok=True)

    def _get_dimensions(self, video_path: Path) -> tuple:
        """Probes video dimensions using ffprobe."""
        cmd = [
            "ffprobe",
            "-v", "error",
            "-select_streams", "v:0",
            "-show_entries", "stream=width,height",
            "-of", "json",
            str(video_path)
        ]
        try:
            result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=True)
            data = json.loads(result.stdout)
            streams = data.get("streams", [])
            if streams:
                return int(streams[0]["width"]), int(streams[0]["height"])
        except Exception as e:
            logger.warning(f"ffprobe dimension probe failed for {video_path.name}: {e}")
        return 1920, 1080  # Standard landscape default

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

    def to_portrait(self, video_path: Path, output_name: str, mode: str = "center") -> Path:
        """
        Converts video to vertical 9:16 (1080x1920) format using crop and scale filters.
        Inputs and outputs are verified dynamically.
        """
        # Validate inputs
        video_path = Path(video_path)
        if not video_path.exists():
            logger.error(f"Input video file not found: {video_path}")
            raise FileNotFoundError(f"Source file not found at {video_path}")

        clean_filename = "".join([c if c.isalnum() or c in "._-" else "_" for c in output_name])
        output_path = self.output_dir / f"{clean_filename}_vertical.mp4"

        # Remove existing file
        if output_path.exists():
            try:
                output_path.unlink()
            except Exception as e:
                logger.warning(f"Could not delete existing vertical file: {e}")

        # Probe video dimensions
        w, h = self._get_dimensions(video_path)
        logger.info(f"Converting video {video_path.name} ({w}x{h}) to 9:16 portrait...")

        # Determine if already vertical
        is_already_vertical = (h > w and abs((w / h) - (9 / 16)) < 0.05)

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
            
            # Use GPU scaling (scale_cuda)
            if is_already_vertical:
                filter_str_gpu = "hwupload_cuda,scale_cuda=1080:1920"
                logger.info("Video is already in vertical aspect ratio. Applying GPU scaling only.")
            else:
                filter_str_gpu = "crop=w=ih*9/16:h=ih:x=(iw-ow)/2:y=0,hwupload_cuda,scale_cuda=1080:1920"
                logger.info("Applying landscape-to-portrait centering crop & GPU scale filter chain.")
                
            # Attempt 1: Full GPU Acceleration (GPU decode + GPU scale + GPU encode)
            cmd_gpu_full = [
                "ffmpeg",
                "-hwaccel", "cuda",
                "-i", str(video_path),
                "-vf", filter_str_gpu,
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
            logger.info("Attempting full GPU acceleration (GPU decode + GPU filter + GPU encode)...")
            success, last_gpu_exit_code = self._execute_ffmpeg_lifecycle(cmd_gpu_full, output_path, is_gpu=True)
            
            # Attempt 2: Partial GPU Acceleration (CPU decode + GPU filter/scale + GPU encode) if Attempt 1 fails
            if not success and last_gpu_exit_code != 0:
                logger.warning("Full GPU acceleration failed or was unsupported. Retrying with CPU decode + GPU scaling + GPU encode...")
                cmd_gpu_partial = [
                    "ffmpeg",
                    "-i", str(video_path),
                    "-vf", filter_str_gpu,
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
                
                if is_already_vertical:
                    filter_str_cpu = "scale=1080:1920"
                    logger.info("Video is already in vertical aspect ratio. Applying CPU scaling only.")
                else:
                    filter_str_cpu = "crop=w=ih*9/16:h=ih:x=(iw-ow)/2:y=0,scale=1080:1920"
                    logger.info("Applying landscape-to-portrait centering crop & CPU scale filter chain.")
                    
                cmd_cpu = [
                    "ffmpeg",
                    "-i", str(video_path),
                    "-vf", filter_str_cpu,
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
                
                logger.info("Converting video layout to vertical with CPU (libx264)...")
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

        logger.info(f"Successfully converted to vertical: {output_path}")
        return output_path

if __name__ == "__main__":
    conv = VerticalConverter()
    print("VerticalConverter loaded.")
