"""The whole pipeline on a video, from pictures to clips to the trainer's files.

Needs ffmpeg, the face model and one sample photo (both downloaded once from Google's public
MediaPipe files). Skipped when they can't be fetched.
"""
import json
import subprocess
import urllib.request
from pathlib import Path

import pytest

from akouo_lips import dataset, media, mouth
from akouo_lips.cli import main

CACHE = Path(__file__).parent / ".cache"
PHOTO = "https://storage.googleapis.com/mediapipe-assets/business-person.png"
TOKENS = "https://raw.githubusercontent.com/mpc001/auto_avsr/main/spm/unigram/"

VTT = """WEBVTT

00:00:00.500 --> 00:00:03.900
>> The quick brown fox jumps over the lazy dog.

00:00:04.000 --> 00:00:07.500
[Music] She sells sea shells by the sea shore.

00:00:08.200 --> 00:00:12.000
Please send the report before noon tomorrow.

00:00:14.500 --> 00:00:18.500
This line is a narrator while the lips stay shut.

00:00:20.500 --> 00:00:23.000
Nobody is on screen for this one.
"""


def fetch(url: str, name: str) -> Path:
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(exist_ok=True)
        try:
            urllib.request.urlretrieve(url, path)
        except Exception as e:
            pytest.skip(f"couldn't download {url}: {e}")
    return path


@pytest.fixture(scope="module")
def video() -> Path:
    from fake_video import make

    out = CACHE / "talk.mp4"
    model, photo = fetch(mouth.MODEL_URL, "face_landmarker.task"), fetch(PHOTO, "face.png")
    if not out.exists():
        make(photo, model, out)
    return out


def test_video_to_training_files(video: Path, tmp_path: Path, capsys):
    mine = tmp_path / "mine"
    mine.mkdir()
    (mine / "talk.mp4").write_bytes(video.read_bytes())
    (mine / "talk.vtt").write_text(VTT)
    sources = tmp_path / "sources.toml"
    sources.write_text(f'[[source]]\nname = "mine"\nkind = "folder"\npath = "{mine}"\nlicence = "own"\n')
    data = tmp_path / "data"
    (data / "models").mkdir(parents=True)
    (data / "models" / "face_landmarker.task").write_bytes((CACHE / "face_landmarker.task").read_bytes())

    main(["--data", str(data), "download", str(sources)])
    main(["--data", str(data), "prepare"])
    clips = dataset.load(data / "manifest.jsonl")

    # The two stretches of real talking are kept; the narrator and the empty picture are not.
    assert [c["text"] for c in clips] == [
        "the quick brown fox jumps over the lazy dog she sells sea shells by the sea shore",
        "please send the report before noon tomorrow",
    ]
    assert all(c["speaking"] > 0.6 and c["licence"] == "own" and c["use"] == "open" for c in clips)
    assert "lips don't move with the sound" in capsys.readouterr().out

    # Each clip is a 96 x 96 close-up at 25 pictures a second, with its sound beside it.
    for c in clips:
        w, h, seconds = media.probe(data / c["path"])
        assert (w, h) == (96, 96) and abs(seconds - c["seconds"]) < 0.1
        assert (data / c["path"]).with_suffix(".wav").exists()
    rate = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", str(data / clips[0]["path"])],
                          capture_output=True, text=True).stdout.strip()
    assert rate == "25/1"

    # Running again does the work once.
    main(["--data", str(data), "prepare"])
    assert len(dataset.load(data / "manifest.jsonl")) == 2

    # The trainer's files: videos, and one line per clip with its word pieces as numbers.
    pytest.importorskip("sentencepiece")
    tokens = CACHE / "unigram"
    tokens.mkdir(exist_ok=True)
    for name in ("unigram5000.model", "unigram5000_units.txt"):
        if not (tokens / name).exists():
            (tokens / name).write_bytes(fetch(TOKENS + name, name).read_bytes())
    out = tmp_path / "export"
    main(["--data", str(data), "export", str(out), "--tokens", str(tokens)])
    rows = [line.split(",") for f in sorted((out / "labels").glob("akouo_*.csv")) for line in f.read_text().splitlines()]
    assert len(rows) == 2
    for name, path, frames, ids in rows:
        assert name == "akouo" and (out / name / path).exists() and int(frames) > 25
        assert all(0 < int(i) < 5000 for i in ids.split())


def test_your_own_akouo_clips(video: Path, tmp_path: Path):
    """akouo records the lower face at 384 x 256; the middle square becomes the 96 x 96 close-up."""
    folder = tmp_path / "lipreading" / "abc"
    folder.mkdir(parents=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-t", "4", "-i", str(video), "-vf", "crop=384:256:60:150", "-an", str(folder / "clip.mp4")], check=True)
    (folder / "sample.json").write_text(json.dumps({"id": "abc", "model": "gpt-6.3-astra", "language": "en", "read": "the quick brown box", "text": "The quick brown box.",
                                                    "corrected": "The quick brown fox.", "cropped": True}))
    data = tmp_path / "data"
    (data / "models").mkdir(parents=True)
    (data / "models" / "face_landmarker.task").write_bytes((CACHE / "face_landmarker.task").read_bytes())
    main(["--data", str(data), "my-clips", str(folder.parent)])
    main(["--data", str(data), "my-clips", str(folder.parent)])  # again: no duplicates
    (c,) = dataset.load(data / "manifest.jsonl")
    assert c["text"] == "the quick brown fox" and c["labels"] == "typed" and c["licence"] == "own" and c["frames"] == 100
    assert media.probe(data / c["path"])[:2] == (96, 96)


def raw_video(video: Path, tmp_path: Path, captions: bool, heard: list) -> Path:
    data = tmp_path / "data"
    folder = data / "raw" / "talk"
    folder.mkdir(parents=True)
    (data / "models").mkdir()
    (data / "models" / "face_landmarker.task").write_bytes((CACHE / "face_landmarker.task").read_bytes())
    (folder / "video.mp4").write_bytes(video.read_bytes())
    if captions:
        (folder / "captions.vtt").write_text(VTT)
    (folder / "meta.json").write_text(json.dumps({"id": "talk", "licence": "cc-by", "channel": "Someone", "labels": "captions" if captions else "speech"}))
    (folder / "heard.json").write_text(json.dumps({"model": "test", "words": heard}))
    return data


def words(text: str, start: float, end: float) -> list:
    parts = text.split()
    step = (end - start) / len(parts)
    return [[round(start + i * step, 2), round(start + (i + 0.8) * step, 2), w] for i, w in enumerate(parts)]


def test_captions_that_do_not_match_the_speech_are_dropped(video: Path, tmp_path: Path, capsys):
    heard = words("The quick brown fox jumps over the lazy dog.", 0.5, 3.9) + words("She sells sea shells by the sea shore.", 4.0, 7.5) \
        + words("Something else entirely was said at this point.", 8.2, 12.0)
    data = raw_video(video, tmp_path, captions=True, heard=heard)
    main(["--data", str(data), "prepare"])
    (c,) = dataset.load(data / "manifest.jsonl")
    assert c["text"].startswith("the quick brown fox") and c["agreement"] == 1.0 and c["labels"] == "captions checked by speech"
    assert "captions don't match what was said" in capsys.readouterr().out


def test_a_video_without_captions_uses_the_heard_words(video: Path, tmp_path: Path):
    heard = words("The quick brown fox jumps over the lazy dog.", 0.5, 3.9) + words("A narrator talks while the lips are shut.", 14.5, 18.5)
    data = raw_video(video, tmp_path, captions=False, heard=heard)
    main(["--data", str(data), "prepare"])
    (c,) = dataset.load(data / "manifest.jsonl")
    assert c["text"] == "the quick brown fox jumps over the lazy dog" and c["labels"] == "speech" and c["agreement"] is None
