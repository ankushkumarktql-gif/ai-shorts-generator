import sys
import os
import json
import logging
import time
from pathlib import Path
from groq import Groq

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config
import python.prompts as prompts

logger = logging.getLogger("GroqAnalyzer")

from python.groq.key_manager import APIKeyManager

class GroqAnalyzer:
    def __init__(self, model_name: str = config.GROQ_MODEL):
        self.model_name = model_name
        self.key_manager = APIKeyManager()
        
        if not self.key_manager.has_keys():
            error_msg = "Groq API Key not found. Please add GROQ_API_KEY to your .env file."
            logger.error(error_msg)
            raise ValueError(error_msg)
            
        logger.info(f"GroqAnalyzer initialized with {len(self.key_manager.keys)} keys. Target model: {self.model_name}")

    def _call_groq_with_retries(self, prompt: str) -> str:
        """
        Sends completion request to Groq API.
        Attempts 2 requests per key (initial + 1 retry) and automatically rotates key on error.
        """
        total_keys = len(self.key_manager.keys)
        
        for key_cycle in range(total_keys):
            logger.info(self.key_manager.get_active_label())
            active_key = self.key_manager.get_active_key()
            client = Groq(api_key=active_key)
            
            for attempt in range(2):
                try:
                    logger.info(f"Sending prompt to Groq API (Attempt {attempt+1}/2 on Key #{self.key_manager.active_index + 1})...")
                    
                    completion = client.chat.completions.create(
                        model=self.model_name,
                        messages=[
                            {"role": "system", "content": "You are a JSON-only response assistant. Do not output anything other than raw, unformatted JSON."},
                            {"role": "user", "content": prompt}
                        ],
                        response_format={"type": "json_object"},
                        temperature=0.2,
                        timeout=30.0
                    )
                    
                    response_text = completion.choices[0].message.content
                    if not response_text:
                        raise ValueError("Received empty choices payload from Groq API.")
                        
                    return response_text.strip()
                    
                except Exception as e:
                    logger.warning(f"Groq API call failed on Key #{self.key_manager.active_index + 1} (Attempt {attempt+1}/2): {e}")
                    if attempt == 0:
                        logger.info("Retrying once with current key before rotating...")
                        time.sleep(2)
                    else:
                        logger.info("Key failed twice. Rotating to the next available API key...")
            
            self.key_manager.rotate_key()

        error_msg = "All configured Groq API keys are unavailable. Please check your keys or wait for the rate limit to reset."
        logger.error(error_msg)
        raise ValueError(error_msg)

    def analyze_transcript(self, transcription_data: dict) -> list:
        """
        Sends the transcription text and segments to the Groq API.
        Retrieves the highlights, validates fields, and returns a verified moments array.
        """
        if not transcription_data or not isinstance(transcription_data, dict):
            logger.error("Invalid transcription data format passed to Groq analyzer.")
            raise TypeError("Transcription data must be a dictionary.")

        segments = transcription_data.get("segments", [])
        if not segments:
            reason = "No segments found in transcription data."
            logger.warning(f"Using default fallback metadata. Reason for fallback: {reason}")
            print(f"Using default fallback metadata. Reason for fallback: {reason}", flush=True)
            return self._get_fallback_segment(transcription_data)

        clean_segments = []
        for idx, seg in enumerate(segments):
            clean_segments.append({
                "index": idx,
                "start": round(float(seg.get("start", 0.0)), 2),
                "end": round(float(seg.get("end", 0.0)), 2),
                "text": str(seg.get("text", "")).strip()
            })

        prompt = prompts.get_virality_analysis_prompt(clean_segments)

        try:
            raw_response = self._call_groq_with_retries(prompt)
            logger.info("Groq API responded successfully. Validating output format...")
            
            data = json.loads(raw_response)
            moments = data.get("moments", [])
            
            # If AI returns empty title or description, retry once before using fallback
            has_empty = any(not m.get("title") or not m.get("description") for m in moments)
            if has_empty:
                logger.warning("AI returned empty title or description. Retrying the AI request once...")
                try:
                    raw_response = self._call_groq_with_retries(prompt)
                    data = json.loads(raw_response)
                    moments = data.get("moments", [])
                except Exception as retry_err:
                    logger.warning(f"Retry attempt failed with error: {retry_err}")
            
            # Recheck after retry
            has_empty_after_retry = any(not m.get("title") or not m.get("description") for m in moments)
            if has_empty_after_retry:
                reason = "AI returned empty title or description after retry attempt."
                logger.error(f"Using default fallback metadata. Reason for fallback: {reason}")
                print(f"Using default fallback metadata. Reason for fallback: {reason}", flush=True)
                return self._get_fallback_segment(transcription_data)
            
            total_duration = 30.0
            if clean_segments:
                total_duration = clean_segments[-1]["end"]

            validated_moments = []
            
            def parse_and_validate_moment(moment, index_label):
                title = str(moment.get("title", f"Highlight #{index_label}"))
                description = str(moment.get("description", "Viral highlights segment summary."))
                hashtags = list(moment.get("hashtags", ["#shorts", "#viral"]))
                start = float(moment.get("start_time", 0.0))
                end = float(moment.get("end_time", 0.0))
                hook = str(moment.get("hook", ""))
                score = int(moment.get("viral_score", moment.get("score", 75)))
                confidence_score = int(moment.get("confidence_score", 80))
                category = str(moment.get("category", "educational"))
                estimated_audience = str(moment.get("estimated_audience", "Global"))
                recommended_upload_time = str(moment.get("recommended_upload_time", "07:30 PM IST"))

                aligned_start = start
                aligned_end = end
                
                if clean_segments:
                    closest_start_seg = min(clean_segments, key=lambda x: abs(x["start"] - start))
                    aligned_start = closest_start_seg["start"]
                    closest_end_seg = min(clean_segments, key=lambda x: abs(x["end"] - end))
                    aligned_end = closest_end_seg["end"]

                padded_start = max(0.0, aligned_start - 2.5)
                padded_end = min(total_duration, aligned_end + 2.5)
                
                duration = padded_end - padded_start
                if duration < 20.0:
                    padded_end = min(total_duration, padded_start + 20.0)
                elif duration > 60.0:
                    padded_end = padded_start + 60.0

                if padded_end > padded_start and (padded_end - padded_start) >= 15.0:
                    return {
                        "title": title,
                        "description": description,
                        "hashtags": hashtags,
                        "start_time": round(padded_start, 2),
                        "end_time": round(padded_end, 2),
                        "hook": hook,
                        "viral_score": score,
                        "confidence_score": confidence_score,
                        "category": category,
                        "estimated_audience": estimated_audience,
                        "recommended_upload_time": recommended_upload_time
                    }
                return None

            for idx, moment in enumerate(moments):
                candidate = parse_and_validate_moment(moment, idx + 1)
                if candidate:
                    overlap = False
                    for existing in validated_moments:
                        overlap_start = max(candidate["start_time"], existing["start_time"])
                        overlap_end = min(candidate["end_time"], existing["end_time"])
                        if overlap_start < overlap_end:
                            overlap_len = overlap_end - overlap_start
                            candidate_len = candidate["end_time"] - candidate["start_time"]
                            if (overlap_len / candidate_len) > 0.3:
                                overlap = True
                                break
                    if not overlap:
                        validated_moments.append(candidate)

            # Auto-request loop for video durations > 15 minutes when less than 3 moments detected
            retry_count = 0
            while len(validated_moments) < 3 and total_duration > 15 * 60 and retry_count < 3:
                retry_count += 1
                logger.info(f"Video duration is {round(total_duration/60, 1)} minutes, but only {len(validated_moments)} moments were identified. Loop {retry_count}: Requesting additional non-overlapping viral moments from Groq...")
                
                existing_moments_desc = []
                for idx, m in enumerate(validated_moments):
                    existing_moments_desc.append(f"Moment {idx+1}: {m['start_time']}s to {m['end_time']}s")
                existing_desc_str = "\n".join(existing_moments_desc)
                
                retry_prompt = f"""
                You are an expert AI Video Editor and Social Media Strategist.
                Analyze the following video transcript segments with timestamps. Your task is to identify additional distinct, engaging, viral, and self-contained segments that would make excellent YouTube Shorts.
                
                IMPORTANT: We already identified these segments:
                {existing_desc_str}
                
                You MUST identify at least 3 new, high-quality, DISTINCT viral segments that DO NOT OVERLAP with any of the segments listed above.
                
                Follow these strict rules:
                1. Each highlight segment must be between 20 and 60 seconds long.
                2. Do not select segments that overlap with the existing ones.
                3. Ensure each clip is a self-contained topic and starts with a strong hook.
                4. Generate a catchy title, description, hashtags, viral_score, confidence_score, category, estimated_audience, and recommended_upload_time.
                
                Transcript data:
                {json.dumps(clean_segments, indent=2)}
                
                Return your output ONLY as a JSON object matching this schema:
                {{
                  "moments": [
                    {{
                      "title": "catchy click-bait title",
                      "description": "engaging short description",
                      "hashtags": ["#shorts", "#viral"],
                      "start_time": 0.00,
                      "end_time": 30.00,
                      "hook": "exact hook sentence here",
                      "viral_score": 95,
                      "confidence_score": 90,
                      "category": "educational",
                      "estimated_audience": "Global",
                      "recommended_upload_time": "07:30 PM IST"
                    }}
                  ]
                }}
                """
                
                try:
                    raw_response_retry = self._call_groq_with_retries(retry_prompt)
                    data_retry = json.loads(raw_response_retry)
                    moments_retry = data_retry.get("moments", [])
                    
                    added_any = False
                    for idx, moment in enumerate(moments_retry):
                        candidate = parse_and_validate_moment(moment, len(validated_moments) + 1)
                        if candidate:
                            overlap = False
                            for existing in validated_moments:
                                overlap_start = max(candidate["start_time"], existing["start_time"])
                                overlap_end = min(candidate["end_time"], existing["end_time"])
                                if overlap_start < overlap_end:
                                    overlap_len = overlap_end - overlap_start
                                    candidate_len = candidate["end_time"] - candidate["start_time"]
                                    if (overlap_len / candidate_len) > 0.3:
                                        overlap = True
                                        break
                            if not overlap:
                                validated_moments.append(candidate)
                                added_any = True
                                
                    if not added_any:
                        break
                except Exception as retry_err:
                    logger.warning(f"Failed to request additional moments in loop: {retry_err}")
                    break

            if not validated_moments:
                reason = "Validation parsed zero valid non-overlapping segments from the AI response."
                logger.warning(f"Using default fallback metadata. Reason for fallback: {reason}")
                print(f"Using default fallback metadata. Reason for fallback: {reason}", flush=True)
                return self._get_fallback_segment(transcription_data)

            validated_moments.sort(key=lambda x: x["viral_score"], reverse=True)
            
            # Save local copy inside temp directory for troubleshooting logs
            analysis_file = config.TEMP_DIR / "analysis.json"
            with open(analysis_file, "w", encoding="utf-8") as f:
                json.dump(validated_moments, f, indent=2, ensure_ascii=False)
                
            logger.info(f"Groq virality analysis completed. Identified {len(validated_moments)} viral clips.")
            return validated_moments

        except Exception as e:
            reason = f"Groq analysis failed with exception: {e}"
            logger.error(f"Using default fallback metadata. Reason for fallback: {reason}")
            print(f"Using default fallback metadata. Reason for fallback: {reason}", flush=True)
            return self._get_fallback_segment(transcription_data)

    def _get_fallback_segment(self, transcription_data: dict) -> list:
        """Returns a default segment if analysis fails."""
        segments = transcription_data.get("segments", [])
        max_duration = 30.0
        if segments:
            max_duration = min(30.0, segments[-1].get("end", 30.0))
            
        fallback = [{
            "title": "Viral Moment (Fallback)",
            "description": "Default generated micro-clip content highlight.",
            "hashtags": ["#shorts", "#fallback", "#viral"],
            "start_time": 0.0,
            "end_time": round(max_duration, 2),
            "hook": "This is a default fallback hook sentence.",
            "viral_score": 75,
            "confidence_score": 85,
            "category": "general",
            "estimated_audience": "Global",
            "recommended_upload_time": "07:30 PM IST"
        }]
        return fallback

if __name__ == "__main__":
    try:
        analyzer = GroqAnalyzer()
        print("GroqAnalyzer initialized successfully.")
    except Exception as e:
        print(f"Failed to initialize: {e}")
