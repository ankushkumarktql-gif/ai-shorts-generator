import sys
import os
import logging
import time
import json
from pathlib import Path
import yt_dlp

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config

logger = logging.getLogger("Downloader")

class Downloader:
    def __init__(self, output_dir: Path = config.TEMP_DIR):
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)

    def _progress_hook(self, d):
        """Callback to log and print yt-dlp downloading stats (percentage, speed, ETA) for the UI console."""
        if d['status'] == 'downloading':
            percent = d.get('_percent_str', '0.0%').strip()
            speed = d.get('_speed_str', 'unknown speed').strip()
            eta = d.get('_eta_str', 'unknown ETA').strip()
            
            log_msg = f"[DOWNLOAD_PROGRESS] Percent: {percent} | Speed: {speed} | ETA: {eta}"
            
            # Print to stdout for Next.js subprocess stdout listeners
            sys.stdout.write(f"\r{log_msg}\n")
            sys.stdout.flush()
            
            # Log locally
            logger.info(log_msg)
        elif d['status'] == 'finished':
            logger.info("yt-dlp file download phase finished. Merging formats...")

    def extract_and_save_metadata(self, url: str):
        """Extracts and saves original video metadata to temp/original_metadata.json."""
        logger.info(f"Extracting original video metadata for: {url}")
        try:
            opts = {
                'quiet': True,
                'no_warnings': True,
                'noplaylist': True,
            }
            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(url, download=False)
                metadata = {
                    "original_title": info.get("title", ""),
                    "original_channel": info.get("uploader", ""),
                    "original_video_url": info.get("webpage_url", url),
                    "original_channel_url": info.get("uploader_url", "")
                }
                metadata_file = self.output_dir / "original_metadata.json"
                with open(metadata_file, "w", encoding="utf-8") as f:
                    json.dump(metadata, f, indent=2, ensure_ascii=False)
                logger.info(f"✓ Saved original video metadata: {metadata}")
        except Exception as e:
            logger.warning(f"Could not extract original video metadata: {e}")

    def download(self, url: str) -> Path:
        """
        Downloads a video from YouTube using yt-dlp.
        Applies socket timeouts, retries, resume logic, and fallback client switches.
        """
        if not url or not str(url).strip():
            logger.error("Empty download URL received.")
            raise ValueError("URL cannot be empty.")
            
        logger.info(f"Starting resilient download process for: {url}")
        output_path = self.output_dir / "video.mp4"
        
        # Remove existing file if present
        if output_path.exists():
            try:
                output_path.unlink()
            except Exception as e:
                logger.warning(f"Could not delete existing video: {e}")

        # Extract and save metadata first
        self.extract_and_save_metadata(url)

        # Base yt-dlp options (latest specifications)
        base_opts = {
            'format': 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
            'outtmpl': str(self.output_dir / "video"), #Stem name
            'merge_output_format': 'mp4',
            'overwrites': True,
            'noplaylist': True,
            'quiet': True,
            'no_warnings': True,
            'continuedl': True,          # Resume interrupted downloads
            'socket_timeout': 300,        # 300 seconds socket timeout
            'retries': 5,                 # Retry failed socket drops 5 times
            'progress_hooks': [self._progress_hook],
        }

        # Execution fallbacks chain
        attempts = [
            {"name": "Standard Web Client", "opts": base_opts},
            {
                "name": "Android Client Extractor",
                "opts": {
                    **base_opts,
                    "extractor_args": {"youtube": {"client": ["android"]}}
                }
            },
            {
                "name": "Combined Format Fallback (Best)",
                "opts": {
                    **base_opts,
                    "format": "best", # Mergeless best combined streams
                    "extractor_args": {"youtube": {"client": ["android", "ios"]}}
                }
            }
        ]

        last_error = None
        for idx, attempt in enumerate(attempts):
            try:
                logger.info(f"Running download attempt {idx+1}/{len(attempts)} using: {attempt['name']}...")
                
                with yt_dlp.YoutubeDL(attempt["opts"]) as ydl:
                    ydl.download([url])
                
                # Check for output file
                if not output_path.exists():
                    # Handle renaming webm/mkv outputs
                    for file_path in self.output_dir.glob("video.*"):
                        if file_path.suffix in [".mkv", ".webm", ".mp4"]:
                            if file_path.suffix != ".mp4":
                                logger.info(f"Renaming {file_path.name} format to video.mp4")
                                file_path.rename(output_path)
                                break

                if output_path.exists() and output_path.stat().st_size > 0:
                    logger.info(f"Download successful via {attempt['name']}. File saved: {output_path} ({round(output_path.stat().st_size / (1024*1024), 2)} MB)")
                    return output_path
                
            except Exception as e:
                logger.warning(f"Download attempt failed using {attempt['name']}: {e}")
                last_error = e
                # Pause short window before switching clients
                time.sleep(2)

        # If all extraction options failed
        error_msg = f"All YouTube extraction methods failed. Final error: {last_error}"
        logger.error(error_msg)
        raise RuntimeError(error_msg)

if __name__ == "__main__":
    if len(sys.argv) > 1:
        dl = Downloader()
        try:
            dl.download(sys.argv[1])
        except Exception as e:
            print(f"FAILED: {e}")
            sys.exit(1)
    else:
        print("Usage: python download.py <youtube_url>")
