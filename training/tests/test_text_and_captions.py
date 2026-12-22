from akouo_lips.captions import parse_vtt, utterances
from akouo_lips.licences import allowed, from_youtube, licence_class
from akouo_lips.text import normalise, word_errors

WRITTEN = """WEBVTT

1
00:00:00.500 --> 00:00:03.900
>> The quick brown fox
jumps over the lazy dog.

00:00:04.000 --> 00:00:07.500
[Music] She sells <i>sea shells</i>.

00:00:09.000 --> 00:00:09.800
(applause)

00:01:10,000 --> 00:01:12,000
ANNA: Don’t stop.
"""

# YouTube's automatic captions: each cue shows the line before it again, then the new words.
SCROLLING = """WEBVTT
Kind: captions

00:00:00.160 --> 00:00:02.230 align:start position:0%
 
hello<00:00:00.480><c> and</c><00:00:00.640><c> welcome</c>

00:00:02.230 --> 00:00:02.240 align:start position:0%
hello and welcome
 

00:00:02.240 --> 00:00:04.150 align:start position:0%
hello and welcome
to<00:00:02.400><c> the</c><00:00:02.560><c> show</c>

00:00:04.150 --> 00:00:04.160 align:start position:0%
to the show
 
"""


def test_normalise_keeps_words_and_apostrophes():
    assert normalise("Don’t STOP, [Music] okay? (laughs) ♪ la la ♪") == "don't stop okay"
    assert normalise("Zürich: 3 cafés — 'quoted'") == "zürich 3 cafés quoted"


def test_word_errors():
    assert word_errors("the cat sat", "The cat sat.") == (0, 3)
    assert word_errors("the cat sat on the mat", "the bat sat on mat") == (2, 6)
    assert word_errors("hello there", "") == (2, 2)


def test_written_captions():
    cues = parse_vtt(WRITTEN)
    assert [c.text for c in cues] == ["The quick brown fox jumps over the lazy dog.", "[Music] She sells sea shells.", "Don’t stop."]
    assert (cues[0].start, cues[0].end) == (0.5, 3.9)
    assert cues[2].start == 70.0


def test_scrolling_captions_say_each_word_once():
    cues = parse_vtt(SCROLLING)
    assert " ".join(c.text for c in cues) == "hello and welcome to the show"


def test_utterances_join_lines_that_follow_each_other():
    joined = utterances(parse_vtt(WRITTEN))
    assert [normalise(u.text) for u in joined] == ["the quick brown fox jumps over the lazy dog she sells sea shells", "don't stop"]
    assert (joined[0].start, joined[0].end) == (0.5, 7.5)
    assert all(u.end - u.start <= 12 for u in utterances(parse_vtt(WRITTEN), max_s=5))


def test_licences():
    assert from_youtube("Creative Commons Attribution license (reuse allowed)") == "cc-by"
    assert from_youtube("Standard YouTube License") == "all-rights-reserved"
    assert from_youtube(None) == "all-rights-reserved"
    assert licence_class("cc-by") == "open" and licence_class("cc-by-nc-nd") == "research" and licence_class("all-rights-reserved") == "closed"
    assert allowed("own", {"open"}) and not allowed("cc-by-nc-nd", {"open"}) and allowed("cc-by-nc-nd", {"open", "research"})
    assert not allowed("all-rights-reserved", {"open", "research"})
