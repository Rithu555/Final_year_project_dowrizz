"""REST endpoints: health, sessions, events, analytics, settings, emergency."""
from __future__ import annotations

import csv
import io

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import DriveSession, Event
from ..schemas import (EventCreate, EventOut, EventPage, EventSummary, LocationIn, SessionOut,
                       SessionStart, Settings, TriggerIn)
from ..services import analytics as analytics_service
from ..services import sessions as sessions_service
from ..services import settings_store
from ..services.detector import get_analyzer
from ..services.emergency import emergency
from ..timeutil import iso

router = APIRouter(prefix="/api")


# ---------- health ----------
@router.get("/health")
def health():
    a = get_analyzer()
    return {"status": "ok", "ai_available": a.available, "ai_reason": a.reason}


# ---------- sessions ----------
@router.post("/sessions/start", response_model=SessionOut)
def start_session(body: SessionStart | None = None, db: Session = Depends(get_db)):
    return sessions_service.start_session(db, (body or SessionStart()).source)


@router.post("/sessions/{session_id}/end", response_model=SessionOut)
def end_session(session_id: int, db: Session = Depends(get_db)):
    s = db.get(DriveSession, session_id)
    if not s:
        raise HTTPException(404, "Session not found.")
    emergency.reset()
    return sessions_service.end_session(db, s)


@router.get("/sessions/current", response_model=SessionOut | None)
def current_session(db: Session = Depends(get_db)):
    return sessions_service.get_latest(db)


# ---------- events ----------
def _event_query(session_id, driver_state, notification, q):
    stmt = select(Event).where(Event.session_id == session_id)
    if driver_state:
        stmt = stmt.where(Event.driver_state.in_([s.strip() for s in driver_state.split(",") if s.strip()]))
    if notification:
        stmt = stmt.where(Event.notification.in_([s.strip() for s in notification.split(",") if s.strip()]))
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(Event.detail).like(like), func.lower(Event.driver_state).like(like),
                              func.lower(Event.notification).like(like)))
    return stmt


@router.get("/events", response_model=EventPage)
def list_events(
    session_id: int | None = None,
    driver_state: str | None = None,
    notification: str | None = None,
    q: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(8, ge=1, le=200),
    db: Session = Depends(get_db),
):
    if session_id is None:
        latest = sessions_service.get_latest(db)
        session_id = latest.id if latest else 0
    stmt = _event_query(session_id, driver_state, notification, q)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    items = db.scalars(stmt.order_by(Event.ts.desc(), Event.id.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    allev = db.scalars(select(Event).where(Event.session_id == session_id).order_by(Event.ts)).all()
    session = db.get(DriveSession, session_id) if session_id else None
    summary = EventSummary(
        events_recorded=len(allev),
        driver_alerts=sum(1 for e in allev if e.kind == "state" and e.notification in ("warning", "danger")),
        emergency_calls=sum(1 for e in allev if e.kind == "emergency_call"),
        range_start=session.started_at if session else None,
        range_end=(session.ended_at or (allev[-1].ts if allev else session.started_at)) if session else None,
    )
    return EventPage(items=[EventOut.model_validate(e) for e in items], total=total, page=page,
                     page_size=page_size, summary=summary)


@router.post("/events", response_model=EventOut, status_code=201)
def create_event(body: EventCreate, db: Session = Depends(get_db)):
    active = sessions_service.get_active(db)
    if not active:
        raise HTTPException(409, "Start monitoring before recording events.")
    return sessions_service.add_event(db, active.id, body.driver_state, body.notification, body.detail, kind="system")


@router.get("/events/export.csv")
def export_events(session_id: int | None = None, db: Session = Depends(get_db)):
    if session_id is None:
        latest = sessions_service.get_latest(db)
        session_id = latest.id if latest else 0
    rows = db.scalars(select(Event).where(Event.session_id == session_id).order_by(Event.ts)).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Time (UTC)", "Driver state", "Notification", "Detail", "Status"])
    for e in rows:
        w.writerow([iso(e.ts), e.driver_state, e.notification, e.detail, e.status])
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="drowrizz-events-{session_id}.csv"'})


# ---------- analytics ----------
@router.get("/analytics")
def get_analytics(scope: str = Query("session", pattern="^(session|today)$"), session_id: int | None = None,
                  tz_offset: int = 0, db: Session = Depends(get_db)):
    return analytics_service.build(db, scope, session_id, tz_offset)


# ---------- settings ----------
@router.get("/settings", response_model=Settings)
def get_settings(db: Session = Depends(get_db)):
    return settings_store.get_settings(db)


@router.put("/settings", response_model=Settings)
def put_settings(body: Settings, db: Session = Depends(get_db)):
    return settings_store.save_settings(db, body)


@router.post("/settings/reset", response_model=Settings)
def reset_settings(db: Session = Depends(get_db)):
    return settings_store.reset_settings(db)


# ---------- emergency (simulated) ----------
def _flush_emergency_events(db: Session):
    active = sessions_service.get_active(db)
    events = emergency.drain_events()
    if active:
        for e in events:
            sessions_service.add_event(db, active.id, e["driver_state"], e["notification"], e["detail"], kind=e["kind"])


@router.get("/emergency")
def emergency_state(db: Session = Depends(get_db)):
    s = settings_store.get_settings(db)
    snap = emergency.snapshot(s)
    _flush_emergency_events(db)
    return snap


@router.post("/emergency/trigger")
def emergency_trigger(body: TriggerIn | None = None, db: Session = Depends(get_db)):
    s = settings_store.get_settings(db)
    emergency.trigger((body or TriggerIn()).reason, s)
    _flush_emergency_events(db)
    return emergency.snapshot(s)


@router.post("/emergency/respond")
def emergency_respond(db: Session = Depends(get_db)):
    s = settings_store.get_settings(db)
    emergency.respond()
    _flush_emergency_events(db)
    return emergency.snapshot(s)


@router.post("/emergency/location")
def emergency_location(body: LocationIn):
    emergency.set_location(body.lat, body.lng, body.heading)
    return {"ok": True}
