"""Creates one sample session (about 32 minutes) so every screen has data on first run.

Run again with:  python -m app.seed --force
"""
from __future__ import annotations

import math
import random
import sys
from datetime import timedelta

from sqlalchemy import select

from ..database import Base, SessionLocal, engine
from ..models import DriveSession, Event, Sample
from ..timeutil import utcnow

DURATION = 32 * 60 + 10  # seconds
# (offset seconds, driver_state, notification, detail, kind)
EVENTS = [
    (0, "monitoring", "info", "Camera connected and session started.", "system"),
    (120, "safe", "success", "Driver monitoring calibrated.", "state"),
    (480, "warning", "warning", "Eye aspect ratio dropped below 0.25.", "state"),
    (780, "safe", "success", "Driver attention returned to normal.", "state"),
    (1020, "distracted", "warning", "Attention moved away from the road.", "state"),
    (1440, "safe", "success", "Driver returned to an alert state.", "state"),
    (1680, "warning", "warning", "Early signs of drowsiness detected.", "state"),
    (1800, "drowsy", "danger", "Eyes closed beyond the configured threshold.", "state"),
]
# (start, end, state)
WINDOWS = [(480, 540, "warning"), (1020, 1097, "distracted"), (1680, 1736, "warning"), (1800, 1839, "drowsy")]


def _state_at(t: int) -> str:
    for a, b, s in WINDOWS:
        if a <= t < b:
            return s
    return "safe"


def seed(force: bool = False) -> bool:
    Base.metadata.create_all(engine)
    db = SessionLocal()
    try:
        if not force and db.scalars(select(DriveSession)).first():
            return False
        rnd = random.Random(7)
        end = utcnow()
        start = end - timedelta(seconds=DURATION)
        sess = DriveSession(started_at=start, ended_at=end, source="sample")
        db.add(sess)
        db.flush()
        for off, ds, notif, detail, kind in EVENTS:
            db.add(Event(session_id=sess.id, ts=start + timedelta(seconds=off), driver_state=ds,
                         notification=notif, detail=detail, kind=kind))
        for t in range(0, DURATION, 5):
            st = _state_at(t)
            base = 0.28 + 0.015 * math.sin(t / 90) + rnd.uniform(-0.015, 0.015)
            ear = {"warning": 0.23, "distracted": 0.27, "drowsy": 0.17}.get(st, base) + rnd.uniform(-0.01, 0.01)
            drows = {"warning": 45, "drowsy": 90}.get(st, rnd.uniform(5, 14))
            distr = {"distracted": 70}.get(st, rnd.uniform(4, 12))
            db.add(Sample(session_id=sess.id, ts=start + timedelta(seconds=t), ear=round(ear, 3),
                          drowsiness=drows, distraction=distr, state=st))
        db.commit()
        return True
    finally:
        db.close()


if __name__ == "__main__":
    print("Seeded sample session." if seed(force="--force" in sys.argv) else "Database already has data (use --force).")
