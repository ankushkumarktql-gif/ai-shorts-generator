import sys
import os
import json
import argparse
import time
import logging
from datetime import datetime, timedelta
from pathlib import Path
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config
from python.uploader.auth import YouTubeAuth

logger = logging.getLogger("YouTubeUploader")

def convert_india_to_utc(time_str: str) -> str:
    """
    Parses a time string from the scheduler and converts it from local India time (Asia/Kolkata) to UTC.
    Asia/Kolkata is UTC+5:30.
    """
    try:
        # Standard cleaning
        cleaned = time_str.replace("T", " ").replace("Z", "")
        if "." in cleaned:
            cleaned = cleaned.split(".")[0]
        dt = datetime.strptime(cleaned, "%Y-%m-%d %H:%M:%S")
        # Subtract 5 hours and 30 minutes to convert to UTC
        utc_dt = dt - timedelta(hours=5, minutes=30)
        return utc_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    except Exception as e:
        logger.warning(f"Could not convert local time to UTC: {e}")
        return None

class YouTubeUploader:
    def __init__(self, schedule_id: str = None):
        self.schedule_id = schedule_id
        self.schedule_file = config.SCHEDULE_FILE
        self.auth = YouTubeAuth()

    def update_schedule_progress(self, progress: float, status: str, error: str = None, video_url: str = None):
        """Updates progress in both schedule.json and schedules.json."""
        for filename in ["schedule.json", "schedules.json"]:
            path = config.OUTPUT_DIR / filename
            try:
                schedules = []
                if path.exists():
                    with open(path, "r", encoding="utf-8") as f:
                        schedules = json.load(f)
                        if not isinstance(schedules, list):
                            schedules = []
                
                updated = False
                for s in schedules:
                    if s.get("id") == self.schedule_id:
                        s["progress"] = round(progress, 1)
                        s["status"] = status
                        if error:
                            s["error"] = error
                        if video_url:
                            s["youtubeUrl"] = video_url
                        if status == "completed":
                            s["uploadedAt"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                        updated = True
                        break
                
                if updated:
                    with open(path, "w", encoding="utf-8") as f:
                        json.dump(schedules, f, indent=2, ensure_ascii=False)
            except Exception as e:
                logger.error(f"Failed to update schedule status in {filename}: {e}")

    def upload_short(self, video_path: Path, title: str, description: str, tags: list = None, category_id: str = "22", progress_callback = None, publish_at_utc: str = None) -> dict:
        """
        Uploads a short vertical video to YouTube.
        Handles authenticating and streaming binary data using the YouTube Data API v3.
        """
        video_path = Path(video_path)
        logger.info(f"Initiating YouTube Shorts upload process for: {video_path.name}")
        
        if not video_path.exists():
            err_msg = f"Video file not found at: {video_path}"
            logger.error(err_msg)
            self.update_schedule_progress(100, "failed", error=err_msg)
            return {
                "video_id": "",
                "video_url": "",
                "upload_status": "failed",
                "upload_time": datetime.now().isoformat(),
                "error": err_msg
            }

        self.update_schedule_progress(5, "uploading")
        
        # Load schedule publish time if schedule_id is provided
        if self.schedule_id and not publish_at_utc:
            try:
                for fn in ["schedule.json", "schedules.json"]:
                    s_path = config.OUTPUT_DIR / fn
                    if s_path.exists():
                        with open(s_path, "r", encoding="utf-8") as f:
                            schedules = json.load(f)
                        for item in schedules:
                            if item.get("id") == self.schedule_id:
                                scheduled_time_str = item.get("scheduledTime")
                                if scheduled_time_str:
                                    publish_at_utc = convert_india_to_utc(scheduled_time_str)
                                    break
                        if publish_at_utc:
                            break
            except Exception as e:
                logger.warning(f"Could not load scheduledTime for schedule_id {self.schedule_id}: {e}")

        # Determine mode from configuration
        mode = getattr(config, "UPLOAD_VISIBILITY", "scheduled").lower()
        if mode not in ["unlisted", "scheduled"]:
            mode = "scheduled"

        # Check if scheduling is enabled and required
        scheduling_required = (mode == "scheduled") and ((self.schedule_id is not None) or (publish_at_utc is not None))
        
        if scheduling_required and not publish_at_utc:
            reason = "publish_at_utc is None or could not be resolved under active scheduling flow."
            logger.error(f"Stopping upload. Reason: {reason}")
            print(f"Stopping upload. Reason: {reason}", flush=True)
            self.update_schedule_progress(100, "failed", error=reason)
            return {
                "video_id": "",
                "video_url": "",
                "upload_status": "failed",
                "upload_time": datetime.now().isoformat(),
                "error": f"Upload stopped: {reason}"
            }

        # Setup status fields based on selected mode
        if mode == "unlisted":
            status_body = {
                "privacyStatus": "unlisted",
                "selfDeclaredMadeForKids": False
            }
            privacy_label = "unlisted"
            publish_time_label = "None"
        else:  # scheduled
            status_body = {
                "privacyStatus": "private",
                "publishAt": publish_at_utc,
                "selfDeclaredMadeForKids": False
            }
            privacy_label = "private"
            publish_time_label = str(publish_at_utc)

        # Get Current IST Time (local system time is IST)
        now_ist = datetime.now().strftime("%Y-%m-%d %I:%M:%S %p")
        
        # Determine Assigned Slot
        assigned_slot = "Unknown"
        if publish_at_utc:
            try:
                utc_cleaned = publish_at_utc.replace("Z", "")
                dt_utc = datetime.fromisoformat(utc_cleaned)
                dt_ist = dt_utc + timedelta(hours=5, minutes=30)
                assigned_slot = dt_ist.strftime("%I:%M %p")
            except Exception:
                pass

        # Check if credentials/client_secrets.json exists. If not, run in simulation mode.
        if not self.auth.client_secrets_path.exists() and not self.auth.token_path.exists():
            logger.warning("client_secrets.json and youtube_token.json not found.")
            logger.info("Running uploader in Simulation Mode to demonstrate progress and status queues...")
            
            logger.info("Uploading...")
            print("Uploading...", flush=True)
            if mode == "scheduled":
                logger.info(f"Current IST Time: {now_ist}")
                print(f"Current IST Time: {now_ist}", flush=True)
                logger.info(f"Assigned Slot: {assigned_slot}")
                print(f"Assigned Slot: {assigned_slot}", flush=True)
                logger.info(f"UTC Publish Time: {publish_at_utc}")
                print(f"UTC Publish Time: {publish_at_utc}", flush=True)
                logger.info("Upload Mode: Scheduled")
                print("Upload Mode: Scheduled", flush=True)
            else:
                logger.info(f"Upload Mode: {mode}")
                print(f"Upload Mode: {mode}", flush=True)
                logger.info(f"Privacy: {privacy_label}")
                print(f"Privacy: {privacy_label}", flush=True)
                logger.info(f"Publish Time: {publish_time_label}")
                print(f"Publish Time: {publish_time_label}", flush=True)

            steps = [20, 50, 80, 100]
            for step in steps:
                time.sleep(1.5)
                status = "completed" if step == 100 else "uploading"
                self.update_schedule_progress(step, status, video_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ" if step == 100 else None)
                if progress_callback:
                    progress_callback(step)
                logger.info(f"Upload simulation progress: {step}%")
            
            logger.info("Upload Complete")
            print("Upload Complete", flush=True)
            if mode == "unlisted":
                logger.info("Status: Unlisted")
                print("Status: Unlisted", flush=True)
            else:
                logger.info("Status: Scheduled")
                print("Status: Scheduled", flush=True)

            # Verification check for Simulation Mode
            if privacy_label != "unlisted" and privacy_label != "private":
                logger.error(f"Simulation Verification Error: privacyStatus is '{privacy_label}'")

            dummy_id = "dQw4w9WgXcQ"
            video_url = f"https://www.youtube.com/watch?v={dummy_id}"
            
            # Log history in simulation mode
            try:
                from python.uploader.history import UploadHistory
                history = UploadHistory()
                orig_title = ""
                orig_channel = ""
                orig_video_url = ""
                orig_channel_url = ""
                orig_meta_path = config.TEMP_DIR / "original_metadata.json"
                if orig_meta_path.exists():
                    try:
                        with open(orig_meta_path, "r", encoding="utf-8") as f:
                            orig_data = json.load(f)
                        orig_title = orig_data.get("original_title", "")
                        orig_channel = orig_data.get("original_channel", "")
                        orig_video_url = orig_data.get("original_video_url", "")
                        orig_channel_url = orig_data.get("original_channel_url", "")
                    except Exception:
                        pass

                history_meta = {
                    "title": title,
                    "description": description,
                    "tags": tags or [],
                    "category_id": category_id,
                    "scheduled_publish_time": publish_at_utc,
                    "original_video_title": orig_title,
                    "original_channel_name": orig_channel,
                    "original_video_url": orig_video_url,
                    "original_channel_url": orig_channel_url
                }

                history.add_entry(
                    video_id=dummy_id,
                    video_url=video_url,
                    status="completed",
                    local_path=str(video_path),
                    metadata=history_meta
                )
                logger.info("✓ Logged upload simulation in history.json")
            except Exception as e:
                logger.warning(f"Could not log upload simulation: {e}")

            return {
                "video_id": dummy_id,
                "video_url": video_url,
                "upload_status": "completed",
                "upload_time": datetime.now().isoformat()
            }

        try:
            logger.info("Credentials found. Initializing OAuth2 handshake...")
            self.update_schedule_progress(15, "uploading")
            creds = self.auth.get_credentials()
            
            self.update_schedule_progress(30, "uploading")
            youtube = build("youtube", "v3", credentials=creds)
            
            logger.info(f"Uploading file: {video_path.resolve()}")
            media = MediaFileUpload(
                str(video_path),
                chunksize=1024 * 1024 * 2,  # 2MB chunks
                resumable=True,
                mimetype="video/mp4"
            )
            
            logger.info("Uploading...")
            print("Uploading...", flush=True)
            if mode == "scheduled":
                logger.info(f"Current IST Time: {now_ist}")
                print(f"Current IST Time: {now_ist}", flush=True)
                logger.info(f"Assigned Slot: {assigned_slot}")
                print(f"Assigned Slot: {assigned_slot}", flush=True)
                logger.info(f"UTC Publish Time: {publish_at_utc}")
                print(f"UTC Publish Time: {publish_at_utc}", flush=True)
                logger.info("Upload Mode: Scheduled")
                print("Upload Mode: Scheduled", flush=True)
            else:
                logger.info(f"Upload Mode: {mode}")
                print(f"Upload Mode: {mode}", flush=True)
                logger.info(f"Privacy: {privacy_label}")
                print(f"Privacy: {privacy_label}", flush=True)
                logger.info(f"Publish Time: {publish_time_label}")
                print(f"Publish Time: {publish_time_label}", flush=True)

            request = youtube.videos().insert(
                part="snippet,status",
                body={
                    "snippet": {
                        "title": title[:100],  # Title must be max 100 chars
                        "description": description,
                        "categoryId": category_id,
                        "tags": tags or ["shorts", "viral"]
                    },
                    "status": status_body
                },
                media_body=media
            )
            
            response = None
            while response is None:
                status, response = request.next_chunk()
                if status:
                    progress_pct = int(status.progress() * 100)
                    logger.info(f"Upload progress: {progress_pct}%")
                    scaled_progress = 30 + int(progress_pct * 0.65)
                    self.update_schedule_progress(scaled_progress, "uploading")
                    if progress_callback:
                        progress_callback(progress_pct)
            
            video_id = response.get("id", "")
            video_url = f"https://www.youtube.com/watch?v={video_id}"
            
            # Verify the returned API response from insert()
            resp_status = response.get("status", {})
            resp_privacy = resp_status.get("privacyStatus", "")
            resp_publish_at = resp_status.get("publishAt", "")
            
            if mode == "unlisted":
                if resp_privacy != "unlisted":
                    logger.error(f"Error: privacyStatus in API response is '{resp_privacy}', expected 'unlisted'")
                if resp_publish_at:
                    logger.error(f"Error: publishAt in API response is '{resp_publish_at}', expected None")
            else:  # scheduled
                if resp_privacy != "private":
                    logger.error(f"Error: privacyStatus in API response is '{resp_privacy}', expected 'private'")
                if publish_at_utc and not resp_publish_at:
                    logger.error("Error: publishAt is missing in API response")
            
            self.update_schedule_progress(100, "completed", video_url=video_url)
            logger.info(f"OAuth2 upload completed successfully! Video ID: {video_id}")
            
            logger.info("Upload Complete")
            print("Upload Complete", flush=True)
            if mode == "unlisted":
                logger.info("Status: Unlisted")
                print("Status: Unlisted", flush=True)
            else:
                logger.info("Status: Scheduled")
                print("Status: Scheduled", flush=True)

            # Retrieve the uploaded video's status using videos.list() and verify status properties
            try:
                list_response = youtube.videos().list(
                    part="status",
                    id=video_id
                ).execute()
                
                logger.info(f"Verification query videos.list response: {list_response}")
                
                items = list_response.get("items", [])
                if items:
                    uploaded_video = items[0]
                    uploaded_status = uploaded_video.get("status", {})
                    verified_privacy = uploaded_status.get("privacyStatus", "")
                    verified_publish_at = uploaded_status.get("publishAt", "")
                    
                    verification_failed = False
                    if mode == "unlisted":
                        if verified_privacy != "unlisted":
                            logger.error(f"Verification failed: privacyStatus is '{verified_privacy}', expected 'unlisted'")
                            verification_failed = True
                        if verified_publish_at:
                            logger.error(f"Verification failed: publishAt is '{verified_publish_at}', expected None")
                            verification_failed = True
                    else:  # scheduled
                        if verified_privacy != "private":
                            logger.error(f"Verification failed: privacyStatus is '{verified_privacy}', expected 'private'")
                            verification_failed = True
                        if publish_at_utc and not verified_publish_at:
                            logger.error("Verification failed: publishAt is missing in status query")
                            verification_failed = True
                        
                    if verification_failed:
                        print("Verification Failed! Exact API Response:", json.dumps(list_response, indent=2), flush=True)
                    else:
                        logger.info("Verification Succeeded: privacyStatus and publishAt match selected mode")
                else:
                    logger.error("Verification failed: no items returned from status query")
                    print("Verification Failed! Exact API Response:", json.dumps(list_response, indent=2), flush=True)
            except Exception as verify_err:
                logger.error(f"Error during status verification list query: {verify_err}")

            # Log history in live mode
            try:
                from python.uploader.history import UploadHistory
                history = UploadHistory()
                orig_title = ""
                orig_channel = ""
                orig_video_url = ""
                orig_channel_url = ""
                orig_meta_path = config.TEMP_DIR / "original_metadata.json"
                if orig_meta_path.exists():
                    try:
                        with open(orig_meta_path, "r", encoding="utf-8") as f:
                            orig_data = json.load(f)
                        orig_title = orig_data.get("original_title", "")
                        orig_channel = orig_data.get("original_channel", "")
                        orig_video_url = orig_data.get("original_video_url", "")
                        orig_channel_url = orig_data.get("original_channel_url", "")
                    except Exception:
                        pass

                history_meta = {
                    "title": title,
                    "description": description,
                    "tags": tags or [],
                    "category_id": category_id,
                    "scheduled_publish_time": publish_at_utc,
                    "original_video_title": orig_title,
                    "original_channel_name": orig_channel,
                    "original_video_url": orig_video_url,
                    "original_channel_url": orig_channel_url
                }

                history.add_entry(
                    video_id=video_id,
                    video_url=video_url,
                    status="completed",
                    local_path=str(video_path),
                    metadata=history_meta
                )
                logger.info("✓ Logged upload details in history.json")
            except Exception as e:
                logger.warning(f"Could not log upload: {e}")

            return {
                "video_id": video_id,
                "video_url": video_url,
                "upload_status": "completed",
                "upload_time": datetime.now().isoformat()
            }
            
        except Exception as e:
            err_msg = f"YouTube API upload failed: {str(e)}"
            logger.error(err_msg)
            self.update_schedule_progress(100, "failed", error=err_msg)
            return {
                "video_id": "",
                "video_url": "",
                "upload_status": "failed",
                "upload_time": datetime.now().isoformat(),
                "error": err_msg
            }

if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="[%(asctime)s] [%(levelname)s] %(message)s")
    
    parser = argparse.ArgumentParser(description="YouTube Data API Video Uploader CLI")
    parser.add_argument("--file", type=str, required=True, help="Video file path")
    parser.add_argument("--title", type=str, required=True, help="Video title")
    parser.add_argument("--desc", type=str, default="", help="Video description")
    parser.add_argument("--category", type=str, default="22", help="YouTube Category ID")
    parser.add_argument("--schedule-id", type=str, help="Local schedule job ID")

    args = parser.parse_args()
    
    uploader = YouTubeUploader(schedule_id=args.schedule_id)
    res = uploader.upload_short(
        video_path=Path(args.file),
        title=args.title,
        description=args.desc,
        category_id=args.category
    )
    print("\n--- Upload Result ---")
    print(json.dumps(res, indent=2))
