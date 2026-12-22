"""Turns one video with captions into mouth close-ups with the words said in each."""
import json
from pathlib import Path

import numpy as np

from . import media, mouth
from .captions import Cue, parse_vtt, utterances
from .licences import licence_class
from .segment import Rules, choose
from .text import normalise


def prepare_video(video: Path, lines: list[Cue], meta: dict, out: Path, model: Path, rules: Rules = Rules()) -> tuple[list[dict], dict[str, int]]:
    """Writes clips/<video id>/<start>.mp4 (+ .wav) under `out`. Returns the clips and why others were dropped.

    `meta` needs: id, licence, and for credit: url, title, channel. `speaker` keeps one person's
    clips together when the data is split; it defaults to the channel.
    """
    tr = mouth.track(media.frames(video), model)
    sound = media.audio(video)
    loud = media.loudness(sound, len(tr)) if len(sound) else None
    picks, dropped = choose(tr, lines, loud, rules)
    if not picks:
        return [], dropped

    smooth = mouth.steady(tr)
    wanted = np.full(len(tr), -1, np.int32)  # which clip each picture belongs to
    for n, pick in enumerate(picks):
        wanted[pick["first"] : pick["last"]] = n
    crops = [np.zeros((p["last"] - p["first"], mouth.SIZE, mouth.SIZE), np.uint8) for p in picks]
    for i, bgr in enumerate(media.frames(video)):
        if i >= len(tr):
            break
        n = wanted[i]
        if n >= 0:
            crops[n][i - picks[n]["first"]] = mouth.crop(bgr, smooth.cx[i], smooth.cy[i], smooth.eyes[i], smooth.roll[i])

    folder = out / "clips" / meta["id"]
    folder.mkdir(parents=True, exist_ok=True)
    hop = media.AUDIO_HZ // media.FPS
    clips = []
    for pick, pictures in zip(picks, crops):
        name = f"{int(pick['first'] * 1000 / media.FPS):08d}"
        media.write_gray_mp4(folder / f"{name}.mp4", pictures)
        if len(sound):
            media.write_wav(folder / f"{name}.wav", sound[pick["first"] * hop : pick["last"] * hop])
        clips.append({
            "id": f"{meta['id']}_{name}",
            "path": f"clips/{meta['id']}/{name}.mp4",
            "frames": int(len(pictures)),
            "seconds": round(len(pictures) / media.FPS, 2),
            "text": normalise(pick["text"]),
            "written": pick["text"],
            "language": meta.get("language", "en"),
            "labels": meta.get("labels", "captions"),
            "speaking": pick["speaking"],
            "eyes_px": pick["eyes_px"],
            "yaw": pick["yaw"],
            "video": meta["id"],
            "start": round(pick["first"] / media.FPS, 2),
            "speaker": meta.get("speaker") or meta.get("channel") or meta["id"],
            "source": meta.get("source", ""),
            "licence": meta["licence"],
            "use": licence_class(meta["licence"]),
            "credit": {k: meta[k] for k in ("title", "channel", "url") if meta.get(k)},
        })
    return clips, dropped


def prepare_folder(raw: Path, out: Path, model: Path, rules: Rules = Rules(), log=print) -> dict:
    """Prepares every raw/<id>/ that has video.mp4, captions.vtt and meta.json. Safe to run again."""
    manifest = out / "manifest.jsonl"
    done = {json.loads(line)["video"] for line in manifest.open()} if manifest.exists() else set()
    seen = out / "prepared.txt"
    done |= set(seen.read_text().split()) if seen.exists() else set()
    total = {"videos": 0, "clips": 0, "hours": 0.0, "dropped": {}}
    for folder in sorted(p for p in raw.iterdir() if p.is_dir()):
        video, subs, info = folder / "video.mp4", folder / "captions.vtt", folder / "meta.json"
        if folder.name in done or not (video.exists() and subs.exists() and info.exists()):
            continue
        meta = json.loads(info.read_text())
        lines = utterances(parse_vtt(subs.read_text(encoding="utf-8", errors="replace")))
        clips, dropped = prepare_video(video, lines, meta, out, model, rules)
        with manifest.open("a") as f:
            for clip in clips:
                f.write(json.dumps(clip, ensure_ascii=False) + "\n")
        with seen.open("a") as f:
            f.write(folder.name + "\n")
        total["videos"] += 1
        total["clips"] += len(clips)
        total["hours"] += sum(c["seconds"] for c in clips) / 3600
        for reason, n in dropped.items():
            total["dropped"][reason] = total["dropped"].get(reason, 0) + n
        log(f"{folder.name}: kept {len(clips)} of {len(lines)} captioned moments" + (f" (dropped: {dropped})" if dropped else ""))
    return total
