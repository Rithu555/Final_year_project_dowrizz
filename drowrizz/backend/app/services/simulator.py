"""Scripted driver for Demo mode. Feeds the same engine as the real camera, so thresholds apply."""
from __future__ import annotations

import random

from .detector import FaceMetrics

# (seconds, behaviour)
SCRIPT = [
    (10, "alert"),
    (4, "away"),
    (8, "alert"),
    (3, "yawn"),
    (8, "alert"),
    (3, "tired"),
    (6, "alert"),
    (6, "asleep"),
    (16, "alert"),
]
CYCLE = sum(d for d, _ in SCRIPT)


class DemoSimulator:
    def __init__(self, seed: int | None = None):
        self._rng = random.Random(seed)

    def _phase(self, elapsed: float) -> str:
        x = elapsed % CYCLE
        for dur, name in SCRIPT:
            if x < dur:
                return name
            x -= dur
        return "alert"

    def metrics_at(self, elapsed: float) -> FaceMetrics:
        phase = self._phase(elapsed)
        r = self._rng
        if phase == "yawn":
            return FaceMetrics(True, ear=0.25 + r.uniform(-0.01, 0.01), mar=0.58 + r.uniform(-0.02, 0.02), yaw=r.uniform(-4, 4), pitch=3)
        if phase == "tired":
            return FaceMetrics(True, ear=0.20 + r.uniform(-0.01, 0.01), mar=0.3, yaw=r.uniform(-4, 4), pitch=5)
        if phase == "asleep":
            return FaceMetrics(True, ear=0.13 + r.uniform(-0.01, 0.01), mar=0.25, yaw=r.uniform(-3, 3), pitch=12)
        if phase == "away":
            return FaceMetrics(True, ear=0.28 + r.uniform(-0.01, 0.01), mar=0.3, yaw=38 + r.uniform(-3, 3), pitch=2)
        # alert, with a short blink every ~4 s (too short to count as eye closure)
        blink = (elapsed % 4.0) < 0.25
        ear = 0.15 if blink else 0.28 + r.uniform(-0.015, 0.015)
        return FaceMetrics(True, ear=ear, mar=0.3, yaw=r.uniform(-6, 6), pitch=r.uniform(-3, 3))
