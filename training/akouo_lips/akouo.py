"""Your own silent dictations, kept by akouo when "learn from my corrections" is on.

Each is a folder with clip.mp4 (or .webm) and sample.json: what the model read, the text that was
pasted, and your corrected text if you edited it in History. Practice clips (Settings, Silent
dictation, Practice) are kept the same way, with the sentence you were shown as the corrected text.
Corrected clips are the best training
and test data there is: your face, your camera, real silent dictation, and words a person checked.
"""
import json
import subprocess
from pathlib import Path

from . import media, mouth
from .text import normalise, word_errors


def samples(folder: Path) -> list[tuple[Path, dict]]:
    out = []
    for info in sorted(folder.glob("*/sample.json")):
        clip = next((p for p in info.parent.glob("clip.*")), None)
        if clip:
            out.append((clip, json.loads(info.read_text())))
    return out


def score(folder: Path) -> dict:
    """How well each model read your clips, measured on the ones you corrected."""
    by_model: dict[str, list[int]] = {}
    total = unchecked = 0
    for _, s in samples(folder):
        total += 1
        if not s.get("corrected") or not isinstance(s.get("read"), str):
            unchecked += 1  # never corrected, or a practice clip no model has read
            continue
        wrong, words = word_errors(s["corrected"], s.get("read") or "")
        m = by_model.setdefault(s.get("model", "unknown"), [0, 0, 0])
        m[0] += wrong
        m[1] += words
        m[2] += 1
    return {"clips": total, "can't be scored (not corrected, or not read by a model)": unchecked,
            "models": {name: {"clips": n, "words": words, "words wrong %": round(100 * wrong / max(words, 1), 1)} for name, (wrong, words, n) in by_model.items()}}


def take(folder: Path, out: Path, model: Path, speaker: str = "me", unchecked: bool = False) -> list[dict]:
    """Adds your clips to the dataset as 96 x 96 mouth close-ups. Only corrected clips, unless `unchecked`."""
    clips = []
    dest = out / "clips" / "akouo"
    dest.mkdir(parents=True, exist_ok=True)
    for clip, s in samples(folder):
        text = s.get("corrected") or (s.get("text") if unchecked else None)
        if not text or not normalise(text):
            continue
        target = dest / f"{s['id']}.mp4"
        if s.get("cropped"):
            # akouo already recorded the lower face: the middle square is the mouth close-up.
            cmd = ["ffmpeg", "-v", "error", "-y", "-i", str(clip), "-vf", f"fps={media.FPS},crop=ih:ih,scale={mouth.SIZE}:{mouth.SIZE},format=gray",
                   "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-an", str(target)]
            subprocess.run(cmd, check=True)
            frames = int(round(media.probe(target)[2] * media.FPS))
        else:
            tr = mouth.steady(mouth.track(media.frames(clip), model))
            if not tr.ok.any():
                continue
            import numpy as np
            keep = np.flatnonzero(tr.ok)
            pictures = np.stack([mouth.crop(bgr, tr.cx[i], tr.cy[i], tr.eyes[i], tr.roll[i]) for i, bgr in enumerate(media.frames(clip)) if i < len(tr) and tr.ok[i]])
            media.write_gray_mp4(target, pictures)
            frames = len(keep)
        clips.append({"id": f"akouo_{s['id']}", "path": f"clips/akouo/{s['id']}.mp4", "frames": frames, "seconds": round(frames / media.FPS, 2),
                      "text": normalise(text), "written": text, "language": s.get("language") or "en",
                      "labels": "typed" if s.get("corrected") else "unchecked", "speaking": None, "video": f"akouo_{s['id']}", "start": 0,
                      "speaker": speaker, "source": "akouo", "licence": "own", "use": "open", "credit": {}})
    return clips
