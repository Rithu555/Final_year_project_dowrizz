"""Helpers for drive sessions and the events written during them."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import DriveSession, Event
from ..timeutil import iso, utcnow


def get_active(db: Session) -> DriveSession | None:
    return db.scalars(
        select(DriveSession).where(DriveSession.ended_at.is_(None)).order_by(DriveSession.id.desc())
    ).first()


def get_latest(db: Session) -> DriveSession | None:
    return get_active(db) or db.scalars(select(DriveSession).order_by(DriveSession.id.desc())).first()


def add_event(
    db: Session,
    session_id: int,
    driver_state: str,
    notification: str,
    detail: str,
    kind: str = "state",
    ts=None,
) -> Event:
    ev = Event(
        session_id=session_id,
        ts=ts or utcnow(),
        driver_state=driver_state,
        notification=notification,
        detail=detail,
        kind=kind,
        status="Recorded",
    )
    db.add(ev)
    db.commit()
    return ev


def event_dict(ev: Event) -> dict:
    return {
        "id": ev.id,
        "session_id": ev.session_id,
        "ts": iso(ev.ts),
        "driver_state": ev.driver_state,
        "notification": ev.notification,
        "detail": ev.detail,
        "status": ev.status,
        "kind": ev.kind,
    }


def start_session(db: Session, source: str) -> DriveSession:
    active = get_active(db)
    if active:
        return active
    s = DriveSession(source=source)
    db.add(s)
    db.commit()
    detail = "Demo mode session started." if source == "demo" else "Camera connected and session started."
    add_event(db, s.id, "monitoring", "info", detail, kind="system", ts=s.started_at)
    return s


def end_session(db: Session, session: DriveSession) -> DriveSession:
    if session.ended_at is None:
        session.ended_at = utcnow()
        db.commit()
    return session
