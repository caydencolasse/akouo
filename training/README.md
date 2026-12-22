# Training akouo's own lip-reading model

Silent dictation today sends your camera clip to GPT-6.3 Astra or Claude. This folder is the start
of akouo's own open-source lip-reading model: the tool that builds its training data, and the plan
for training it.

## What is realistic

Reading lips alone cannot be made almost 100% accurate, by anyone. Many sounds look identical on
the lips ("pat", "bat" and "mat"), so the picture does not contain the whole answer.

| Model | Training video | Words wrong on TED talks (LRS3 test) |
| --- | --- | --- |
| Best published (Google, private data) | about 100,000 hours | about 12.5% |
| Best open-source (Auto-AVSR) | 3,448 hours | 19.1% |
| Open-source with public data only | 400 to 1,700 hours | 21% to 31% |

Those numbers are for professional speakers, face on, in good light. A September 2026 benchmark
(AVSRBench, arXiv 2609.10366) ran the same open models on other kinds of video: 43% wrong on read
sentences, and more words wrong than right on video calls and fixed commands. More TED talks and
podcasts will not close that gap, because that is the kind of video the models already know.

What does move akouo towards "it just works":

1. **Train on what akouo sees.** One person, a laptop camera, mouthing without sound. Clips of you,
   with words you checked, are worth far more per hour than web video.
2. **Let a language model finish the job.** The lip model proposes several readings; a text model
   picks the one that makes sense given what you dictated before and your dictionary. This is the
   step Apple Intelligence, Qwen and anything in Ollama can do, because it is text only.
3. **Adapt to each user.** A few minutes of someone's own clips, fine-tuned on their computer.
4. **Use sound when there is any.** A whisper plus lips is far more accurate than lips alone.

A reasonable target is under 10% of words wrong for a user who has given akouo ten minutes of
practice clips. That is a goal to measure against, not a result.

Sign language is a different problem with a different model (hands and body, not lips, and its own
grammar). Nothing here covers it yet.

## What you may train on

Every clip carries the licence of the video it came from, and the default is to use only what a
paid product may use.

| Class | What it is | Used by default |
| --- | --- | --- |
| open | CC BY, CC0, public domain, your own recordings, videos you have written permission for | yes |
| research | TED talks (CC BY-NC-ND), other non-commercial licences, LRS2 and LRS3 | only with `--use open,research` |
| closed | Everything else, including the standard YouTube licence | never |

Three things to settle with a lawyer before a model ships:

- **TED talks and most podcasts are not open.** A model trained on them is for experiments. To ship
  one, ask the owner for permission and list those videos with `licence = "permission"`.
- **The published model weights are research-only too.** Auto-AVSR's code is Apache 2.0, but its
  ready-made weights were trained on research datasets. akouo's model has to be trained from
  scratch on open data to be sold or released under MIT.
- **Faces are personal data.** The dataset keeps only a small grey mouth close-up, but privacy laws
  (GDPR, Illinois BIPA) may still apply. Publish the list of videos, not the clips, and remove a
  video when its owner asks.

## The tool

```bash
cd training
uv venv -p 3.12 && uv pip install -e ".[dev]" sentencepiece
```

It needs `ffmpeg`. On Linux it also needs `apt-get install libegl1 libgles2`.

```bash
cp sources.example.toml sources.toml             # say where to look
.venv/bin/akouo-lips find sources.toml           # list videos with licence and captions; downloads nothing
.venv/bin/akouo-lips download sources.toml --max-hours 10
.venv/bin/akouo-lips label                       # optional: listen to each video (see below)
.venv/bin/akouo-lips prepare                     # cut mouth close-ups with their words
.venv/bin/akouo-lips stats                       # hours by licence, source and split
.venv/bin/akouo-lips credits                     # CREDITS.md: the videos used
```

Run `find` and `download` from a home or office computer. YouTube refuses cloud servers.

`prepare` follows the largest face, cuts a steady 96 × 96 grey close-up of the mouth at 25 pictures
a second, and keeps a captioned moment only if the face is large enough, turned towards the camera,
alone on screen, and the lips move in time with the sound. It prints how many moments it dropped
and why. Everything lands in `data/` (not committed): `clips/`, and `manifest.jsonl` with one line
per clip.

### Speech labelling

`label` runs the Whisper speech model on each downloaded video, on your computer, and writes down
every word with its time. Install it once with `uv pip install -e ".[label]"`. Run it before
`prepare`. It does two things:

- **Checks captions.** A captioned moment is kept only if at least 80% of its caption words were
  also heard (`prepare --min-agreement`). This removes captions that are paraphrased, translated or
  out of step with the picture.
- **Labels videos that have no captions**, which is most podcasts. Take them with
  `download --captions written,automatic,none`.

```bash
.venv/bin/akouo-lips label --model large-v3      # most accurate; wants a graphics card
.venv/bin/akouo-lips label                       # "small": fine on a laptop, more mistakes
```

Words that come from speech alone carry the speech model's mistakes into the training data, so use
`large-v3` for anything you train on. Each clip's `labels` field says where its words came from:
`captions`, `captions checked by speech`, or `speech`.

### Your own clips

akouo keeps two kinds of clip on your computer, in the `lipreading` folder of its data folder
(Settings → Data and Privacy):

- **Practice clips.** Settings → Silent dictation → Practice shows a sentence; you mouth it and
  press Done. The words are known for certain. Sentences come from your own dictations, plus a
  built-in English set. Turn on "Have the model read each clip" to see how many words today's
  model gets right; that uses one silent dictation per clip.
- **Corrected dictations.** With **learn from my corrections** on, each silent dictation is kept,
  and fixing its text in History records the right words.

```bash
.venv/bin/akouo-lips my-score ~/path/to/lipreading   # how well akouo reads your lips today
.venv/bin/akouo-lips my-clips ~/path/to/lipreading   # add these clips to the dataset
```

`my-score` is the number to beat. It counts clips that a model read and whose right words are
known: practice clips recorded with the score switch on, and dictations you corrected.

### Training

The data goes to [Auto-AVSR](https://github.com/mpc001/auto_avsr) (Apache 2.0), the open-source
trainer behind the 19.1% above:

```bash
git clone https://github.com/mpc001/auto_avsr
.venv/bin/akouo-lips export out --tokens auto_avsr/spm/unigram
cd auto_avsr
python train.py --modality video --root-dir ../out --train-file akouo_train.csv --val-file akouo_val.csv --test-file akouo_test.csv
```

This needs rented graphics cards. As a rough guide, a first useful model needs several hundred
hours of clips and days on several cards; check the trainer's notes before budgeting.

Score any model on the held-out test clips (people it never saw in training):

```bash
.venv/bin/akouo-lips score readings.jsonl          # lines of {"id": ..., "text": ...}
```

## What has and has not been tested

- Tested (`.venv/bin/pytest`, 24 checks): captions, licences, scoring, clip choosing, speech
  labelling, and the whole path from a video to the trainer's files, on a test video made from one
  photo.
- Speech labelling was run once with the real Whisper model (the smallest one) on a test clip with
  a computer voice: word times were right and the clip was cut into its three sentences, with one
  phrase misheard. It has not been run on real recordings or with the larger models.
- Listing YouTube search results works. Reading a video's licence and downloading it could not be
  tested from the cloud machine this was built on.
- Not yet run on real talking video: the "lips move with the sound" threshold (0.3) is a starting
  value. Check the first batch by eye and adjust `--min-speaking`.
- The practice screen was run in the real app with a stand-in camera: it recorded, saved the clip
  with its sentence, and `my-clips` read it. Scoring a clip with a model was not run (it needs an
  API key).
- No model has been trained.

## Next steps

1. Run `find`, `download` and `prepare` on a first 10 hours and look at the clips.
2. Record a few minutes of practice clips in akouo, with the score switch on, for a baseline.
3. Train a first model on open data, score it with `score` and `my-score`.
4. Run it inside akouo with a text model choosing between its readings.
