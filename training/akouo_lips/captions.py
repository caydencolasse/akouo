"""Reads WebVTT captions (the format YouTube gives) into timed lines of speech."""
import re
from dataclasses import dataclass

from .text import normalise

_TIME = re.compile(r"(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{3})")
_TAG = re.compile(r"<[^>]+>")
_SPEAKER = re.compile(r"^\s*(?:>>+|-\s|[A-Z][A-Z .'-]{1,30}:)\s*")


@dataclass
class Cue:
    start: float
    end: float
    text: str


def _seconds(stamp: str) -> float:
    h, m, s, ms = _TIME.match(stamp.strip()).groups()
    return int(h or 0) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000


def parse_vtt(vtt: str) -> list[Cue]:
    """Timed lines, without sound notes or speaker names.

    YouTube's automatic captions scroll: each cue repeats the line before it. Those repeats are
    dropped, so every word appears once.
    """
    cues: list[Cue] = []
    last_line = ""
    for block in re.split(r"\n\s*\n", vtt.replace("\r", "")):
        lines = block.strip().split("\n")
        at = next((i for i, line in enumerate(lines) if "-->" in line), None)
        if at is None:
            continue
        start, end = (_seconds(part.split()[0]) for part in lines[at].split("-->"))
        fresh = []
        for line in lines[at + 1 :]:
            line = _SPEAKER.sub("", _TAG.sub("", line)).strip()
            if line and line != last_line and line not in fresh:
                fresh.append(line)
        if not fresh:
            continue
        last_line = fresh[-1]
        text = " ".join(fresh)
        if not normalise(text):
            continue  # only [Music] and the like
        if end - start < 0.05 and cues:  # a scrolling caption's in-between cue
            cues[-1].text += " " + text
            cues[-1].end = max(cues[-1].end, end)
        else:
            cues.append(Cue(start, end, text))
    return cues


def utterances(cues: list[Cue], max_s: float = 12.0, gap_s: float = 0.5, min_s: float = 1.0) -> list[Cue]:
    """Joins lines that follow each other into clips of at most `max_s` seconds."""
    out: list[Cue] = []
    for cue in cues:
        if cue.end - cue.start > max_s:
            continue  # one line too long to be timed well
        last = out[-1] if out else None
        if last and cue.start - last.end <= gap_s and cue.end - last.start <= max_s:
            last.end, last.text = cue.end, f"{last.text} {cue.text}"
        else:
            out.append(Cue(cue.start, cue.end, cue.text))
    return [u for u in out if u.end - u.start >= min_s]
