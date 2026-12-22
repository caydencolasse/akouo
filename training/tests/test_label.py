from akouo_lips.label import agreement, heard_between, lines


def said(text, start=0.0, each=0.4, pause_after=()):
    words, t = [], start
    for i, w in enumerate(text.split()):
        words.append((round(t, 2), round(t + each * 0.8, 2), w))
        t += each + (1.0 if i in pause_after else 0)
    return words


def test_lines_break_at_pauses_sentence_ends_and_length():
    words = said("Hello there everyone and welcome back. Today we look at lips so stay", pause_after={9})
    assert [c.text for c in lines(words)] == ["Hello there everyone and welcome back.", "Today we look at", "lips so stay"]
    long = lines(said(" ".join(["word"] * 100)), max_s=12)
    assert len(long) > 1 and all(c.end - c.start <= 12 for c in long)
    assert lines(said("Hi.")) == []  # under a second: too short to learn from


def test_heard_between_and_agreement():
    words = said("the quick brown fox jumps over", start=10)
    assert heard_between(words, 10.3, 11.5) == "quick brown fox"
    assert agreement("The quick brown fox.", "the quick brown fox") == 1.0
    assert agreement("the quick brown fox", "the quick brown box") == 0.75
    assert agreement("completely different words here", "nothing alike at all") == 0.0
