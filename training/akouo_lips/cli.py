"""akouo-lips: build lip-reading data, hand it to a trainer, score a model."""
import argparse
import json
from pathlib import Path

from . import akouo, collect, dataset, label, mouth
from .prepare import prepare_folder
from .score import score
from .segment import Rules


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="akouo-lips", description=__doc__)
    p.add_argument("--data", type=Path, default=Path("data"), help="where everything is kept (default: ./data)")
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("find", help="list the videos in your sources, with licence and captions; downloads nothing")
    s.add_argument("sources", type=Path)

    s = sub.add_parser("download", help="download the videos you may use")
    s.add_argument("sources", type=Path)
    s.add_argument("--use", default="open", help="open (default), or open,research for experiments that never ship")
    s.add_argument("--captions", default="written", help="written (default); add automatic and none to take more, e.g. written,automatic,none")
    s.add_argument("--max-hours", type=float, default=10)

    s = sub.add_parser("label", help="listen to the downloaded videos and write down the words (needs the label extra)")
    s.add_argument("--model", default="small", help="Whisper model: small (default), medium, large-v3 (most accurate, wants a graphics card)")
    s.add_argument("--device", default="auto")

    s = sub.add_parser("prepare", help="cut the downloaded videos into mouth close-ups with their words")
    s.add_argument("--min-speaking", type=float, default=Rules.min_speaking)
    s.add_argument("--min-agreement", type=float, default=0.8, help="share of caption words that must also be heard (after the label step)")

    s = sub.add_parser("my-clips", help="add your own akouo silent dictations (the lipreading folder in akouo's data)")
    s.add_argument("folder", type=Path)
    s.add_argument("--unchecked", action="store_true", help="also take clips you never corrected")

    s = sub.add_parser("my-score", help="how well akouo reads your lips today, from the clips you corrected")
    s.add_argument("folder", type=Path)

    sub.add_parser("stats", help="how much data there is, by licence, source and split")
    sub.add_parser("credits", help="write CREDITS.md, the list of videos used")

    s = sub.add_parser("export", help="write the data in the layout the Auto-AVSR trainer reads")
    s.add_argument("out", type=Path)
    s.add_argument("--tokens", type=Path, required=True, help="Auto-AVSR's spm/unigram folder")
    s.add_argument("--use", default="open")

    s = sub.add_parser("score", help="score a model's readings (a .jsonl of {id, text}) against the true words")
    s.add_argument("readings", type=Path)
    s.add_argument("--split", default="test")
    s.add_argument("--by", default="source")

    a = p.parse_args(argv)
    data: Path = a.data
    raw, manifest = data / "raw", data / "manifest.jsonl"
    show = lambda x: print(json.dumps(x, indent=2, ensure_ascii=False))  # noqa: E731

    if a.cmd in ("find", "download"):
        raw.mkdir(parents=True, exist_ok=True)
        found = []
        for src in collect.read_sources(a.sources):
            if src["kind"] == "youtube":
                print(f"{src['name']}: looking at {src['url']}")
                found += collect.find(src)
            elif src["kind"] == "folder" and a.cmd == "download":
                print(f"{src['name']}: took {collect.take_folder(src, raw)} videos from {src['path']}")
        (data / "found.jsonl").write_text("".join(json.dumps(v, ensure_ascii=False) + "\n" for v in found))
        if a.cmd == "find":
            for v in found:
                print(f"  {v['use']:8} {v['licence']:20} captions: {v['captions']:9} {v['seconds'] / 60:5.1f} min  {v['title'][:60]}")
            print(f"{len(found)} videos, {sum(v['use'] == 'open' for v in found)} open. Listed in {data / 'found.jsonl'}")
            return
        use, caps, budget = set(a.use.split(",")), set(a.captions.split(",")), a.max_hours * 3600
        for v in found:
            if budget <= 0 or not collect.usable(v, use, caps):
                continue
            ok = collect.download(v, raw)
            print(f"  {'saved' if ok else 'no captions came with'} {v['id']}  {v['title'][:60]}")
            budget -= v["seconds"] if ok else 0
    elif a.cmd == "label":
        print(f"listened to {label.label_folder(raw, a.model, a.device)} videos")
    elif a.cmd == "prepare":
        show(prepare_folder(raw, data, mouth.model_path(data / "models"), Rules(min_speaking=a.min_speaking), a.min_agreement))
    elif a.cmd == "my-clips":
        clips = akouo.take(a.folder, data, mouth.model_path(data / "models"), unchecked=a.unchecked)
        have = {c["id"] for c in dataset.load(manifest)} if manifest.exists() else set()
        with manifest.open("a") as f:
            for c in clips:
                if c["id"] not in have:
                    f.write(json.dumps(c, ensure_ascii=False) + "\n")
        print(f"{len(clips)} of your clips are in the dataset")
    elif a.cmd == "my-score":
        show(akouo.score(a.folder))
    elif a.cmd == "stats":
        show(dataset.stats(dataset.load(manifest)))
    elif a.cmd == "credits":
        (data / "CREDITS.md").write_text(dataset.credits(dataset.load(manifest)))
        print(f"wrote {data / 'CREDITS.md'}")
    elif a.cmd == "export":
        use = set(a.use.split(","))
        show(dataset.export_auto_avsr([c for c in dataset.load(manifest) if c["use"] in use], data, a.out, a.tokens))
    elif a.cmd == "score":
        readings = {r["id"]: r["text"] for r in map(json.loads, a.readings.read_text().splitlines()) if r}
        show(score([c for c in dataset.load(manifest) if dataset.split_of(c) == a.split], readings, a.by))


if __name__ == "__main__":
    main()
