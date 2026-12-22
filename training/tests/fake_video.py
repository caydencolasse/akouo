"""Makes a test video from one face photo.

0-14 s   the jaw opens in time with a synthetic voice: someone talking on screen
14-20 s  the voice goes on but the lips stay shut: a narrator
20-24 s  a cut to an empty picture: nobody on screen
"""
import subprocess
import wave
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

FPS, HZ, SECONDS = 25, 16000, 24


def make(photo: Path, model: Path, out: Path, speech: Path | None = None) -> None:
    """With `speech` (a 16 kHz mono WAV of at most 14 s), the jaw follows that recording instead."""
    img = cv2.imread(str(photo))
    scale = 720 / img.shape[0]
    img = cv2.resize(img, (int(img.shape[1] * scale) // 2 * 2, 720))
    h, w = img.shape[:2]
    options = vision.FaceLandmarkerOptions(base_options=mp_python.BaseOptions(model_asset_path=str(model)), num_faces=1)
    with vision.FaceLandmarker.create_from_options(options) as finder:
        face = finder.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB))).face_landmarks[0]

    def pt(k: int) -> np.ndarray:
        return np.array([face[k].x * w, face[k].y * h])

    lip_y = (pt(13)[1] + pt(14)[1]) / 2
    mouth_w = float(np.linalg.norm(pt(291) - pt(61)))
    chin_y = pt(152)[1]
    cx = (pt(61)[0] + pt(291)[0]) / 2

    # Syllables: bursts of loudness, about four a second, with pauses.
    rng = np.random.default_rng(0)
    n = FPS * SECONDS
    loud = np.zeros(n)
    t = 0
    while t < n:
        length = int(rng.integers(3, 7))
        if rng.random() < 0.8:
            burst = np.hanning(length + 2)[1:-1] * rng.uniform(0.5, 1)
            loud[t : t + length] = burst[: max(0, min(length, n - t))]
        t += length + int(rng.integers(0, 3))

    spoken = None
    if speech:
        with wave.open(str(speech)) as f:
            spoken = np.frombuffer(f.readframes(f.getnframes()), np.int16).astype(np.float32) / 32768
        spoken = np.pad(spoken, (0, n * HZ // FPS))[: n * HZ // FPS]
        level = np.sqrt((spoken.reshape(n, -1) ** 2).mean(axis=1))
        loud = np.clip(level / max(level.max(), 1e-6) * 1.5, 0, 1)

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    below = np.clip((yy - lip_y) / max(chin_y - lip_y, 1), 0, 1.6)
    weight = np.where(below <= 1, np.minimum(below * 6, 1), np.clip(1.6 - below, 0, 1) / 0.6)
    weight = weight * np.exp(-((xx - cx) / (1.1 * mouth_w)) ** 2)

    voice = out.with_suffix(".voice.wav")
    sound = np.repeat(loud, HZ // FPS) * np.sin(2 * np.pi * 180 * np.arange(n * HZ // FPS) / HZ) * 0.5 if spoken is None else spoken
    with wave.open(str(voice), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(HZ)
        f.writeframes((sound * 32767).astype(np.int16).tobytes())

    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(FPS), "-i", "-", "-i", str(voice),
           "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-c:a", "aac", "-shortest", str(out)]
    writer = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(n):
        second = i / FPS
        if second >= 20:
            writer.stdin.write(np.full((h, w, 3), 60, np.uint8).tobytes())
            continue
        opening = loud[i] * 0.28 * mouth_w if second < 14 else 0.0
        # Pull everything below the lip line down, fading out under the chin.
        frame = cv2.remap(img, xx, (yy - opening * weight).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        if opening > 1:  # the dark inside of the mouth
            cv2.ellipse(frame, (int(cx), int(lip_y + opening / 2)), (int(mouth_w * 0.33), max(1, int(opening / 2))), 0, 0, 360, (25, 20, 40), -1)
        drift = np.float32([[1, 0, 6 * np.sin(second * 0.9)], [0, 1, 4 * np.sin(second * 0.6)]])  # the head moves a little
        writer.stdin.write(cv2.warpAffine(frame, drift, (w, h), borderMode=cv2.BORDER_REPLICATE).tobytes())
    writer.stdin.close()
    writer.wait()
    voice.unlink()
