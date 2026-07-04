import sys
import time
import json
import logging
from pathlib import Path

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config
from python.uploader.youtube import YouTubeUploader
from python.uploader.metadata import MetadataCompiler
from python.uploader.history import UploadHistory

logger = logging.getLogger("PipelineUploader")

def add_to_schedule_file(schedule_id: str, title: str, description: str, filename: str, publish_at_utc: str, status: str, progress: float, youtube_url: str = None):
    """Adds or updates a schedule item in both schedule.json and schedules.json."""
    for fn in ["schedule.json", "schedules.json"]:
        path = config.OUTPUT_DIR / fn
        schedules = []
        if path.exists():
            try:
                with open(path, "r", encoding="utf-8") as f:
                    schedules = json.load(f)
                    if not isinstance(schedules, list):
                        schedules = []
            except Exception:
                schedules = []
        
        # Check if item already exists
        exists = False
        for s in schedules:
            if s.get("id") == schedule_id or s.get("filename") == filename:
                s["status"] = status
                s["progress"] = progress
                s["scheduledTime"] = publish_at_utc
                if youtube_url:
                    s["youtubeUrl"] = youtube_url
                exists = True
                break
                
        if not exists:
            schedules.append({
                "id": schedule_id or f"sched-{int(time.time())}",
                "shortId": f"short-{int(time.time())}",
                "title": title,
                "description": description,
                "filename": filename,
                "scheduledTime": publish_at_utc,
                "status": status,
                "progress": progress,
                "youtubeUrl": youtube_url
            })
            
        try:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(schedules, f, indent=2, ensure_ascii=False)
        except Exception as e:
            logger.error(f"Failed to write schedule entry to {fn}: {e}")

class ShortsUploader:
    def __init__(self, max_retries: int = 3, retry_delay: float = 5.0):
        self.max_retries = max_retries
        self.retry_delay = retry_delay
        self.history = UploadHistory()

    def upload_single_short(self, video_path: Path, moment_data: dict, schedule_id: str = None, progress_callback = None, publish_at_utc: str = None) -> dict:
        """
        Processes and uploads a single YouTube Short.
        Compiles AI-generated metadata, handles retries on failures, and updates history logs.
        """
        video_path = Path(video_path)
        logger.info(f"Preparing upload of short: {video_path.name}")
        
        # Compile metadata constraints
        compiled_metadata = MetadataCompiler.compile(moment_data)
        logger.info(f"Compiled metadata Title: '{compiled_metadata['title']}' Category ID: {compiled_metadata['category_id']}")
        
        uploader = YouTubeUploader(schedule_id=schedule_id)
        
        # Perform upload attempt with retry loop
        attempt = 0
        last_result = None
        
        while attempt < self.max_retries:
            attempt += 1
            logger.info(f"Upload attempt {attempt}/{self.max_retries} for {video_path.name}")
            
            # Log Final Metadata details before uploading
            logger.info(f"Final Title: {compiled_metadata['title']}")
            print(f"Final Title: {compiled_metadata['title']}", flush=True)
            logger.info(f"Final Description: {compiled_metadata['description']}")
            print(f"Final Description: {compiled_metadata['description']}", flush=True)
            logger.info(f"Final Tags: {compiled_metadata['tags']}")
            print(f"Final Tags: {compiled_metadata['tags']}", flush=True)
            
            result = uploader.upload_short(
                video_path=video_path,
                title=compiled_metadata["title"],
                description=compiled_metadata["description"],
                tags=compiled_metadata["tags"],
                category_id=compiled_metadata["category_id"],
                progress_callback=progress_callback,
                publish_at_utc=publish_at_utc
            )
            
            if result.get("upload_status") == "completed":
                logger.info(f"✓ Upload succeeded on attempt {attempt}! Video ID: {result['video_id']}")
                self.history.add_entry(
                    video_id=result["video_id"],
                    video_url=result["video_url"],
                    status="completed",
                    local_path=str(video_path),
                    metadata=compiled_metadata
                )
                
                # Update schedule.json and schedules.json databases
                try:
                    sched_id = schedule_id or f"sched-{video_path.stem}"
                    add_to_schedule_file(
                        schedule_id=sched_id,
                        title=compiled_metadata["title"],
                        description=compiled_metadata["description"],
                        filename=video_path.name,
                        publish_at_utc=publish_at_utc,
                        status="completed",
                        progress=100.0,
                        youtube_url=result["video_url"]
                    )
                except Exception as e:
                    logger.warning(f"Could not update schedule database logs: {e}")

                return result
            else:
                last_result = result
                logger.warning(f"Attempt {attempt}/{self.max_retries} failed: {result.get('error', 'Unknown Error')}")
                if attempt < self.max_retries:
                    logger.info(f"Sleeping for {self.retry_delay} seconds before retrying...")
                    time.sleep(self.retry_delay)
                    
        # If all retries failed, log and record failure
        logger.error(f"✗ All {self.max_retries} upload attempts failed for: {video_path.name}")
        self.history.add_entry(
            video_id="",
            video_url="",
            status="failed",
            local_path=str(video_path),
            metadata=compiled_metadata,
            error_msg=last_result.get("error", "All retry attempts exhausted.")
        )
        
        # Log failure state to schedule database
        try:
            sched_id = schedule_id or f"sched-{video_path.stem}"
            add_to_schedule_file(
                schedule_id=sched_id,
                title=compiled_metadata["title"],
                description=compiled_metadata["description"],
                filename=video_path.name,
                publish_at_utc=publish_at_utc,
                status="failed",
                progress=100.0
            )
        except Exception:
            pass

        return last_result

    def upload_batch_shorts(self, items: list) -> list:
        """
        Uploads multiple YouTube Shorts sequentially.
        items: list of dicts containing:
          - "video_path": Path to local cut video clip file.
          - "moment_data": Dictionary of AI-generated moment metadata fields (title, desc, hook, tags, etc.)
          - "schedule_id": Optional string job ID for status updating.
        """
        logger.info(f"Starting batch upload for {len(items)} Shorts...")
        results = []
        
        for idx, item in enumerate(items):
            video_path = Path(item["video_path"])
            moment_data = item["moment_data"]
            schedule_id = item.get("schedule_id")
            publish_at_utc = item.get("publish_at_utc")
            
            logger.info(f"Processing batch item {idx+1}/{len(items)}: {video_path.name}")
            result = self.upload_single_short(
                video_path=video_path,
                moment_data=moment_data,
                schedule_id=schedule_id,
                publish_at_utc=publish_at_utc
            )
            results.append(result)
            
            # Simple cooldown between batch uploads to respect API limits
            if idx + 1 < len(items):
                cooldown = 10.0
                logger.info(f"Waiting {cooldown} seconds before processing the next video...")
                time.sleep(cooldown)
                
        logger.info(f"Batch upload of {len(items)} Shorts complete.")
        return results

if __name__ == "__main__":
    # Setup simple CLI logger
    logging.basicConfig(level=logging.INFO, format="[%(asctime)s] [%(levelname)s] %(message)s")
    
    import argparse
    parser = argparse.ArgumentParser(description="YouTube Batch Uploader Orchestration CLI")
    parser.add_argument("--file", type=str, required=True, help="Video file path")
    parser.add_argument("--title", type=str, required=True, help="Video title")
    parser.add_argument("--desc", type=str, default="", help="Video description")
    
    args = parser.parse_args()
    
    uploader = ShortsUploader()
    res = uploader.upload_single_short(
        video_path=Path(args.file),
        moment_data={
            "title": args.title,
            "description": args.desc,
            "hashtags": ["#shorts", "#viral"],
            "category": "entertainment"
        }
    )
