"""Emergency escalation ladder. Every stage is SIMULATED: nothing is sent, no vehicle is controlled.

Ladder: warning -> hazard lights -> lane shift -> medical check -> call 112 -> hospital link.
Each stage lasts `response_timeout` seconds. The driver can stop it at any time with "I'm awake",
and it also stops once the driver has been back in a SAFE state for AUTO_RESOLVE_SECONDS.
"""
from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field

from ..schemas import Settings
from ..timeutil import iso, utcnow

STAGES = [
    # key, label, simulated, (notification, driver_state, event text)
    ("warning", "Warning", False, ("warning", "emergency", "Escalation started: driver warned in the cabin.")),
    ("hazard_lights", "Hazard lights", False, ("danger", "emergency", "No response. Hazard lights switched on (simulated).")),
    ("lane_shift", "Lane shift", True, ("danger", "emergency", "Assisted lane shift started (simulated).")),
    ("medical_check", "Medical check", True, ("medical", "emergency", "Suspected medical emergency. Driver unresponsive (simulated).")),
    ("call_112", "Call 112", True, ("medical", "emergency", "Simulated 112 payload prepared. No call was made.")),
    ("hospital_link", "Hospital link", True, ("medical", "emergency", "Simulated hospital link prepared. Nothing was sent.")),
]
AUTO_RESOLVE_SECONDS = 3.0


@dataclass
class _State:
    active: bool = False
    completed: bool = False
    index: int = 0
    stage_started: float = 0.0
    triggered_at: object = None
    reason: str = ""
    safe_since: float | None = None
    location: dict | None = None
    calls_prepared: int = 0
    outbox: list = field(default_factory=list)


class EmergencyService:
    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._lock = threading.Lock()
        self._s = _State()

    # ---- internals -------------------------------------------------
    def _emit(self, idx: int):
        key, _label, _sim, (notif, dstate, text) = STAGES[idx]
        self._s.outbox.append(
            {"notification": notif, "driver_state": dstate, "detail": text,
             "kind": "emergency_call" if key == "call_112" else "emergency"}
        )
        if key == "call_112":
            self._s.calls_prepared += 1

    def _tick(self, timeout: int):
        s = self._s
        if not s.active:
            return
        now = self._clock()
        while s.active and now - s.stage_started >= timeout:
            if s.index >= len(STAGES) - 1:
                s.active, s.completed = False, True
                return
            s.index += 1
            s.stage_started += timeout
            self._emit(s.index)

    def _start(self, reason: str):
        s = self._s
        s.active, s.completed, s.index = True, False, 0
        s.stage_started = self._clock()
        s.triggered_at = utcnow()
        s.reason, s.safe_since = reason, None
        self._emit(0)

    # ---- public API ------------------------------------------------
    def observe(self, driver_state: str, settings: Settings):
        """Called for every detection. Starts the ladder on DROWSY, stops it once the driver recovers."""
        with self._lock:
            s = self._s
            self._tick(settings.response_timeout)
            if driver_state == "drowsy" and not s.active:
                self._start("Driver drowsy beyond the danger delay.")
            elif s.active:
                if driver_state == "safe":
                    s.safe_since = s.safe_since if s.safe_since is not None else self._clock()
                    if self._clock() - s.safe_since >= AUTO_RESOLVE_SECONDS:
                        self._resolve("Driver is alert again. Escalation stopped.")
                else:
                    s.safe_since = None

    def trigger(self, reason: str, settings: Settings):
        with self._lock:
            if not self._s.active:
                self._start(reason)

    def respond(self):
        with self._lock:
            if self._s.active:
                self._resolve("Driver confirmed alert. Escalation stopped.")

    def reset(self):
        with self._lock:
            self._s = _State(location=self._s.location)

    def _resolve(self, text: str):
        s = self._s
        s.active, s.completed, s.index, s.safe_since = False, False, 0, None
        s.outbox.append({"notification": "success", "driver_state": "safe", "detail": text, "kind": "emergency"})

    def set_location(self, lat: float, lng: float, heading: float | None):
        with self._lock:
            self._s.location = {"lat": lat, "lng": lng, "heading": heading}

    def drain_events(self) -> list[dict]:
        with self._lock:
            out, self._s.outbox = self._s.outbox, []
            return out

    def snapshot(self, settings: Settings) -> dict:
        with self._lock:
            self._tick(settings.response_timeout)
            s = self._s
            stages = []
            for i, (key, label, sim, _) in enumerate(STAGES):
                if s.completed or (s.active and i < s.index):
                    status = "done"
                elif s.active and i == s.index:
                    status = "active"
                else:
                    status = "pending"
                stages.append({"key": key, "label": label, "number": i + 1, "simulated": sim, "status": status})
            countdown = None
            if s.active:
                countdown = max(0, int(settings.response_timeout - (self._clock() - s.stage_started) + 0.999))
            loc = s.location
            return {
                "active": s.active,
                "completed": s.completed,
                "current_stage": STAGES[s.index][0] if s.active else None,
                "needs_response": s.active,
                "countdown": countdown,
                "timeout": settings.response_timeout,
                "stages": stages,
                "emergency_number": settings.emergency_number,
                "simulated": True,
                "reason": s.reason,
                "triggered_at": iso(s.triggered_at) if s.triggered_at else None,
                "calls_prepared": s.calls_prepared,
                "payload": {
                    "location": loc,
                    "vehicle": {"id": "Demo vehicle", "registration": "Not configured"},
                    "time": iso(utcnow()),
                    "driver_status": "Awaiting driver response" if s.active else "No active emergency",
                },
            }


emergency = EmergencyService()
