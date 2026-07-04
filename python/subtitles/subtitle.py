import sys
import os
import json
from pathlib import Path
from datetime import timedelta

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config

def wrap_text(text: str, max_chars: int = 24) -> list[str]:
    """Wraps text into 1 or 2 lines as evenly as possible."""
    words = text.split()
    if not words:
        return []
    
    # If the text is short enough to fit on one line
    if len(text) <= max_chars:
        return [text]
        
    # Split into 2 lines as evenly as possible
    mid = len(words) // 2
    line1 = " ".join(words[:mid])
    line2 = " ".join(words[mid:])
    return [line1, line2]

def get_rounded_rect_path(x1: float, y1: float, x2: float, y2: float, r: float) -> str:
    """Generates an ASS vector drawing path for a rounded rectangle."""
    # Top-left is (x1, y1), bottom-right is (x2, y2), radius is r
    # Uses cubic Bezier curves 'b' to draw smooth rounded corners
    path = (
        f"m {int(x1 + r)} {int(y1)} "
        f"l {int(x2 - r)} {int(y1)} "
        f"b {int(x2 - r/2)} {int(y1)} {int(x2)} {int(y1 + r/2)} {int(x2)} {int(y1 + r)} "
        f"l {int(x2)} {int(y2 - r)} "
        f"b {int(x2)} {int(y2 - r/2)} {int(x2 - r/2)} {int(y2)} {int(x2 - r)} {int(y2)} "
        f"l {int(x1 + r)} {int(y2)} "
        f"b {int(x1 + r/2)} {int(y2)} {int(x1)} {int(y2 - r/2)} {int(x1)} {int(y2 - r)} "
        f"l {int(x1)} {int(y1 + r)} "
        f"b {int(x1)} {int(y1 + r/2)} {int(x1 + r/2)} {int(y1)} {int(x1 + r)} {int(y1)}"
    )
    return path

class SubtitleGenerator:
    def __init__(self, output_dir: Path = config.TEMP_DIR):
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)

    def _format_ass_time(self, seconds: float) -> str:
        """Converts float seconds into standard ASS timestamp representation: H:MM:SS.cs"""
        if seconds < 0:
            seconds = 0.0
        td = timedelta(seconds=seconds)
        total_seconds = int(td.total_seconds())
        hours = total_seconds // 3600
        minutes = (total_seconds % 3600) // 60
        secs = total_seconds % 60
        centiseconds = int(round((seconds - total_seconds) * 100))
        if centiseconds >= 100:
            centiseconds = 99
        return f"{hours}:{minutes:02d}:{secs:02d}.{centiseconds:02d}"

    def generate_srt(self, transcript_path: Path, start_time: float, end_time: float, output_name: str) -> Path:
        """
        Reads word-level timestamps from transcript.json and builds a structured,
        timed .ass subtitle file relative to the clip start offset.
        Note: The method name is kept as generate_srt for pipeline compatibility,
        but it outputs a styled .ass file.
        """
        print(f"[SubtitleGenerator] Generating ASS for segment {start_time}s - {end_time}s")
        
        transcript_path = Path(transcript_path)
        if not transcript_path.exists():
            raise FileNotFoundError(f"Transcript JSON not found at: {transcript_path}")

        with open(transcript_path, "r", encoding="utf-8") as f:
            transcript_data = json.load(f)

        words = []
        segments = transcript_data.get("segments", [])

        # Extract words inside the clip timeframe
        for segment in segments:
            segment_words = segment.get("words", [])
            if segment_words:
                for w in segment_words:
                    w_start = w["start"]
                    if start_time <= w_start <= end_time:
                        words.append(w)
            else:
                # Fallback: if no word-level timestamps exist, split segment text
                seg_start = segment["start"]
                seg_end = segment["end"]
                if start_time <= seg_start <= end_time:
                    text_parts = segment["text"].split()
                    dur = seg_end - seg_start
                    part_dur = dur / max(len(text_parts), 1)
                    for idx, part in enumerate(text_parts):
                        words.append({
                            "word": part,
                            "start": seg_start + (idx * part_dur),
                            "end": seg_start + ((idx + 1) * part_dur)
                        })

        output_path = self.output_dir / f"{output_name}.ass"
        
        # Chunk words: up to 8 words or 2.5 seconds duration (better for 1-2 line captions)
        chunks = []
        current_chunk = []
        
        for w in words:
            rel_start = w["start"] - start_time
            rel_end = w["end"] - start_time
            word_text = w["word"].strip()
            
            if not current_chunk:
                current_chunk.append((word_text, rel_start, rel_end))
            else:
                chunk_start = current_chunk[0][1]
                if len(current_chunk) >= 8 or (rel_end - chunk_start) > 2.5:
                    chunks.append(current_chunk)
                    current_chunk = [(word_text, rel_start, rel_end)]
                else:
                    current_chunk.append((word_text, rel_start, rel_end))
                    
        if current_chunk:
            chunks.append(current_chunk)

        # Build ASS header and styles
        # PlayResX/Y define a 1080x1920 canvas coordinates.
        # BackgroundStyle uses transparent outline/shadow, and PrimaryColour &H99000000 (60% opacity black).
        # TextStyle uses Arial Bold size 64, primary white, outline black.
        ass_lines = [
            "[Script Info]",
            "ScriptType: v4.00+",
            "PlayResX: 1080",
            "PlayResY: 1920",
            "ScaledBorderAndShadow: yes",
            "",
            "[V4+ Styles]",
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
            "Style: TextStyle,Arial,64,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,3.5,0,2,10,10,10,1",
            "Style: BackgroundStyle,Arial,64,&H99000000,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,7,10,10,10,1",
            "",
            "[Events]",
            "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"
        ]

        # Generate event dialogues
        for idx, chunk in enumerate(chunks):
            c_start = chunk[0][1]
            c_end = chunk[-1][2]
            c_text = " ".join([item[0] for item in chunk])
            
            start_str = self._format_ass_time(c_start)
            end_str = self._format_ass_time(c_end)
            
            wrapped_lines = wrap_text(c_text, max_chars=24)
            if not wrapped_lines:
                continue
                
            wrapped_text = "\\N".join(wrapped_lines)
            
            # Box dimensions calculation
            max_len = max(len(line) for line in wrapped_lines)
            char_width = 30
            padding_x = 30
            padding_y = 20
            line_height = 75
            
            w_box = max_len * char_width + 2 * padding_x
            h_box = len(wrapped_lines) * line_height + 2 * padding_y
            
            # Position at bottom-center (Y coordinate baseline 1720, 200px from 1920 bottom)
            text_baseline = 1720
            
            x1 = 540 - w_box / 2
            x2 = 540 + w_box / 2
            y1 = text_baseline - h_box + padding_y - 10
            y2 = text_baseline + padding_y - 10
            
            # Boundary checks
            x1 = max(20, x1)
            x2 = min(1060, x2)
            
            rect_path = get_rounded_rect_path(x1, y1, x2, y2, r=15)
            
            # Background box dialogue entry (Layer 0)
            ass_lines.append(
                f"Dialogue: 0,{start_str},{end_str},BackgroundStyle,,0,0,0,,{{\\pos(0,0)\\an7\\p1}}{rect_path}{{\\p0}}"
            )
            # Text dialogue entry (Layer 1)
            ass_lines.append(
                f"Dialogue: 1,{start_str},{end_str},TextStyle,,0,0,0,,{{\\pos(540,{text_baseline})\\an2}}{wrapped_text}"
            )

        with open(output_path, "w", encoding="utf-8") as f:
            f.write("\n".join(ass_lines))
            
        print(f"[SubtitleGenerator] Generated ASS subtitle file saved to: {output_path}")
        return output_path
