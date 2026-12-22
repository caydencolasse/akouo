import numpy as np

from akouo_lips.captions import Cue
from akouo_lips.mouth import Track, runs, steady
from akouo_lips.segment import choose, speaking_score, sync_lag


def track(n, ok=None, eyes=60.0, yaw=5.0, faces=1, gap=None):
    ok = np.ones(n, bool) if ok is None else ok
    f = lambda v: np.full(n, v, np.float32)  # noqa: E731
    return Track(ok, f(300), f(200), f(eyes), f(0), f(yaw), f(0.05) if gap is None else gap.astype(np.float32), np.full(n, faces, np.int32))


def talking(n, seed=0):
    rng = np.random.default_rng(seed)
    loud = np.clip(np.convolve(rng.random(n) > 0.6, np.ones(4) / 4, mode="same"), 0, 1)
    return loud.astype(np.float32)


def test_speaking_score_follows_the_sound_even_when_it_lags():
    loud = talking(200)
    assert speaking_score(loud * 0.2, loud) > 0.7
    late = np.roll(loud, 3) * 0.2  # lips three pictures behind the sound
    assert sync_lag(late, loud) == 3 and speaking_score(late, loud, lag=3) > 0.7
    others = [speaking_score(talking(200, seed=s) * 0.2, loud) for s in range(1, 30)]  # someone else's lips
    assert np.median(others) < 0.15 and max(others) < 0.4
    assert speaking_score(np.zeros(200, np.float32), loud) == 0.0  # lips shut


def test_runs_stop_at_missing_faces_and_cuts():
    ok = np.ones(100, bool)
    ok[40:45] = False
    tr = track(100, ok)
    tr.cx[70:] += 200  # the picture cuts to someone else
    assert runs(tr) == [(0, 40), (45, 70), (70, 100)]


def test_steady_smooths_inside_a_run_only():
    tr = track(60)
    tr.cx[:30] += np.tile([3, -3], 15)  # shaking
    tr.cx[30:] += 500  # a cut
    out = steady(tr)
    assert np.abs(np.diff(out.cx[2:28])).max() < 1.5
    assert out.cx[29] < 310 and out.cx[30] > 790  # the cut stays sharp


def test_choose_keeps_good_moments_and_says_why_others_go():
    n = 25 * 40
    loud = talking(n)
    ok = np.ones(n, bool)
    ok[25 * 30 :] = False  # nobody on screen for the last ten seconds
    tr = track(n, ok, gap=loud * 0.2)
    tr.open[25 * 10 : 25 * 20] = 0.02  # lips shut from 10 s to 20 s
    tr.yaw[25 * 20 : 25 * 25] = 60  # looking away from 20 s to 25 s
    lines = [Cue(1, 5, "one two three four five six"), Cue(11, 15, "a narrator speaks here now"), Cue(21, 24, "looking away from the camera"),
             Cue(26, 29, "word"), Cue(31, 35, "nobody is on screen now")]
    kept, dropped = choose(tr, lines, loud)
    assert [k["text"] for k in kept] == ["one two three four five six"]
    assert kept[0]["speaking"] > 0.7 and kept[0]["first"] == 22 and kept[0]["last"] == 128
    assert dropped == {"lips don't move with the sound": 1, "face turned away": 1, "words don't fit the time": 1, "no face, or the picture cuts away": 1}


def test_choose_drops_small_faces_and_crowds():
    n = 25 * 12
    loud = talking(n)
    lines = [Cue(1, 5, "one two three four five six")]
    assert choose(track(n, eyes=15, gap=loud * 0.2), lines, loud)[1] == {"face too small": 1}
    assert choose(track(n, faces=2, gap=loud * 0.2), lines, loud)[1] == {"more than one face": 1}
    assert len(choose(track(n, gap=loud * 0.2), lines, None)[0]) == 1  # no sound to check against: kept
