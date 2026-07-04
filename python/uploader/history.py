import json
import logging
from datetime import datetime
from pathlib import Path
import sys

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config

logger = logging.getLogger("UploadHistory")

class UploadHistory:
    def __init__(self):
        self.history_dir = config.BASE_DIR / "upload_logs"
        self.history_dir.mkdir(parents=True, exist_ok=True)
        self.history_file = self.history_dir / "history.json"
        
    def add_entry(self, video_id: str, video_url: str, status: str, local_path: str, metadata: dict, error_msg: str = None):
        """Adds a new upload record to the JSON history log file."""
        entry = {
            "video_id": video_id,
            "video_url": video_url,
            "status": status,
            "upload_time": datetime.now().isoformat(),
            "local_path": str(local_path),
            "metadata": metadata
        }
        if error_msg:
            entry["error"] = error_msg
            
        history = self.get_all()
        history.append(entry)
        
        try:
            with open(self.history_file, "w", encoding="utf-8") as f:
                json.dump(history, f, indent=2, ensure_ascii=False)
            logger.info(f"Recorded upload history entry for Video ID: {video_id} to {self.history_file}")
        except Exception as e:
            logger.error(f"Failed to save upload history entry: {e}")
            
    def get_all(self) -> list:
        """Retrieves all historical upload records from JSON."""
        if not self.history_file.exists():
            return []
            
        try:
            with open(self.history_file, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    return data
        except Exception as e:
            logger.warning(f"Could not read upload history file: {e}. Starting fresh.")
            
        return []
