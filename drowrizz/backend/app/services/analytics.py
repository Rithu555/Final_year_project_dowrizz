"""Builds the Analytics screen from stored samples and events."""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import DriveSession, Event, Sample
from ..timeutil import iso, utcnow
from .engine import safety_score
from .sessions import get_latest

STATES = ["safe", "warning", "distracted", "drowsy"]
MAX_GAP = 5.0  # seconds one sample can represent


def _fmt(seconds: float) -> str:
    s = int(round(seconds))
    return f"{s // 3600}h {s % 3600 // 60}m" if s >= 3600 else f"{s // 60}m {s % 60:02d}s"


def build(db: Session, scope: str, session_id: int | None, tz_offset: int = 0) -> dict:
    now = utcnow()
    if scope == "today":
        local_now = now + timedelta(minutes=tz_offset)
        start = local_now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(minutes=tz_offset)
        sessions = list(db.scalars(select(DriveSession).where(DriveSession.started_at >= start)))
        ids = [s.id for s in sessions]
        label_start = min((s.started_at for s in sessions), default=None)
        label_end = now
    else:
        session = db.get(DriveSession, session_id) if session_id else get_latest(db)
        sessions = [session] if session else []
        ids = [session.id] if session else []
        label_start = session.started_at if session else None
        label_end = (session.ended_at or now) if session else None

    if not ids:
        return {"scope": scope, "empty": True}

    samples = list(db.scalars(select(Sample).where(Sample.session_id.in_(ids)).order_by(Sample.ts)))
    events = list(db.scalars(select(Event).where(Event.session_id.in_(ids)).order_by(Event.ts)))

    # time spent in each driver state
    seconds = {k: 0.0 for k in STATES}
    for i, smp in enumerate(samples):
        nxt = samples[i + 1].ts if i + 1 < len(samples) and samples[i + 1].session_id == smp.session_id else None
        w = min((nxt - smp.ts).total_seconds(), MAX_GAP) if nxt else 1.0
        if smp.state in seconds:
            seconds[smp.state] += max(w, 0)
    total = sum(seconds.values()) or 1.0
    time_by_state = [
        {"state": k, "seconds": round(seconds[k]), "label": _fmt(seconds[k]), "percent": round(seconds[k] / total * 100)}
        for k in STATES
    ]

    ears = [s.ear for s in samples if s.ear is not None]
    avg_ear = round(sum(ears) / len(ears), 2) if ears else None
    scores = [safety_score(s.drowsiness, s.distraction) for s in samples]
    score = round(sum(scores) / len(scores)) if scores else None

    # EAR line: at most 40 points, averaged per bucket
    series = []
    pts = [s for s in samples if s.ear is not None]
    if pts:
        n = min(40, len(pts))
        size = len(pts) / n
        for b in range(n):
            chunk = pts[int(b * size): max(int((b + 1) * size), int(b * size) + 1)]
            series.append({"t": iso(chunk[0].ts), "ear": round(sum(c.ear for c in chunk) / len(chunk), 3)})

    warn = sum(1 for e in events if e.kind == "state" and e.notification == "warning" and e.driver_state in ("warning", "distracted"))
    danger = sum(1 for e in events if e.kind == "state" and e.notification == "danger")
    duration = (label_end - label_start).total_seconds() if label_start and label_end else 0

    return {
        "scope": scope,
        "empty": False,
        "safety_score": score,
        "driver_alerts": {"total": warn + danger, "warning": warn, "danger": danger},
        "average_ear": avg_ear,
        "ear_series": series,
        "time_by_state": time_by_state,
        "monitoring_seconds": round(total),
        "summary": {
            "started_at": iso(label_start),
            "duration_seconds": round(duration),
            "events_recorded": len(events),
            "emergency_calls": sum(1 for e in events if e.kind == "emergency_call"),
        },
    }
