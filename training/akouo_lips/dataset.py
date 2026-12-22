"""The prepared clips as one dataset: splitting, counting, crediting and handing to a trainer."""
import hashlib
import json
import os
from collections import defaultdict
from pathlib import Path


def load(manifest: Path) -> list[dict]:
    return [json.loads(line) for line in manifest.read_text().splitlines() if line.strip()]


def split_of(clip: dict, test: float = 0.05, val: float = 0.05) -> str:
    """train, val or test. One speaker's clips always land together, so the test is on people the
    model has never seen. Your own akouo clips are split clip by clip: there, you are the test."""
    key = clip["id"] if clip["licence"] == "own" else clip["speaker"]
    x = int(hashlib.sha1(key.encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
    return "test" if x < test else "val" if x < test + val else "train"


def stats(clips: list[dict]) -> dict:
    hours: dict[str, dict[str, float]] = {k: defaultdict(float) for k in ("use", "licence", "source", "split", "labels")}
    for c in clips:
        for k in hours:
            hours[k][split_of(c) if k == "split" else c[k]] += c["seconds"] / 3600
    return {"clips": len(clips), "hours": round(sum(c["seconds"] for c in clips) / 3600, 2), "speakers": len({c["speaker"] for c in clips}),
            **{f"hours by {k}": {name: round(h, 2) for name, h in sorted(v.items())} for k, v in hours.items()}}


def credits(clips: list[dict]) -> str:
    """The list of videos used, for the credit that CC BY asks for."""
    seen: dict[str, dict] = {}
    for c in clips:
        if c["licence"] != "own":
            seen.setdefault(c["video"], c)
    lines = ["# Videos this data was made from", ""]
    for c in sorted(seen.values(), key=lambda c: (c["licence"], c["credit"].get("channel", ""), c["video"])):
        cr = c["credit"]
        lines.append(f"- {cr.get('title') or c['video']}, {cr.get('channel', 'unknown')}, {c['licence']}" + (f", {cr['url']}" if cr.get("url") else ""))
    return "\n".join(lines) + "\n"


def export_auto_avsr(clips: list[dict], data: Path, out: Path, tokens: Path, name: str = "akouo") -> dict[str, int]:
    """Writes the clips in the layout the open-source Auto-AVSR trainer reads.

    `tokens` is that project's spm/unigram folder (unigram5000.model and unigram5000_units.txt).
    Result: <out>/<name>/... videos (links, not copies) and <out>/labels/<name>_<split>.csv.
    """
    import sentencepiece

    spm = sentencepiece.SentencePieceProcessor(model_file=str(tokens / "unigram5000.model"))
    units = (tokens / "unigram5000_units.txt").read_text(encoding="utf8").splitlines()
    ids = {u.split()[0]: u.split()[-1] for u in units}
    rows: dict[str, list[str]] = defaultdict(list)
    for c in clips:
        src = (data / c["path"]).resolve()
        dst = out / name / c["path"]
        dst.parent.mkdir(parents=True, exist_ok=True)
        for a, b in ((src, dst), (src.with_suffix(".wav"), dst.with_suffix(".wav"))):
            if a.exists() and not b.exists():
                os.symlink(a, b)
        pieces = spm.EncodeAsPieces(c["text"].upper())
        rows[split_of(c)].append(f"{name},{c['path']},{c['frames']},{' '.join(ids.get(p, ids['<unk>']) for p in pieces)}")
    (out / "labels").mkdir(parents=True, exist_ok=True)
    for part, lines in rows.items():
        (out / "labels" / f"{name}_{part}.csv").write_text("\n".join(lines) + "\n")
    return {part: len(lines) for part, lines in rows.items()}
