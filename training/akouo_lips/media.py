"""Reads and writes video and sound through ffmpeg."""
import json
import subprocess
import wave
from collections.abc import Iterator
from pathlib import Path

import numpy as np

FPS = 25  # every clip is 25 pictures a second, the rate lip-reading models are trained at
AUDIO_HZ = 16000


def probe(path: Path) -> tuple[int, int, float]:
    """(width, height, seconds) of the first video stream."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", str(path)],
        capture_output=True, text=True, check=True,
    ).stdout
    info = json.loads(out)
    stream = info["streams"][0]
    return int(stream["width"]), int(stream["height"]), float(info["format"].get("duration", 0))


def frames(path: Path, max_height: int = 720) -> Iterator[np.ndarray]:
    """Every picture of the video at 25 a second, as BGR arrays, at most `max_height` tall."""
    w, h, _ = probe(path)
    if h > max_height:
        w, h = int(round(w * max_height / h / 2)) * 2, max_height
    cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-vf", f"fps={FPS},scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    size = w * h * 3
    try:
        while True:
            buf = proc.stdout.read(size)
            if len(buf) < size:
                break
            yield np.frombuffer(buf, np.uint8).reshape(h, w, 3)
    finally:
        proc.stdout.close()
        proc.wait()


def audio(path: Path) -> np.ndarray:
    """The sound as 16 kHz mono samples between -1 and 1. Empty if the video has none."""
    cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-vn", "-ac", "1", "-ar", str(AUDIO_HZ), "-f", "s16le", "-"]
    raw = subprocess.run(cmd, capture_output=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


def loudness(samples: np.ndarray, n_frames: int) -> np.ndarray:
    """How loud the sound is during each picture (one value per 1/25 s)."""
    hop = AUDIO_HZ // FPS
    padded = np.zeros(n_frames * hop, np.float32)
    padded[: min(len(samples), len(padded))] = samples[: len(padded)]
    return np.sqrt((padded.reshape(n_frames, hop) ** 2).mean(axis=1))


def write_gray_mp4(path: Path, pictures: np.ndarray) -> None:
    """Saves T x H x W grey pictures as a small MP4."""
    t, h, w = pictures.shape
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{w}x{h}", "-r", str(FPS), "-i", "-",
           "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-an", str(path)]
    subprocess.run(cmd, input=pictures.astype(np.uint8).tobytes(), check=True)


def write_wav(path: Path, samples: np.ndarray) -> None:
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(AUDIO_HZ)
        f.writeframes((np.clip(samples, -1, 1) * 32767).astype(np.int16).tobytes())
