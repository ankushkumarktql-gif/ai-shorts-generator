import re
import json
import logging
from pathlib import Path
import sys

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config

logger = logging.getLogger("UploadMetadata")

# YouTube Video Category ID Mapping
CATEGORY_MAP = {
    "film": "1",
    "animation": "1",
    "autos": "2",
    "vehicles": "2",
    "music": "10",
    "pets": "15",
    "animals": "15",
    "sports": "17",
    "travel": "19",
    "events": "19",
    "gaming": "20",
    "videoblogs": "21",
    "people": "22",
    "blogs": "22",
    "comedy": "23",
    "entertainment": "24",
    "news": "25",
    "politics": "25",
    "howto": "26",
    "style": "26",
    "education": "27",
    "educational": "27",
    "science": "28",
    "technology": "28",
    "tech": "28",
    "nonprofit": "29",
    "activism": "29"
}

class MetadataCompiler:
    @staticmethod
    def compile(moment: dict) -> dict:
        """
        Processes AI-generated clip moment metadata to match YouTube schema constraints.
        Ensures title has #Shorts and fits under 100 characters.
        Automatically appends original video creator credits to the description.
        """
        raw_title = moment.get("title", "AI Generated Short")
        raw_description = moment.get("description", "")
        raw_hashtags = moment.get("hashtags", ["#shorts", "#viral"])
        raw_category = moment.get("category", "people").lower()
        
        # 1. Clean and compile Title (max 100 characters)
        shorts_tag = "#Shorts"
        cleaned_title = raw_title.strip()
        
        if not re.search(r"#shorts", cleaned_title, re.IGNORECASE):
            if len(cleaned_title) + len(shorts_tag) + 1 <= 100:
                cleaned_title = f"{cleaned_title} {shorts_tag}"
            else:
                cleaned_title = cleaned_title[:(100 - len(shorts_tag) - 1)].strip() + f" {shorts_tag}"
        else:
            if len(cleaned_title) > 100:
                cleaned_title = cleaned_title[:100]
                
        # 2. Compile Description
        hook_text = moment.get("hook", "")
        formatted_hashtags = " ".join([h if h.startswith("#") else f"#{h}" for h in raw_hashtags])
        
        description_lines = []
        if raw_description:
            description_lines.append(raw_description)
        if hook_text:
            description_lines.append(f"Hook: {hook_text}")
        description_lines.append(f"\n{formatted_hashtags}")
        compiled_description = "\n".join(description_lines)
        
        # Load and append original video metadata credits if exists
        orig_title = ""
        orig_channel = ""
        orig_video_url = ""
        orig_channel_url = ""
        
        metadata_file = config.TEMP_DIR / "original_metadata.json"
        if metadata_file.exists():
            try:
                with open(metadata_file, "r", encoding="utf-8") as f:
                    orig_meta = json.load(f)
                
                orig_title = orig_meta.get("original_title", "")
                orig_channel = orig_meta.get("original_channel", "")
                orig_video_url = orig_meta.get("original_video_url", "")
                orig_channel_url = orig_meta.get("original_channel_url", "")
                
                credit_block = (
                    f"\n\nOriginal Video:\n{orig_video_url}\n\n"
                    f"Original Creator:\n{orig_channel}\n\n"
                    f"Channel:\n{orig_channel_url}\n\n"
                    f"Full credit to the original creator."
                )
                compiled_description += credit_block
                logger.info("✓ Appended original creator credits to compiled description.")
            except Exception as e:
                logger.warning(f"Could not read original metadata for credit mapping: {e}")
        
        # 3. Compile Tags
        tags = []
        for h in raw_hashtags:
            clean_tag = h.replace("#", "").strip()
            if clean_tag:
                tags.append(clean_tag)
        for t in ["shorts", "viral", "aishorts", "youtubeshorts"]:
            if t not in tags:
                tags.append(t)
                
        # 4. Map Category String to YouTube Category ID
        category_id = CATEGORY_MAP.get(raw_category, "22")  # Default to 22 (People & Blogs)
        
        return {
            "title": cleaned_title,
            "description": compiled_description,
            "tags": tags,
            "category_id": category_id,
            "scheduled_publish_time": moment.get("scheduled_publish_time"),
            "original_video_title": orig_title,
            "original_channel_name": orig_channel,
            "original_video_url": orig_video_url,
            "original_channel_url": orig_channel_url
        }
