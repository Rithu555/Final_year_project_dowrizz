from app.schemas import Settings
from app.services.detector import FaceMetrics
from app.services.emergency import EmergencyService
from app.services.engine import DetectionEngine, safety_score
from app.services.simulator import DemoSimulator


def run(engine, ear, seconds, start=0.0, step=0.1, mar=0.3, **kw):
    t, det = start, None
    while t < start + seconds:
        det = engine.process(FaceMetrics(True, ear=ear, mar=mar, **kw), t)
        t += step
    return det, t


def test_safety_score_weights():
    assert safety_score(0, 0) == 100
    assert safety_score(100, 0) == 35
    assert safety_score(0, 100) == 65


def test_closed_eyes_warn_then_danger():
    e = DetectionEngine(Settings())  # warning 2s, danger 4s, EAR 0.25
    det, t = run(e, 0.28, 3)
    assert det.state == "safe"
    det, t = run(e, 0.15, 1.0, start=t)
    assert det.state == "safe"  # a blink-length closure is ignored
    det, t = run(e, 0.15, 1.5, start=t)
    assert det.state == "warning"
    det, t = run(e, 0.15, 2.5, start=t)
    assert det.state == "drowsy" and det.drowsiness == 100
    det, t = run(e, 0.30, 0.5, start=t)
    assert det.state == "safe"


def test_distraction_and_missing_face():
    e = DetectionEngine(Settings())
    det, t = run(e, 0.3, 3, yaw=40)
    assert det.state == "distracted" and det.distraction > 0
    e.reset()
    det = None
    for i in range(30):
        det = e.process(FaceMetrics(False), i * 0.1)
    assert det.state == "distracted" and "not visible" in det.reason


def test_thresholds_come_from_settings():
    e = DetectionEngine(Settings(ear_threshold=0.30, warning_delay=1, danger_delay=2))
    det, _ = run(e, 0.28, 2.5)
    assert det.state == "drowsy"


def test_demo_script_hits_every_state():
    e, sim, seen = DetectionEngine(Settings()), DemoSimulator(seed=1), set()
    t = 0.0
    while t < 60:
        seen.add(e.process(sim.metrics_at(t), t).state)
        t += 0.2
    assert {"safe", "warning", "drowsy", "distracted"} <= seen


def test_emergency_ladder_and_response():
    now = [0.0]
    svc, s = EmergencyService(clock=lambda: now[0]), Settings(response_timeout=8)
    svc.observe("drowsy", s)
    snap = svc.snapshot(s)
    assert snap["active"] and snap["current_stage"] == "warning" and snap["countdown"] == 8
    now[0] = 9
    snap = svc.snapshot(s)
    assert snap["current_stage"] == "hazard_lights"
    assert [x["status"] for x in snap["stages"][:3]] == ["done", "active", "pending"]
    svc.respond()
    assert not svc.snapshot(s)["active"]
    # runs to the end if nobody answers; the 112 step is only prepared, never sent
    svc.trigger("test", s)
    now[0] = 9 + 8 * 7
    snap = svc.snapshot(s)
    assert snap["completed"] and snap["simulated"] and snap["calls_prepared"] == 1


def test_emergency_auto_resolves_when_driver_recovers():
    now = [0.0]
    svc, s = EmergencyService(clock=lambda: now[0]), Settings()
    svc.observe("drowsy", s)
    now[0] = 1
    svc.observe("safe", s)
    now[0] = 5
    svc.observe("safe", s)
    assert not svc.snapshot(s)["active"]


def test_open_mouth_yawn_triggers_warning():
    e = DetectionEngine(Settings())  # mar_threshold=0.45, YAWN_SECONDS=0.8
    det, t = run(e, 0.28, 1.0, mar=0.2)
    assert det.state == "safe" and not det.yawning
    det, t = run(e, 0.28, 0.4, start=t, mar=0.55)
    assert det.state == "safe"  # brief mouth opening doesn't false-trigger
    det, t = run(e, 0.28, 0.6, start=t, mar=0.55)
    assert det.state == "warning" and det.yawning and "sleepy" in det.reason.lower()
    det, t = run(e, 0.28, 0.3, start=t, mar=0.2)
    assert det.state == "safe" and not det.yawning
