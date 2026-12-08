"""Face analysis: eye aspect ratio (EAR), mouth aspect ratio (MAR) and head pose.

Supports both MediaPipe Tasks (`FaceLandmarker`, MediaPipe >= 0.10.30 / 1.x) and legacy
MediaPipe Solutions (`mp.solutions.face_mesh`, MediaPipe < 0.10.22). If neither is available,
`available` is False and the server tells the browser so the dashboard can suggest Demo mode.
All video stays in memory: frames are decoded, measured and dropped.
"""
from __future__ import annotations

import math
import threading
from dataclasses import dataclass
from pathlib import Path


@dataclass
class FaceMetrics:
    face_detected: bool
    ear: float | None = None
    mar: float | None = None
    yaw: float = 0.0  # degrees, approximate
    pitch: float = 0.0  # degrees, approximate


# MediaPipe Face Mesh / FaceLandmarker landmark ids (p1..p6 ordering used by the EAR formula)
LEFT_EYE = [362, 385, 387, 263, 373, 380]
RIGHT_EYE = [33, 160, 158, 133, 153, 144]
MOUTH_TOP, MOUTH_BOTTOM, MOUTH_LEFT, MOUTH_RIGHT = 13, 14, 78, 308
NOSE_TIP, CHEEK_L, CHEEK_R, FOREHEAD, CHIN = 1, 234, 454, 10, 152

MODEL_PATH = Path(__file__).resolve().parent.parent / "assets" / "face_landmarker.task"


def _dist(a, b) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def eye_aspect_ratio(p) -> float:
    """EAR = (|p2-p6| + |p3-p5|) / (2 |p1-p4|)."""
    return (_dist(p[1], p[5]) + _dist(p[2], p[4])) / (2.0 * _dist(p[0], p[3]) + 1e-9)


def mouth_aspect_ratio(top, bottom, left, right) -> float:
    return _dist(top, bottom) / (_dist(left, right) + 1e-9)


class FaceAnalyzer:
    def __init__(self) -> None:
        self.available = False
        self.reason = ""
        self._mesh = None
        self._landmarker = None
        self._mp = None
        self._cv2 = None
        self._np = None
        self._lock = threading.Lock()
        try:
            import cv2  # type: ignore
            import mediapipe as mp  # type: ignore
            import numpy as np  # type: ignore

            self._cv2, self._np, self._mp = cv2, np, mp
            solutions = getattr(mp, "solutions", None)
            if solutions is not None and hasattr(solutions, "face_mesh"):
                self._mesh = solutions.face_mesh.FaceMesh(
                    static_image_mode=False,
                    max_num_faces=1,
                    refine_landmarks=True,
                    min_detection_confidence=0.5,
                    min_tracking_confidence=0.5,
                )
                self.available = True
            elif MODEL_PATH.is_file():
                from mediapipe.tasks import python as mp_python  # type: ignore
                from mediapipe.tasks.python import vision  # type: ignore

                options = vision.FaceLandmarkerOptions(
                    base_options=mp_python.BaseOptions(model_asset_path=str(MODEL_PATH)),
                    running_mode=vision.RunningMode.IMAGE,
                    num_faces=1,
                    min_face_detection_confidence=0.5,
                    min_face_presence_confidence=0.5,
                    min_tracking_confidence=0.5,
                )
                self._landmarker = vision.FaceLandmarker.create_from_options(options)
                self.available = True
            else:
                self.reason = (
                    f"FaceLandmarker model not found at {MODEL_PATH.name}. Use Demo mode."
                )
        except Exception as exc:
            self.reason = f"Face analysis is not available on the server ({type(exc).__name__}). Use Demo mode."

    def _extract_landmarks(self, rgb_img):
        if self._mesh is not None:
            result = self._mesh.process(rgb_img)
            if not result.multi_face_landmarks:
                return None
            return result.multi_face_landmarks[0].landmark

        if self._landmarker is not None:
            mp_img = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=rgb_img)
            result = self._landmarker.detect(mp_img)
            if not result.face_landmarks:
                return None
            return result.face_landmarks[0]

        return None

    def analyze(self, jpeg_bytes: bytes) -> FaceMetrics:
        if not self.available:
            return FaceMetrics(face_detected=False)
        cv2, np = self._cv2, self._np
        img = cv2.imdecode(np.frombuffer(jpeg_bytes, np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            return FaceMetrics(face_detected=False)
        h, w = img.shape[:2]
        if w > 480:
            scale = 480 / w
            img = cv2.resize(img, (480, int(h * scale)))
            h, w = img.shape[:2]
        rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        with self._lock:
            lm = self._extract_landmarks(rgb)
        if not lm:
            return FaceMetrics(face_detected=False)

        def pt(i):
            return (lm[i].x * w, lm[i].y * h)

        left = eye_aspect_ratio([pt(i) for i in LEFT_EYE])
        right = eye_aspect_ratio([pt(i) for i in RIGHT_EYE])
        mar = mouth_aspect_ratio(pt(MOUTH_TOP), pt(MOUTH_BOTTOM), pt(MOUTH_LEFT), pt(MOUTH_RIGHT))

        nose, cl, cr = pt(NOSE_TIP), pt(CHEEK_L), pt(CHEEK_R)
        yaw_ratio = (nose[0] - cl[0]) / (cr[0] - cl[0] + 1e-9)
        top, chin = pt(FOREHEAD), pt(CHIN)
        pitch_ratio = (nose[1] - top[1]) / (chin[1] - top[1] + 1e-9)
        return FaceMetrics(
            face_detected=True,
            ear=(left + right) / 2.0,
            mar=mar,
            yaw=(yaw_ratio - 0.5) * 90.0,
            pitch=(pitch_ratio - 0.55) * 120.0,
        )


_analyzer: FaceAnalyzer | None = None


def get_analyzer() -> FaceAnalyzer:
    global _analyzer
    if _analyzer is None:
        _analyzer = FaceAnalyzer()
    return _analyzer
