"""Decides which captioned moments are good enough to learn from."""
from dataclasses import dataclass

import numpy as np

from .captions import Cue
from .media import FPS
from .mouth import Track, runs


@dataclass
class Rules:
    min_eyes: float = 28.0  # the face must be at least this big (pixels between the eyes)
    max_yaw: float = 30.0  # degrees turned away from the camera
    min_speaking: float = 0.3  # how well the lips must move with the sound (0 to 1); unrelated lips score about 0.1
    max_lag: int = 5  # pictures the sound may run ahead of or behind the lips
    min_words_per_s: float = 0.8
    max_words_per_s: float = 5.0
    pad_s: float = 0.12  # caption times are a little tight; keep a moment either side


def _together(lips: np.ndarray, sound: np.ndarray, lag: int) -> float:
    """How alike the two are when the lips run `lag` pictures behind the sound."""
    n = len(lips)
    a = lips[max(0, lag) : n + min(0, lag)]
    b = sound[max(0, -lag) : n + min(0, -lag)]
    if len(a) < 10 or a.std() < 1e-4 or b.std() < 1e-4:
        return 0.0
    return float(np.corrcoef(a, b)[0, 1])


def sync_lag(lips: np.ndarray, sound: np.ndarray, max_lag: int = 5) -> int:
    """How many pictures the lips run behind the sound in this video (it is the same throughout)."""
    sound = np.log1p(200 * sound)
    return max(range(-max_lag, max_lag + 1), key=lambda lag: _together(lips, sound, lag))


def speaking_score(lips: np.ndarray, sound: np.ndarray, lag: int = 0) -> float:
    """How well lip movement follows loudness, from -1 to 1.

    A person talking on screen scores well above zero. A narrator over a silent face, a dubbed
    voice or a listener nodding along does not. This is a cheap test, not a trained one.
    """
    if len(lips) != len(sound) or len(lips) < 20:
        return 0.0
    sound = np.log1p(200 * sound)
    return max(_together(lips, sound, lag + d) for d in (-1, 0, 1))


def choose(tr: Track, lines: list[Cue], sound: np.ndarray | None, rules: Rules = Rules()) -> tuple[list[dict], dict[str, int]]:
    """The clips to keep (first and last picture, words, scores) and why the others were dropped."""
    kept: list[dict] = []
    dropped: dict[str, int] = {}
    whole = runs(tr)
    lag = sync_lag(tr.open[tr.ok], sound[tr.ok], rules.max_lag) if sound is not None and tr.ok.sum() > 50 else 0

    def drop(reason: str) -> None:
        dropped[reason] = dropped.get(reason, 0) + 1

    for line in lines:
        a = max(0, int(round((line.start - rules.pad_s) * FPS)))
        b = min(len(tr), int(round((line.end + rules.pad_s) * FPS)))
        words = len(line.text.split())
        rate = words / max(line.end - line.start, 1e-6)
        if b - a < FPS:
            drop("past the end of the video")
        elif not any(ra <= a and b <= rb for ra, rb in whole):
            drop("no face, or the picture cuts away")
        elif np.median(tr.eyes[a:b]) < rules.min_eyes:
            drop("face too small")
        elif np.percentile(tr.yaw[a:b], 90) > rules.max_yaw:
            drop("face turned away")
        elif float((tr.faces[a:b] > 1).mean()) > 0.2:
            drop("more than one face")
        elif not rules.min_words_per_s <= rate <= rules.max_words_per_s:
            drop("words don't fit the time")
        else:
            score = speaking_score(tr.open[a:b], sound[a:b], lag) if sound is not None else None
            if score is not None and score < rules.min_speaking:
                drop("lips don't move with the sound")
            else:
                kept.append({"first": a, "last": b, "text": line.text, "speaking": None if score is None else round(score, 3),
                             "eyes_px": round(float(np.median(tr.eyes[a:b])), 1), "yaw": round(float(np.percentile(tr.yaw[a:b], 90)), 1)})
    return kept, dropped

