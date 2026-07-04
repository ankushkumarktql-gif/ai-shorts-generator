import sys
import os
import time
import argparse
import shutil
import json
import logging
from datetime import datetime, timedelta
from pathlib import Path

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config
from python.downloader.download import Downloader
from python.transcriber.transcribe import Transcriber
from python.groq.analyze import GroqAnalyzer
from python.editor.cut import VideoCutter
from python.editor.vertical import VerticalConverter
from python.editor.burn_subtitles import SubtitleBurner
from python.subtitles.subtitle import SubtitleGenerator

logger = logging.getLogger("PipelineAgent")

global_progress = 0.0

def update_progress(progress: float, status: str, message: str):
    """Writes the current progress status and percentage to temp/progress.json for frontend polling."""
    global global_progress
    global_progress = progress
    progress_file = config.TEMP_DIR / "progress.json"
    data = {
        "progress": round(progress, 1),
        "status": status,
        "message": message,
        "timestamp": datetime.now().isoformat()
    }
    try:
        with open(progress_file, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
    except Exception as e:
        logger.warning(f"Failed to update progress file: {e}")

def save_metadata(clip_metadata: dict):
    """Appends generated clip properties to output/metadata.json."""
    metadata_file = config.OUTPUT_DIR / "metadata.json"
    history = []
    
    if metadata_file.exists():
        try:
            with open(metadata_file, "r", encoding="utf-8") as f:
                history = json.load(f)
                if not isinstance(history, list):
                    history = []
        except Exception as e:
            logger.warning(f"Could not read existing metadata.json: {e}. Resetting database.")
            
    history.append(clip_metadata)
    
    try:
        with open(metadata_file, "w", encoding="utf-8") as f:
            json.dump(history, f, indent=2, ensure_ascii=False)
        logger.info(f"Saved clip metadata properties to {metadata_file}")
    except Exception as e:
        logger.error(f"Failed to write metadata file: {e}")

def check_and_clean_temp(source: str):
    """
    Checks if the source has changed. If so, clears the temp directory
    (except pipeline.lock) to prevent cache cross-contamination between different video jobs.
    """
    source_info_path = config.TEMP_DIR / "source_info.json"
    source_str = str(source).strip()
    
    should_clean = True
    if source_info_path.exists():
        try:
            with open(source_info_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                if data.get("source") == source_str:
                    should_clean = False
        except Exception:
            pass
            
    if should_clean:
        logger.info("New generation source detected. Clearing temporary files to prevent cross-job contamination...")
        # Clear temp files
        for item in config.TEMP_DIR.glob("*"):
            if item.is_file() and item.name != "pipeline.lock":
                try:
                    item.unlink()
                except Exception as e:
                    logger.warning(f"Could not delete temp file {item.name}: {e}")
                    
        # Write new source info
        try:
            with open(source_info_path, "w", encoding="utf-8") as f:
                json.dump({"source": source_str, "timestamp": time.time()}, f)
        except Exception as e:
            logger.warning(f"Could not write source_info.json: {e}")
    else:
        logger.info("Same generation source detected. Utilizing cached intermediate steps for error recovery...")

def get_clip_publish_times(num_clips: int) -> list:
    """
    Computes local and UTC scheduled publish times for clip indexes.
    Loads slots from output/scheduler_settings.json, or falls back to standard slots:
      Slot 0: 04:00 AM
      Slot 1: 07:00 PM
      Slot 2: 11:00 PM
    Returns a list of dicts with keys 'local' and 'utc'.
    """
    slots = ["04:00 AM", "07:00 PM", "11:00 PM"]
    settings_file = Path("output/scheduler_settings.json")
    if settings_file.exists():
        try:
            with open(settings_file, "r", encoding="utf-8") as f:
                data = json.load(f)
                custom = data.get("slots", [])
                if custom:
                    slots = custom
        except Exception:
            pass
            
    parsed_slots = []
    for slot_str in slots:
        parts = slot_str.strip().split()
        time_parts = parts[0].split(":")
        hour = int(time_parts[0])
        minute = int(time_parts[1]) if len(time_parts) > 1 else 0
        is_pm = len(parts) > 1 and parts[1].upper() == "PM"
        if is_pm and hour < 12:
            hour += 12
        if not is_pm and hour == 12:
            hour = 0
        parsed_slots.append({"hour": hour, "minute": minute, "original": slot_str})
        
    existing_timestamps = set()
    # Check both schedule databases to verify conflicts
    for fn in ["schedule.json", "schedules.json"]:
        schedules_file = config.OUTPUT_DIR / fn
        if schedules_file.exists():
            try:
                with open(schedules_file, "r", encoding="utf-8") as f:
                    schedules = json.load(f)
                    for item in schedules:
                        if item.get("status") in ["pending", "uploading", "completed"] and item.get("scheduledTime"):
                            dt = datetime.fromisoformat(item["scheduledTime"].replace("Z", "+00:00"))
                            dt = dt.replace(second=0, microsecond=0)
                            existing_timestamps.add(dt.timestamp())
            except Exception:
                pass
            
    now = datetime.now()
    chosen_timestamps = set()
    results = []
    
    start_day = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    
    for i in range(num_clips):
        scheduled_dt = None
        day_offset = 0
        
        while not scheduled_dt:
            target_day = start_day + timedelta(days=day_offset)
            for slot in parsed_slots:
                target_dt = target_day.replace(hour=slot["hour"], minute=slot["minute"], second=0, microsecond=0)
                
                # Convert target_dt to UTC timestamp for overlap checking
                utc_dt = target_dt - timedelta(hours=5, minutes=30)
                ts = utc_dt.timestamp()
                
                is_future = ts > now.timestamp()
                is_occupied = (ts in existing_timestamps) or (ts in chosen_timestamps)
                
                if is_future and not is_occupied:
                    scheduled_dt = target_dt
                    chosen_timestamps.add(ts)
                    break
            
            if not scheduled_dt:
                day_offset += 1
            
        local_time_str = scheduled_dt.strftime("%Y-%m-%d %H:%M:%S")
        utc_dt = scheduled_dt - timedelta(hours=5, minutes=30)
        utc_time_str = utc_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        
        results.append({
            "local": local_time_str,
            "utc": utc_time_str
        })
        
    return results

def run_pipeline(source: str, is_url: bool, crop_mode: str):
    logger.info("=" * 70)
    logger.info("           AI SHORTS GENERATOR SaaS - PIPELINE STARTED           ")
    logger.info("=" * 70)
    
    # 0. Check and validate system configurations
    config.validate_config()
    config.TEMP_DIR.mkdir(parents=True, exist_ok=True)
    config.OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    
    # Log GPU Found banner on startup if GPU available
    try:
        from python.transcriber.transcribe import get_nvidia_gpu_name
        gpu_name = get_nvidia_gpu_name()
        logger.info("✓ GPU Found")
        logger.info(f"GPU Name: {gpu_name}")
        logger.info("CUDA Enabled")
        logger.info("Whisper GPU Enabled")
        logger.info("FFmpeg NVENC Enabled")
        
        sys.stdout.write("✓ GPU Found\n")
        sys.stdout.write(f"GPU Name: {gpu_name}\n")
        sys.stdout.write("CUDA Enabled\n")
        sys.stdout.write("Whisper GPU Enabled\n")
        sys.stdout.write("FFmpeg NVENC Enabled\n")
        sys.stdout.flush()
    except Exception:
        pass
    
    # Check if job is already running
    lock_file = config.TEMP_DIR / "pipeline.lock"
    is_running_job = False
    if lock_file.exists():
        try:
            pid = int(lock_file.read_text().strip())
            if pid != os.getpid():
                # Check if process exists in OS by sending signal 0
                os.kill(pid, 0)
                is_running_job = True
        except Exception:
            # PID does not exist or os.kill threw an error (process is dead)
            pass

    if is_running_job:
        logger.error("Another processing job is currently running (pipeline.lock is active).")
        update_progress(0, "failed", "Another generation job is already active. Please wait.")
        sys.exit(1)
        
    # Write lock file containing current python process PID
    try:
        lock_file.write_text(str(os.getpid()))
    except Exception as e:
        logger.warning(f"Could not write pipeline lock file: {e}")

    # Check and clean temp if source changed
    check_and_clean_temp(source)

    temp_video_path = config.TEMP_DIR / "video.mp4"
    update_progress(0, "starting", "Initializing pipeline configurations...")

    try:
        # 1. Download YouTube video or Copy local video
        if is_url:
            if temp_video_path.exists() and temp_video_path.stat().st_size > 0:
                logger.info("Found existing video.mp4. Skipping download stage.")
                update_progress(20, "downloading", "Resuming pipeline: video download skipped...")
            else:
                update_progress(5, "downloading", "Downloading video from YouTube (yt-dlp)...")
                downloader = Downloader()
                downloader.download(source)
        else:
            update_progress(5, "downloading", "Staging local source file...")
            local_path = Path(source)
            if not local_path.exists():
                raise FileNotFoundError(f"Local file does not exist at: {local_path}")
            
            # Copy file to temp/video.mp4 to keep pipeline paths consistent
            if local_path.resolve() != temp_video_path.resolve():
                logger.info(f"Copying video file to {temp_video_path}...")
                shutil.copy(str(local_path), str(temp_video_path))
                
        if not temp_video_path.exists():
            raise FileNotFoundError("Stage failed: temp/video.mp4 is missing.")

        # 2. Transcribe video using Faster-Whisper
        transcript_json_path = config.TEMP_DIR / "transcript.json"
        if transcript_json_path.exists() and transcript_json_path.stat().st_size > 0:
            logger.info("Found existing transcript.json. Skipping transcription stage.")
            update_progress(45, "transcribing", "Resuming pipeline: transcription skipped...")
            with open(transcript_json_path, "r", encoding="utf-8") as f:
                transcription = json.load(f)
        else:
            update_progress(20, "transcribing", "Transcribing audio channel using Faster-Whisper...")
            transcriber = Transcriber()
            transcription = transcriber.transcribe(temp_video_path)

        # 3. Analyze transcript with Groq for viral moments
        analysis_json_path = config.TEMP_DIR / "analysis.json"
        if analysis_json_path.exists() and analysis_json_path.stat().st_size > 0:
            logger.info("Found existing analysis.json. Skipping Groq analysis stage.")
            update_progress(50, "analyzing", "Resuming pipeline: Groq analysis skipped...")
            with open(analysis_json_path, "r", encoding="utf-8") as f:
                viral_moments = json.load(f)
        else:
            update_progress(45, "analyzing", "Analyzing transcription highlights with Groq API...")
            analyzer = GroqAnalyzer()
            viral_moments = analyzer.analyze_transcript(transcription)
            with open(analysis_json_path, "w", encoding="utf-8") as f:
                json.dump(viral_moments, f, indent=2, ensure_ascii=False)

        # Ensure viral_moments is structured as a list
        if isinstance(viral_moments, dict):
            viral_moments = viral_moments.get("moments", [])

        # Instantiate editing submodules
        cutter = VideoCutter()
        subtitle_gen = SubtitleGenerator()
        verticalizer = VerticalConverter()
        burner = SubtitleBurner()

        # Import ShortsUploader for YouTube uploading
        from python.uploader.uploader import ShortsUploader
        uploader = ShortsUploader()

        final_clips = []
        num_moments = len(viral_moments)
        
        logger.info(f"Total clips detected: {num_moments}")
        print(f"Total clips detected: {num_moments}", flush=True)

        # Compute scheduled publish times for all clips
        publish_times = get_clip_publish_times(num_moments)
        
        # Load upload history to check for previously assigned slots
        from python.uploader.history import UploadHistory
        history = UploadHistory()
        history_entries = history.get_all()

        for idx, moment in enumerate(viral_moments):
            title = moment["title"]
            safe_title = "".join([c if c.isalnum() else "_" for c in title.lower().replace(" ", "_")])
            segment_basename = f"clip_{idx+1}_{safe_title}"
            final_clip_name = f"{segment_basename}_final.mp4"
            
            # Look up previously assigned slot in history database to prevent changing it on rerun
            already_scheduled_time = None
            for entry in history_entries:
                entry_meta = entry.get("metadata", {})
                entry_filename = Path(entry.get("local_path", "")).name
                if entry_filename == final_clip_name:
                    already_scheduled_time = entry_meta.get("scheduled_publish_time") or entry.get("scheduled_publish_time")
                    if already_scheduled_time:
                        break
                        
            if already_scheduled_time:
                logger.info(f"Reusing already scheduled publish time for clip {idx+1} from history.json: {already_scheduled_time}")
                publish_times[idx]["utc"] = already_scheduled_time
                # Convert back to local time coordinates for logs
                try:
                    utc_cleaned = already_scheduled_time.replace("Z", "")
                    dt_utc = datetime.fromisoformat(utc_cleaned)
                    dt_ist = dt_utc + timedelta(hours=5, minutes=30)
                    publish_times[idx]["local"] = dt_ist.strftime("%Y-%m-%d %H:%M:%S")
                except Exception:
                    pass

        # Print all Clip assignments
        for idx in range(num_moments):
            logger.info(f"Clip {idx+1}")
            logger.info(f"Local Time: {publish_times[idx]['local']}")
            logger.info(f"UTC Time: {publish_times[idx]['utc']}")
            print(f"Clip {idx+1}", flush=True)
            print(f"Local Time: {publish_times[idx]['local']}", flush=True)
            print(f"UTC Time: {publish_times[idx]['utc']}", flush=True)

        # Process each viral segment (iterate through ALL clips)
        for idx, moment in enumerate(viral_moments):
            title = moment["title"]
            start = moment["start_time"]
            end = moment["end_time"]
            score = moment.get("viral_score", moment.get("score", 75))
            duration = end - start
            
            publish_at_utc = publish_times[idx]["utc"]
            
            # Verify publish_at_utc is never None
            if not publish_at_utc:
                reason = "publish_at_utc is missing or None under scheduling parameters."
                logger.error(f"Stopping pipeline. Reason: {reason}")
                print(f"Stopping pipeline. Reason: {reason}", flush=True)
                raise ValueError(f"Pipeline stopped: {reason}")
            
            logger.info(f"Processing clip {idx+1}/{num_moments}")
            print(f"Processing clip {idx+1}/{num_moments}", flush=True)
            logger.info(f"Clip Details: '{title}' ({start}s - {end}s)")
            
            safe_title = "".join([c if c.isalnum() else "_" for c in title.lower().replace(" ", "_")])
            segment_basename = f"clip_{idx+1}_{safe_title}"

            step_weight = 48.0 / num_moments
            render_weight = step_weight * 0.60
            upload_weight = step_weight * 0.40
            
            base_p = 50.0 + idx * step_weight
            base_upload_p = base_p + render_weight

            final_clip_name = f"{segment_basename}_final.mp4"
            final_clip = config.OUTPUT_DIR / final_clip_name
            
            # Check if this clip was already fully rendered (for error recovery)
            if final_clip.exists() and final_clip.stat().st_size > 0:
                logger.info(f"Clip {idx+1}/{num_moments} already rendered successfully. Skipping rendering stage.")
                update_progress(base_upload_p, "rendering", f"Resuming pipeline: clip {idx+1} render skipped...")
            else:
                # 4. Cut selected clip using FFmpeg
                update_progress(base_p, "cutting", f"Slicing clip {idx+1}/{num_moments}...")
                cut_clip = cutter.cut_segment(
                    video_path=temp_video_path,
                    start_time=start,
                    end_time=end,
                    output_name=segment_basename
                )

                # 5. Generate SRT subtitles
                update_progress(base_p + render_weight * 0.25, "subtitling", f"Formatting subtitle timings for clip {idx+1}...")
                srt_file = subtitle_gen.generate_srt(
                    transcript_path=transcript_json_path,
                    start_time=start,
                    end_time=end,
                    output_name=segment_basename
                )

                # 6. Convert clip into 1080x1920 (9:16) portrait format
                update_progress(base_p + render_weight * 0.5, "verticalizing", f"Converting layout to vertical for clip {idx+1}...")
                vertical_clip = verticalizer.to_portrait(
                    video_path=cut_clip,
                    output_name=segment_basename,
                    mode=crop_mode
                )

                # 7. Burn subtitles onto vertical video using FFmpeg
                update_progress(base_p + render_weight * 0.75, "burning", f"Rendering styled captions onto clip {idx+1}...")
                final_clip = burner.burn(
                    video_path=vertical_clip,
                    srt_path=srt_file,
                    output_name=f"{segment_basename}_final"
                )

            # Check if this clip has already been successfully uploaded in a prior run
            already_uploaded = False
            youtube_video_id = ""
            youtube_url = ""
            upload_status = "pending"
            
            metadata_file = config.OUTPUT_DIR / "metadata.json"
            if metadata_file.exists():
                try:
                    with open(metadata_file, "r", encoding="utf-8") as f:
                        history_metadata = json.load(f)
                        for item in history_metadata:
                            if item.get("filename") == final_clip.name and item.get("youtubeUrl"):
                                already_uploaded = True
                                youtube_video_id = item.get("youtube_video_id", "")
                                youtube_url = item.get("youtubeUrl", "")
                                upload_status = item.get("upload_status", "completed")
                                logger.info(f"Clip {idx+1}/{num_moments} already uploaded: {youtube_url}")
                                break
                except Exception:
                    pass

            if already_uploaded:
                update_progress(base_p + step_weight, "uploading", f"Resuming pipeline: clip {idx+1} upload skipped...")
            else:
                # 8. Upload to YouTube
                update_progress(base_upload_p, "uploading", f"Uploading clip {idx+1}/{num_moments} to YouTube...")
                
                def progress_cb(pct):
                    current_progress = base_upload_p + (pct / 100.0) * upload_weight
                    update_progress(
                        current_progress, 
                        "uploading", 
                        f"Uploading clip {idx+1}/{num_moments} to YouTube ({pct}%)..."
                    )
                
                # Feed scheduled publish time parameters to uploader
                moment["scheduled_publish_time"] = publish_at_utc
                
                upload_result = uploader.upload_single_short(
                    video_path=final_clip,
                    moment_data=moment,
                    progress_callback=progress_cb,
                    publish_at_utc=publish_at_utc
                )
                
                youtube_video_id = upload_result.get("video_id", "")
                youtube_url = upload_result.get("video_url", "")
                upload_status = upload_result.get("upload_status", "failed")
                
                # Clean up temporary files only if upload succeeded
                if upload_status == "completed":
                    try:
                        for suffix in [".mp4", ".srt"]:
                            temp_cut = config.TEMP_DIR / f"{segment_basename}{suffix}"
                            if temp_cut.exists():
                                temp_cut.unlink()
                            temp_vertical = config.TEMP_DIR / f"{segment_basename}_vertical{suffix}"
                            if temp_vertical.exists():
                                temp_vertical.unlink()
                    except Exception as e:
                        logger.warning(f"Failed to clean up temporary files for {segment_basename}: {e}")
                else:
                    logger.warning(f"YouTube upload failed for {final_clip.name}. Retaining all temp files.")

            # Load original video metadata if exists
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

            # Track output metadata file paths
            clip_id = f"clip-{int(datetime.now().timestamp())}-{idx+1}"
            metadata = {
                "id": clip_id,
                "title": title,
                "description": moment.get("description", ""),
                "hashtags": moment.get("hashtags", []),
                "duration": f"0:{int(duration):02d}",
                "score": score,
                "confidence_score": moment.get("confidence_score", 80),
                "estimated_audience": moment.get("estimated_audience", "Global"),
                "recommended_upload_time": moment.get("recommended_upload_time", "07:30 PM IST"),
                "scheduled_publish_time": publish_at_utc,
                "hook": moment.get("hook", ""),
                "category": moment.get("category", "educational"),
                "filename": final_clip.name,
                "videoUrl": f"/api/download?filename={final_clip.name}",
                "youtube_video_id": youtube_video_id,
                "youtubeUrl": youtube_url,
                "upload_status": upload_status,
                "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "original_video_title": orig_title,
                "original_channel_name": orig_channel,
                "original_video_url": orig_video_url,
                "original_channel_url": orig_channel_url
            }
            
            save_metadata(metadata)
            final_clips.append(final_clip)

        # 8. Complete pipeline
        logger.info("=" * 70)
        logger.info(f"PIPELINE COMPLETE. Generated {len(final_clips)} vertical clips inside {config.OUTPUT_DIR}.")
        logger.info("=" * 70)
        
        # Save a copy of analysis.json to output directory before cleanup
        if analysis_json_path.exists():
            try:
                shutil.copy(str(analysis_json_path), str(config.OUTPUT_DIR / "analysis.json"))
                logger.info(f"Saved analysis.json to output directory: {config.OUTPUT_DIR / 'analysis.json'}")
            except Exception as e:
                logger.warning(f"Could not copy analysis.json to output directory: {e}")
        
        # Check if all uploads succeeded in this run
        all_succeeded = len(final_clips) > 0
        metadata_file = config.OUTPUT_DIR / "metadata.json"
        if metadata_file.exists():
            try:
                with open(metadata_file, "r", encoding="utf-8") as f:
                    history_metadata = json.load(f)
                    for clip in final_clips:
                        uploaded = any(
                            item.get("filename") == clip.name and item.get("upload_status") == "completed"
                            for item in history_metadata
                        )
                        if not uploaded:
                            all_succeeded = False
                            break
            except Exception:
                all_succeeded = False

        if all_succeeded:
            logger.info("All generated Shorts uploaded successfully. Performing full temp cleanup...")
            for f in config.TEMP_DIR.iterdir():
                if f.is_file() and f.name != "pipeline.lock":
                    try:
                        f.unlink()
                    except Exception:
                        pass
        
        logger.info("Pipeline completed successfully.")
        print("Pipeline completed successfully.", flush=True)
        update_progress(100, "completed", f"Pipeline completed! Generated {len(final_clips)} Shorts.")

    except Exception as e:
        logger.error(f"Pipeline crashed with an error: {e}")
        update_progress(global_progress, "failed", f"Pipeline failed: {str(e)}")
        
    finally:
        # 9. Cleanup lock file and temp files (keep transcript and raw video for debugging if not all succeeded, clean others)
        if lock_file.exists():
            try:
                lock_file.unlink()
            except Exception:
                pass
                
        # Clean up any slice segments that might have been left over
        try:
            for f in config.TEMP_DIR.iterdir():
                # Clean slice temp files, retain only core if not cleared yet
                if f.is_file() and f.name not in ["transcript.json", "analysis.json", "video.mp4", "progress.json", "source_info.json"]:
                    try:
                        f.unlink()
                    except Exception:
                        pass
        except Exception:
            pass

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="AI Shorts Generator Pipeline Command Line Interface")
    
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--url", type=str, help="YouTube URL to process")
    group.add_argument("--file", type=str, help="Path to local input video to process")
    
    parser.add_argument("--crop-mode", type=str, choices=["center"], default="center",
                        help="9:16 portrait cropping layout (default: center)")

    args = parser.parse_args()
    
    source = args.url if args.url else args.file
    is_url = True if args.url else False
    
    run_pipeline(
        source=source,
        is_url=is_url,
        crop_mode=args.crop_mode
    )
