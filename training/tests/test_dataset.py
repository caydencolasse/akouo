import json
from pathlib import Path

import pytest

from akouo_lips import akouo, collect, dataset
from akouo_lips.score import score


def clip(i, speaker, licence="cc-by", text="hello there", source="talks"):
    return {"id": f"v{i}_0", "path": f"clips/v{i}/0.mp4", "frames": 100, "seconds": 4.0, "text": text, "video": f"v{i}", "speaker": speaker,
            "source": source, "licence": licence, "use": "open", "labels": "captions", "credit": {"title": f"Talk {i}", "channel": speaker, "url": f"https://example.org/{i}"}}


def test_a_speaker_is_never_in_two_splits():
    clips = [clip(i, f"person{i % 40}") for i in range(400)]
    where = {}
    for c in clips:
        where.setdefault(c["speaker"], set()).add(dataset.split_of(c))
    assert all(len(s) == 1 for s in where.values())
    assert {"train", "test"} <= set().union(*where.values())


def test_your_own_clips_are_split_one_by_one():
    parts = {dataset.split_of({**clip(i, "me", licence="own")}) for i in range(300)}
    assert parts == {"train", "val", "test"}


def test_stats_and_credits():
    clips = [clip(1, "ann"), clip(2, "bob"), {**clip(3, "me", licence="own", source="akouo"), "credit": {}}]
    s = dataset.stats(clips)
    assert s["clips"] == 3 and s["speakers"] == 3 and s["hours by licence"] == {"cc-by": 0.0, "own": 0.0}
    text = dataset.credits(clips)
    assert "- Talk 1, ann, cc-by, https://example.org/1" in text and "akouo" not in text


def test_score_counts_a_missing_reading_as_all_wrong():
    clips = [clip(1, "ann", text="the cat sat on the mat"), clip(2, "bob", text="hello there", source="news")]
    result = score(clips, {"v1_0": "the cat sat on a mat"})
    assert result["all"] == {"clips": 2, "words wrong %": 37.5, "letters wrong %": result["all"]["letters wrong %"]}
    assert result["talks"]["words wrong %"] == 16.7 and result["news"]["words wrong %"] == 100.0


def test_youtube_video_description():
    info = {"id": "abc", "title": "A talk", "channel": "Lab", "duration": 300, "license": "Creative Commons Attribution license (reuse allowed)",
            "subtitles": {"en-US": [{}]}, "automatic_captions": {"en": [{}], "fr": [{}]}}
    source = {"name": "lab", "licence": "auto", "language": "en"}
    v = collect.describe(info, source)
    assert (v["licence"], v["use"], v["captions"]) == ("cc-by", "open", "written")
    assert collect.usable(v, {"open"}, {"written"})
    plain = collect.describe({**info, "license": None, "subtitles": {}}, source)
    assert (plain["use"], plain["captions"]) == ("closed", "automatic") and not collect.usable(plain, {"open", "research"}, {"written", "automatic"})
    ted = collect.describe({**info, "license": None}, {**source, "licence": "cc-by-nc-nd"})
    assert ted["use"] == "research" and not collect.usable(ted, {"open"}, {"written"}) and collect.usable(ted, {"open", "research"}, {"written"})


def test_sources_file(tmp_path: Path):
    f = tmp_path / "sources.toml"
    f.write_text('[[source]]\nname = "a"\nkind = "youtube"\nurl = "https://www.youtube.com/@a"\n\n[[source]]\nname = "b"\nkind = "folder"\npath = "x"\nlicence = "own"\n')
    a, b = collect.read_sources(f)
    assert a["licence"] == "auto" and a["language"] == "en" and b["licence"] == "own"
    f.write_text('[[source]]\nname = "b"\nkind = "folder"\npath = "x"\n')
    with pytest.raises(ValueError):
        collect.read_sources(f)


def test_scoring_your_own_clips(tmp_path: Path):
    def sample(i, read, corrected, model="gpt-6.3-astra"):
        d = tmp_path / str(i)
        d.mkdir()
        (d / "clip.mp4").write_bytes(b"")
        (d / "sample.json").write_text(json.dumps({"id": str(i), "model": model, "read": read, "text": read, "corrected": corrected, "cropped": True}))

    sample(1, "send the report by new tomorrow", "Send the report by noon tomorrow.")
    sample(2, "hello there", "Hello there")
    sample(3, "something", None)
    sample(4, None, "A practice sentence nobody read.", model="practice")
    result = akouo.score(tmp_path)
    assert result["clips"] == 4 and result["can't be scored (not corrected, or not read by a model)"] == 2 and "practice" not in result["models"]
    assert result["models"]["gpt-6.3-astra"] == {"clips": 2, "words": 8, "words wrong %": 12.5}
