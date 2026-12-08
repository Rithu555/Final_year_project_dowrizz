"""WebSocket: the browser sends camera frames (or asks for Demo mode) and gets detections back.

Browser -> server
  {"type": "frame", "image": "data:image/jpeg;base64,..."}   live camera frame
  {"type": "mode", "mode": "live" | "demo"}                  switch source
  {"type": "settings"}                                        reload settings after Save
Server -> browser
  {"type": "hello", "mode", "ai_available", "ai_reason"}
  {"type": "detection", ...Detection..., "emergency": {...}}
  {"type": "event", "event": {...}}                           new event recorded
  {"type": "error", "code", "message"}
"""
from __future__ import annotations

import asyncio
import base64
import binascii
import time

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from ..config import MAX_FRAME_BYTES
from ..database import SessionLocal
from ..services import sessions as sessions_service
from ..services import settings_store
from ..services.detector import get_analyzer
from ..services.emergency import emergency
from ..services.engine import DetectionEngine
from ..services.recorder import EventRecorder
from ..services.simulator import DemoSimulator

router = APIRouter()
DEMO_INTERVAL = 0.2  # seconds


@router.websocket("/ws/detection")
async def detection_ws(ws: WebSocket, session_id: int | None = None, mode: str = "live"):
    await ws.accept()
    db = SessionLocal()
    analyzer = get_analyzer()
    settings = settings_store.get_settings(db)
    engine = DetectionEngine(settings)
    recorder = EventRecorder(db, session_id)
    sim = DemoSimulator()
    demo_task: asyncio.Task | None = None
    ai_warned = False

    async def emit(det):
        events = recorder.record(det)
        emergency.observe(det.state, settings)
        snapshot = emergency.snapshot(settings)
        for e in emergency.drain_events():
            if session_id is not None:
                ev = sessions_service.add_event(db, session_id, e["driver_state"], e["notification"], e["detail"], kind=e["kind"])
                events.append(sessions_service.event_dict(ev))
        await ws.send_json({"type": "detection", **det.to_dict(), "emergency": snapshot})
        for ev in events:
            await ws.send_json({"type": "event", "event": ev})

    async def demo_loop():
        started = time.monotonic()
        while True:
            now = time.monotonic()
            await emit(engine.process(sim.metrics_at(now - started), now))
            await asyncio.sleep(DEMO_INTERVAL)

    def start_demo():
        nonlocal demo_task
        engine.reset()
        demo_task = asyncio.create_task(demo_loop())

    async def stop_demo():
        nonlocal demo_task
        if demo_task:
            demo_task.cancel()
            try:
                await demo_task
            except (asyncio.CancelledError, Exception):
                pass
            demo_task = None

    try:
        await ws.send_json({"type": "hello", "mode": mode, "ai_available": analyzer.available, "ai_reason": analyzer.reason})
        if mode == "demo":
            start_demo()
        while True:
            msg = await ws.receive_json()
            kind = msg.get("type")
            if kind == "frame":
                if demo_task:
                    continue
                if not analyzer.available:
                    if not ai_warned:
                        ai_warned = True
                        await ws.send_json({"type": "error", "code": "ai_unavailable", "message": analyzer.reason})
                    continue
                try:
                    data = msg.get("image", "")
                    raw = base64.b64decode(data.split(",", 1)[-1], validate=False)
                except (binascii.Error, ValueError):
                    continue
                if len(raw) > MAX_FRAME_BYTES:
                    await ws.send_json({"type": "error", "code": "frame_too_large", "message": "Frame is too large."})
                    continue
                metrics = await run_in_threadpool(analyzer.analyze, raw)
                await emit(engine.process(metrics, time.monotonic()))
            elif kind == "mode":
                await stop_demo()
                engine.reset()
                if msg.get("mode") == "demo":
                    start_demo()
            elif kind == "settings":
                settings = settings_store.get_settings(db)
                engine.update_settings(settings)
            elif kind == "ping":
                await ws.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    finally:
        await stop_demo()
        db.close()
