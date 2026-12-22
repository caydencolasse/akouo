"""Scores a model's readings against the true words."""
from collections import defaultdict

from .text import char_errors, word_errors


def score(clips: list[dict], readings: dict[str, str], by: str = "source") -> dict:
    """Share of words (and letters) wrong, overall and per group. A clip with no reading counts as all wrong."""
    groups: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0, 0, 0])
    for c in clips:
        hyp = readings.get(c["id"], "")
        w, wn = word_errors(c["text"], hyp)
        ch, chn = char_errors(c["text"], hyp)
        for key in ("all", str(c.get(by, ""))):
            g = groups[key]
            g[0] += w; g[1] += wn; g[2] += ch; g[3] += chn; g[4] += 1  # noqa: E702
    return {name: {"clips": n, "words wrong %": round(100 * w / max(wn, 1), 1), "letters wrong %": round(100 * ch / max(chn, 1), 1)}
            for name, (w, wn, ch, chn, n) in sorted(groups.items())}
