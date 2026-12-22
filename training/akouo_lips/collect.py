"""Finds videos to learn from and downloads the ones you are allowed to use.

Sources are listed in a TOML file (see sources.example.toml). Three kinds:

  youtube  a channel, playlist, search or single video. With licence = "auto" each video's own
           licence is read from YouTube, so only Creative Commons (CC BY) videos pass as "open".
  folder   videos already on disk: <name>.mp4, with <name>.vtt captions beside it if you have them.
  akouo    the clips akouo itself keeps when "learn from my corrections" is on.
"""
import json
import shutil
import tomllib
from pathlib import Path

from .licences import allowed, from_youtube, licence_class


def read_sources(path: Path) -> list[dict]:
    sources = tomllib.loads(path.read_text())["source"]
    for s in sources:
        s.setdefault("licence", "auto")
        s.setdefault("language", "en")
        s.setdefault("limit", 50)
        if s["kind"] != "youtube" and s["licence"] == "auto":
            raise ValueError(f"source {s['name']}: say which licence these videos have")
    return sources


def _captions(info: dict, language: str) -> str:
    has = lambda tracks: any(k == language or k.startswith(language + "-") for k in (tracks or {}))  # noqa: E731
    return "written" if has(info.get("subtitles")) else "automatic" if has(info.get("automatic_captions")) else "none"


def describe(info: dict, source: dict) -> dict:
    """What we need to know about one YouTube video, from yt-dlp's description of it."""
    licence = from_youtube(info.get("license")) if source["licence"] == "auto" else source["licence"]
    return {
        "id": info["id"],
        "url": info.get("webpage_url") or f"https://www.youtube.com/watch?v={info['id']}",
        "title": info.get("title", ""),
        "channel": info.get("channel") or info.get("uploader") or "",
        "seconds": info.get("duration") or 0,
        "licence": licence,
        "use": licence_class(licence),
        "captions": _captions(info, source["language"]),
        "language": source["language"],
        "source": source["name"],
    }


class _Quiet:
    """Keeps yt-dlp's own messages off the screen; problems are reported once, in plain words."""
    def debug(self, _): pass
    def warning(self, _): pass
    def error(self, _): pass


_BASE = {"quiet": True, "no_warnings": True, "logger": _Quiet()}


def find(source: dict, log=print) -> list[dict]:
    """Lists a YouTube source's videos with their licence and captions. Downloads nothing."""
    from yt_dlp import YoutubeDL

    with YoutubeDL({**_BASE, "extract_flat": "in_playlist", "playlistend": source["limit"]}) as ydl:
        listing = ydl.extract_info(source["url"], download=False)
    entries = listing.get("entries") or [listing]
    found = []
    with YoutubeDL({**_BASE, "skip_download": True}) as ydl:
        for entry in list(entries)[: source["limit"]]:
            url = entry.get("url") or entry.get("webpage_url") or f"https://www.youtube.com/watch?v={entry['id']}"
            try:
                found.append(describe(ydl.extract_info(url, download=False), source))
            except Exception as e:  # a private or removed video shouldn't stop the list
                if "not a bot" in str(e):
                    log("  YouTube is refusing this computer (it asks to confirm you're not a bot). Run this from a home or office computer, not a cloud server.")
                    break
                log(f"  skipped {url}: {str(e)[:120]}")
    return found


def usable(video: dict, use: set[str], captions: set[str]) -> bool:
    return allowed(video["licence"], use) and video["captions"] in captions and video["seconds"] >= 20


def download(video: dict, raw: Path) -> bool:
    """Saves raw/<id>/video.mp4, captions.vtt (if the video has captions) and meta.json. At most 720p: plenty for a mouth."""
    from yt_dlp import YoutubeDL

    folder = raw / video["id"]
    if (folder / "video.mp4").exists() and (folder / "meta.json").exists():
        return True
    folder.mkdir(parents=True, exist_ok=True)
    lang = video["language"]
    options = {
        **_BASE, "noprogress": True,
        "format": "bv*[height<=720][vcodec^=avc1]+ba[ext=m4a]/b[height<=720]/b",
        "merge_output_format": "mp4",
        "outtmpl": str(folder / "video.%(ext)s"),
        "writesubtitles": video["captions"] == "written",
        "writeautomaticsub": video["captions"] == "automatic",
        "subtitleslangs": [lang, f"{lang}-.*"],
        "subtitlesformat": "vtt",
    }
    with YoutubeDL(options) as ydl:
        ydl.download([video["url"]])
    subs = sorted(folder.glob("video.*.vtt"))
    if not (folder / "video.mp4").exists() or (not subs and video["captions"] != "none"):
        return False
    if subs:
        subs[0].rename(folder / "captions.vtt")
    labels = {"written": "captions", "automatic": "automatic captions", "none": "speech"}[video["captions"]]
    (folder / "meta.json").write_text(json.dumps({**video, "labels": labels}, ensure_ascii=False, indent=2))
    return True


def take_folder(source: dict, raw: Path) -> int:
    """Copies your own videos into raw/ with the licence you gave. <name>.vtt captions beside a video are optional."""
    n = 0
    for video in sorted(Path(source["path"]).expanduser().glob("*.mp4")):
        subs = video.with_suffix(".vtt")
        vid = f"{source['name']}-{video.stem}"
        folder = raw / vid
        folder.mkdir(parents=True, exist_ok=True)
        if not (folder / "video.mp4").exists():
            shutil.copyfile(video, folder / "video.mp4")
        if subs.exists():
            shutil.copyfile(subs, folder / "captions.vtt")
        meta = {"id": vid, "title": video.stem, "channel": source.get("speaker", source["name"]), "licence": source["licence"],
                "language": source["language"], "source": source["name"], "labels": "captions" if subs.exists() else "speech"}
        (folder / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2))
        n += 1
    return n
