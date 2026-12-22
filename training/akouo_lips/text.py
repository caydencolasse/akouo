"""Text as the model sees it, and the error rates used to score a reading."""
import re
import unicodedata

_NOISE = re.compile(r"\[[^\]]*\]|\([^)]*\)|♪[^♪]*♪?|<[^>]*>")
_KEEP = re.compile(r"[^\w\s']", re.UNICODE)


def normalise(text: str) -> str:
    """Lower case, no punctuation, no sound notes like [Music]. Apostrophes stay ("don't")."""
    text = unicodedata.normalize("NFKC", text).replace("’", "'").replace("‘", "'")
    text = _NOISE.sub(" ", text)
    text = _KEEP.sub(" ", text.lower()).replace("_", " ")
    words = [w.strip("'") for w in text.split()]
    return " ".join(w for w in words if w)


def edit_distance(a: list, b: list) -> int:
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return prev[-1]


def word_errors(ref: str, hyp: str) -> tuple[int, int]:
    """(wrong words, words in the reference) after normalising both."""
    r, h = normalise(ref).split(), normalise(hyp).split()
    return edit_distance(r, h), len(r)


def char_errors(ref: str, hyp: str) -> tuple[int, int]:
    r, h = list(normalise(ref)), list(normalise(hyp))
    return edit_distance(r, h), len(r)
