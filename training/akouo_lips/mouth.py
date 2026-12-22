"""Finds the speaker's mouth in every picture and cuts out a steady close-up of it.

The close-up is the one lip-reading models are trained on: 96 x 96 grey pixels, head tilt removed,
one and a half times as wide as the distance between the eyes, centred on the mouth.
"""
import math
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from .media import FPS

SIZE = 96
MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"

# Points of MediaPipe's face mesh.
EYE_A, EYE_B = (33, 133), (362, 263)  # corners of each eye
MOUTH = (61, 291, 13, 14)  # corners, inner upper lip, inner lower lip
LIP_TOP, LIP_BOTTOM = 13, 14


@dataclass
class Track:
    """One row per picture. `ok` is False where no usable face was found."""
    ok: np.ndarray  # bool
    cx: np.ndarray  # mouth centre, pixels
    cy: np.ndarray
    eyes: np.ndarray  # distance between the eyes, pixels
    roll: np.ndarray  # head tilt, degrees
    yaw: np.ndarray  # head turned away from the camera, degrees
    open: np.ndarray  # how far the lips are apart, as a share of the distance between the eyes
    faces: np.ndarray  # how many faces were in the picture

    def __len__(self) -> int:
        return len(self.ok)


def model_path(cache: Path) -> Path:
    path = cache / "face_landmarker.task"
    if not path.exists():
        cache.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(MODEL_URL, path)
    return path


def track(pictures, model: Path, max_faces: int = 3) -> Track:
    """Follows the largest face through the video."""
    import mediapipe as mp
    from mediapipe.tasks import python as mp_python
    from mediapipe.tasks.python import vision

    options = vision.FaceLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=str(model)),
        running_mode=vision.RunningMode.VIDEO,
        num_faces=max_faces,
        output_facial_transformation_matrixes=True,
    )
    rows = []
    with vision.FaceLandmarker.create_from_options(options) as finder:
        for i, bgr in enumerate(pictures):
            h, w = bgr.shape[:2]
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
            found = finder.detect_for_video(image, int(i * 1000 / FPS))
            best = None
            for face, pose in zip(found.face_landmarks, found.facial_transformation_matrixes):
                pt = lambda k: np.array([face[k].x * w, face[k].y * h])  # noqa: E731
                eye_a = (pt(EYE_A[0]) + pt(EYE_A[1])) / 2
                eye_b = (pt(EYE_B[0]) + pt(EYE_B[1])) / 2
                eyes = float(np.linalg.norm(eye_b - eye_a))
                if best is not None and eyes <= best[2]:
                    continue
                centre = np.mean([pt(k) for k in MOUTH], axis=0)
                roll = math.degrees(math.atan2(eye_b[1] - eye_a[1], eye_b[0] - eye_a[0]))
                forward = np.asarray(pose)[:3, 2]  # where the face points, in the camera's axes
                yaw = abs(math.degrees(math.atan2(forward[0], abs(forward[2]) + 1e-9)))
                gap = float(np.linalg.norm(pt(LIP_BOTTOM) - pt(LIP_TOP))) / max(eyes, 1e-6)
                best = (centre[0], centre[1], eyes, roll, yaw, gap)
            n = len(found.face_landmarks)
            rows.append((True, *best, n) if best else (False, 0, 0, 0, 0, 0, 0, n))
    cols = list(zip(*rows)) if rows else [[]] * 8
    return Track(np.array(cols[0], bool), *(np.array(c, np.float32) for c in cols[1:7]), np.array(cols[7], np.int32))


def steady(tr: Track, window: int = 7) -> Track:
    """Smooths the crop so it doesn't shake. Never smooths across a missing face or a cut."""
    out = Track(tr.ok.copy(), tr.cx.copy(), tr.cy.copy(), tr.eyes.copy(), tr.roll.copy(), tr.yaw, tr.open, tr.faces)
    for a, b in runs(tr):
        for name in ("cx", "cy", "eyes", "roll"):
            src = getattr(tr, name)[a:b]
            k = window if len(src) >= window else len(src) - (len(src) % 2 == 0)
            if k >= 3:
                pad = k // 2
                smooth = np.convolve(np.pad(src, pad, mode="edge"), np.ones(k) / k, mode="valid")
                getattr(out, name)[a:b] = smooth
    return out


def runs(tr: Track, jump: float = 0.5) -> list[tuple[int, int]]:
    """Stretches of pictures [a, b) that show the same face without a cut."""
    out, start = [], None
    for i in range(len(tr)):
        moved = start is not None and i > 0 and tr.ok[i] and (
            math.hypot(tr.cx[i] - tr.cx[i - 1], tr.cy[i] - tr.cy[i - 1]) > jump * tr.eyes[i - 1]
        )
        if start is not None and (not tr.ok[i] or moved):
            out.append((start, i))
            start = None
        if start is None and tr.ok[i]:
            start = i
    if start is not None:
        out.append((start, len(tr)))
    return out


def crop(bgr: np.ndarray, cx: float, cy: float, eyes: float, roll: float, scale: float = 1.5) -> np.ndarray:
    """The 96 x 96 grey mouth close-up of one picture."""
    side = max(scale * eyes, 1.0)
    m = cv2.getRotationMatrix2D((float(cx), float(cy)), float(roll), SIZE / side)
    m[0, 2] += SIZE / 2 - cx
    m[1, 2] += SIZE / 2 - cy
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY) if bgr.ndim == 3 else bgr
    return cv2.warpAffine(gray, m, (SIZE, SIZE), flags=cv2.INTER_AREA if side > SIZE else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
