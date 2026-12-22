"""Listens to a video and writes down the words with their times.

Two uses. A video with no captions gets its words this way. A video with captions gets a second
opinion: a moment is kept only if what was heard matches what the captions say, which removes
captions that are paraphrased, translated or out of step with the picture.

The listening is done by Whisper (through faster-whisper), running on this computer.
"""
import json
import re
from pathlib import Path

from . import media
from .captions import Cue
from .text import normalise, word_errors

Word = tuple[float, float, str]  # start, end, the word as written
_SENTENCE_END = re.compile(r"[.!?…]['\"”’)]*$")


def listen(video: Path, model, language: str | None = "en") -> list[Word]:
    """Every word said in the video, with when it starts and ends. `model` is a loaded WhisperModel."""
    segments, _ = model.transcribe(media.audio(video), language=language, word_timestamps=True, vad_filter=True, condition_on_previous_text=False)
    return [(round(w.start, 2), round(w.end, 2), w.word.strip()) for s in segments for w in (s.words or []) if w.word.strip()]


def load_model(name: str = "small", device: str = "auto"):
    from faster_whisper import WhisperModel

    return WhisperModel(name, device=device, compute_type="default")


def lines(words: list[Word], max_s: float = 12.0, gap_s: float = 0.4, min_s: float = 1.0) -> list[Cue]:
    """Groups heard words into clips: a new one after a pause, the end of a sentence, or `max_s` seconds."""
    out: list[Cue] = []
    fresh = True
    for start, end, word in words:
        last = out[-1] if out else None
        if fresh or last is None or start - last.end > gap_s or end - last.start > max_s:
            out.append(Cue(start, end, word))
        else:
            last.end, last.text = end, f"{last.text} {word}"
        fresh = bool(_SENTENCE_END.search(word)) and out[-1].end - out[-1].start >= 2.0
    return [c for c in out if c.end - c.start >= min_s and normalise(c.text)]


def heard_between(words: list[Word], start: float, end: float) -> str:
    """The words whose middle falls inside the stretch."""
    return " ".join(w for a, b, w in words if start <= (a + b) / 2 <= end)


def agreement(captions: str, heard: str) -> float:
    """1 when the captions and the heard words are the same, 0 when nothing matches."""
    wrong, n = word_errors(captions, heard)
    return max(0.0, 1 - wrong / max(n, 1))


def label_folder(raw: Path, model_name: str = "small", device: str = "auto", log=print) -> int:
    """Writes raw/<id>/heard.json for every downloaded video that doesn't have one yet."""
    todo = [f for f in sorted(p for p in raw.iterdir() if p.is_dir()) if (f / "video.mp4").exists() and not (f / "heard.json").exists()]
    if not todo:
        return 0
    model = load_model(model_name, device)
    for folder in todo:
        meta = json.loads((folder / "meta.json").read_text()) if (folder / "meta.json").exists() else {}
        words = listen(folder / "video.mp4", model, meta.get("language", "en"))
        (folder / "heard.json").write_text(json.dumps({"model": model_name, "words": words}, ensure_ascii=False))
        log(f"{folder.name}: heard {len(words)} words")
    return len(todo)


def read_heard(folder: Path) -> list[Word] | None:
    path = folder / "heard.json"
    return [tuple(w) for w in json.loads(path.read_text())["words"]] if path.exists() else None
