def test_health_and_seed(client):
    health = client.get("/api/health").json()
    assert health["status"] == "ok" and health["ai_available"] is True
    ev = client.get("/api/events").json()
    assert ev["summary"]["events_recorded"] == 8 and ev["summary"]["driver_alerts"] == 4
    assert ev["items"][0]["detail"].startswith("Eyes closed")  # newest first


def test_events_filter_search_paging_csv(client):
    r = client.get("/api/events", params={"driver_state": "warning", "page_size": 1}).json()
    assert r["total"] == 2 and len(r["items"]) == 1
    assert client.get("/api/events", params={"q": "distracted"}).json()["total"] == 1
    csv = client.get("/api/events/export.csv")
    assert csv.headers["content-type"].startswith("text/csv") and csv.text.count("\n") == 9


def test_analytics_matches_design(client):
    a = client.get("/api/analytics").json()
    assert a["driver_alerts"] == {"total": 4, "warning": 3, "danger": 1}
    pct = {x["state"]: x["percent"] for x in a["time_by_state"]}
    assert pct == {"safe": 88, "warning": 6, "distracted": 4, "drowsy": 2}
    assert 0.26 <= a["average_ear"] <= 0.28 and 78 <= a["safety_score"] <= 90
    assert len(a["ear_series"]) == 40
    assert client.get("/api/analytics", params={"scope": "today"}).json()["empty"] is False


def test_settings_validation_and_reset(client):
    s = client.get("/api/settings").json()
    assert s["ear_threshold"] == 0.25 and s["mar_threshold"] == 0.45 and s["emergency_number"] == "112"
    s["ear_threshold"] = 0.3
    s["mar_threshold"] = 0.5
    saved = client.put("/api/settings", json=s).json()
    assert saved["ear_threshold"] == 0.3 and saved["mar_threshold"] == 0.5
    bad = {**s, "warning_delay": 5, "danger_delay": 3}
    assert client.put("/api/settings", json=bad).status_code == 422
    reset = client.post("/api/settings/reset").json()
    assert reset["ear_threshold"] == 0.25 and reset["mar_threshold"] == 0.45


def test_session_flow_and_emergency(client):
    sess = client.post("/api/sessions/start", json={"source": "demo"}).json()
    assert client.post("/api/sessions/start", json={"source": "demo"}).json()["id"] == sess["id"]
    snap = client.post("/api/emergency/trigger").json()
    assert snap["active"] and snap["simulated"]
    assert client.post("/api/emergency/respond").json()["active"] is False
    page = client.get("/api/events", params={"session_id": sess["id"]}).json()
    assert page["summary"]["emergency_calls"] == 0
    assert any(e["kind"] == "emergency" for e in page["items"])
    assert client.post("/api/events", json={"detail": "Snapshot saved on this device."}).status_code == 201
    assert client.post(f"/api/sessions/{sess['id']}/end").json()["ended_at"]


def test_demo_websocket(client):
    sess = client.post("/api/sessions/start", json={"source": "demo"}).json()
    with client.websocket_connect(f"/ws/detection?mode=demo&session_id={sess['id']}") as ws:
        assert ws.receive_json()["type"] == "hello"
        det = next(m for m in (ws.receive_json() for _ in range(5)) if m["type"] == "detection")
        assert {"state", "ear", "drowsiness", "distraction", "safety_score", "emergency"} <= det.keys()
    client.post(f"/api/sessions/{sess['id']}/end")
