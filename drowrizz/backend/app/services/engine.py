"""Turns raw face metrics into a driver state, drowsiness / distraction levels and a safety score.

Pure Python, no I/O, so it is easy to test. `t` is a monotonic time in seconds.
"""
from __future__ import annotations

from collections import deque
from dataclasses import asdict, dataclass

from ..schemas import Settings
from .detector import FaceMetrics

SAFE, WARNING, DROWSY, DISTRACTED = "safe", "warning", "drowsy", "distracted"


@dataclass
class Detection:
    state: str
    reason: str
    face_detected: bool
    ear: float | None
    mar: float | None
    yaw: float
    pitch: float
    drowsiness: float
    distraction: float
    perclos: float
    safety_score: int
    closed_for: float
    away_for: float
    eyes_closed: bool = False
    yawning: bool = False
    mouth_open_for: float = 0.0

    def to_dict(self) -> dict:
        d = asdict(self)
        for k in ("ear", "mar", "yaw", "pitch", "drowsiness", "distraction", "perclos", "closed_for", "away_for", "mouth_open_for"):
            if d[k] is not None:
                d[k] = round(d[k], 3)
        return d


def safety_score(drowsiness: float, distraction: float) -> int:
    """0-100 score: drowsiness counts for 65 %, distraction for 35 %."""
    return max(0, min(100, round(100 - (0.65 * drowsiness + 0.35 * distraction))))


class DetectionEngine:
    PERCLOS_WINDOW = 60.0  # seconds
    PERCLOS_WARN = 0.20  # share of time eyes are closed that counts as early drowsiness
    PERCLOS_MIN_DATA = 10.0  # seconds of data needed before PERCLOS is trusted
    YAW_LIMIT = 25.0
    PITCH_LIMIT = 22.0
    YAWN_SECONDS = 0.8
    YAWN_MEMORY = 20.0

    def __init__(self, settings: Settings):
        self.settings = settings
        self.reset()

    def reset(self) -> None:
        self._closed_since: float | None = None
        self._away_since: float | None = None
        self._yawn_since: float | None = None
        self._last_yawn: float = -1e9
        self._window: deque[tuple[float, float, bool]] = deque()
        self._last_t: float | None = None

    def update_settings(self, settings: Settings) -> None:
        self.settings = settings

    def _perclos(self, t: float) -> float:
        while self._window and t - self._window[0][0] > self.PERCLOS_WINDOW:
            self._window.popleft()
        total = sum(dt for _, dt, _ in self._window)
        if total < self.PERCLOS_MIN_DATA:
            return 0.0
        return sum(dt for _, dt, closed in self._window if closed) / total

    def process(self, m: FaceMetrics, t: float) -> Detection:
        s = self.settings
        closed = m.face_detected and m.ear is not None and m.ear < s.ear_threshold
        away = (
            (not m.face_detected)
            or abs(m.yaw) > self.YAW_LIMIT
            or abs(m.pitch) > self.PITCH_LIMIT
        )

        # Time spent in each condition
        if closed:
            self._closed_since = self._closed_since if self._closed_since is not None else t
        else:
            self._closed_since = None
        if away:
            self._away_since = self._away_since if self._away_since is not None else t
        else:
            self._away_since = None
        closed_for = (t - self._closed_since) if self._closed_since is not None else 0.0
        away_for = (t - self._away_since) if self._away_since is not None else 0.0

        # Yawns (mouth open for a sustained moment)
        mouth_open = m.face_detected and m.mar is not None and m.mar >= s.mar_threshold
        if mouth_open:
            self._yawn_since = self._yawn_since if self._yawn_since is not None else t
        else:
            self._yawn_since = None
        mouth_open_for = (t - self._yawn_since) if self._yawn_since is not None else 0.0
        yawning = mouth_open_for >= self.YAWN_SECONDS
        if yawning:
            self._last_yawn = t
        yawned_recently = t - self._last_yawn <= self.YAWN_MEMORY

        # PERCLOS over the last minute
        if self._last_t is not None and m.face_detected:
            self._window.append((t, min(t - self._last_t, 1.0), bool(closed)))
        self._last_t = t
        perclos = self._perclos(t)

        # State, most serious first
        state, reason = SAFE, "Driver is alert."
        if closed_for >= s.danger_delay:
            state, reason = DROWSY, "Eyes closed beyond the configured threshold."
        elif closed_for >= s.warning_delay:
            state, reason = WARNING, f"Eyes closed — eye aspect ratio dropped below {s.ear_threshold:.2f}."
        elif yawning:
            state, reason = WARNING, "Mouth open / yawn detected — driver may feel sleepy or unwell."
        elif perclos >= self.PERCLOS_WARN:
            state, reason = WARNING, "Early signs of drowsiness detected."
        elif away_for >= s.warning_delay:
            state = DISTRACTED
            reason = (
                "Attention moved away from the road."
                if m.face_detected
                else "Driver's face is not visible to the camera."
            )

        # Levels shown on the dashboard
        closure_pct = min(1.0, closed_for / s.danger_delay) * 100
        perclos_pct = min(1.0, perclos / 0.30) * 60
        drowsiness = min(100.0, max(closure_pct, perclos_pct) + (15 if (yawning or yawned_recently) else 0))
        pose_pct = 0.0
        if m.face_detected:
            pose_pct = min(60.0, max(0.0, max(abs(m.yaw) - 10, abs(m.pitch) - 8)) / 30 * 60)
        away_pct = min(1.0, away_for / s.danger_delay) * 100
        distraction = min(100.0, max(pose_pct, away_pct))

        return Detection(
            state=state,
            reason=reason,
            face_detected=m.face_detected,
            ear=m.ear,
            mar=m.mar,
            yaw=m.yaw,
            pitch=m.pitch,
            drowsiness=drowsiness,
            distraction=distraction,
            perclos=perclos,
            safety_score=safety_score(drowsiness, distraction),
            closed_for=closed_for,
            away_for=away_for,
            eyes_closed=closed,
            yawning=yawning,
            mouth_open_for=mouth_open_for,
        )
