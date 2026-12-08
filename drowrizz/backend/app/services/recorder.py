"""Writes events when the driver state changes, and one analytics sample per second."""
from __future__ import annotations

import time

from sqlalchemy.orm import Session

from ..models import Sample
from ..timeutil import utcnow
from .engine import DISTRACTED, DROWSY, SAFE, WARNING, Detection
from .sessions import add_event, event_dict

# state -> (notification type, fallback text)
NOTIFY = {
    SAFE: "success",
    WARNING: "warning",
    DISTRACTED: "warning",
    DROWSY: "danger",
}
SAFE_TEXT = "Driver returned to an alert state."


class EventRecorder:
    def __init__(self, db: Session, session_id: int | None):
        self.db = db
        self.session_id = session_id
        self._prev: str | None = None
        self._prev_yawning: bool = False
        self._last_sample = 0.0

    def record(self, det: Detection) -> list[dict]:
        if self.session_id is None:
            return []
        new_events: list[dict] = []

        # one sample per second for analytics
        now = time.monotonic()
        if now - self._last_sample >= 1.0:
            self._last_sample = now
            self.db.add(
                Sample(
                    session_id=self.session_id,
                    ts=utcnow(),
                    ear=det.ear,
                    drowsiness=det.drowsiness,
                    distraction=det.distraction,
                    state=det.state,
                )
            )
            self.db.commit()

        # an event on every state change (the very first reading is the baseline)
        if self._prev is None:
            self._prev = det.state
            self._prev_yawning = det.yawning
            if det.state == SAFE:
                return new_events
        if det.state != self._prev:
            detail = SAFE_TEXT if det.state == SAFE else det.reason
            ev = add_event(self.db, self.session_id, det.state, NOTIFY[det.state], detail)
            new_events.append(event_dict(ev))
            self._prev = det.state
        elif det.yawning and not self._prev_yawning and det.state == WARNING:
            ev = add_event(self.db, self.session_id, det.state, NOTIFY[det.state], det.reason)
            new_events.append(event_dict(ev))
        self._prev_yawning = det.yawning
        return new_events
