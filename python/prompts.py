import json

def get_virality_analysis_prompt(clean_segments: list) -> str:
    """
    Returns the formatted prompt for analyzing video transcripts for viral clips.
    Forces JSON-only output with required fields: start_time, end_time, title, hook, score, category.
    """
    prompt = f"""
    You are an expert AI Video Editor and Social Media Strategist.
    Analyze the following video transcript segments with timestamps. Your task is to identify the most engaging, viral, and self-contained segments that would make excellent YouTube Shorts, TikToks, or Reels.

    Follow these strict rules:
    1. Identify and select exactly 3 to 5 high-potential clips.
    2. Each highlight segment must be between 20 and 60 seconds long.
    3. Ensure each clip is a self-contained topic and starts with a strong, attention-grabbing hook in the first 3 seconds.
    4. Generate a catchy, viral click-bait title and a concise social media caption description.
    5. Generate 3-5 relevant hashtags as an array of strings.
    6. Extract the precise first sentence as the 'hook' text.
    7. Assign a 'viral_score' (0-100) based on engagement potential.
    8. Assign a 'confidence_score' (0-100) based on segment clarity and context completeness.
    9. Estimate the best target audience ('estimated_audience') as "India", "USA", or "Global".
    10. Suggest a 'recommended_upload_time' (e.g., "07:30 PM IST" or "09:00 AM ET") matching the target audience's peak hour.

    Transcript data:
    {json.dumps(clean_segments, indent=2)}

    Return your output ONLY as a JSON object matching this schema (do not output any markdown code blocks, backticks, or extra commentary):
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
    return prompt.strip()
