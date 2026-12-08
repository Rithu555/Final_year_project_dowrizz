# DrowRizz: drowsiness detection and driver safety

React (Vite) frontend and FastAPI backend, built from the DrowRizz BRD and the five Figma screens
(Dashboard, Events, Analytics, Emergency, Settings).

> **Prototype safety note.** Emergency stages 3 to 6 (lane shift, medical check, call 112, hospital link) are
> **simulated**. Nothing is sent, no call is made, no vehicle is controlled. A camera cannot diagnose a heart attack,
> so the app says "suspected medical emergency".

## Run it

You need Python 3.10+ and Node 18+.

**1. Backend** (port 8000)

```bash
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

API docs: http://localhost:8000/docs

**2. Frontend** (port 5173), in a second terminal

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The dev server proxies `/api` and `/ws` to the backend.

**One process instead:** run `npm run build` in `frontend/`, then start only the backend. FastAPI serves
`frontend/dist` at http://localhost:8000.

The camera needs `localhost` or HTTPS. On first start the database gets one 32-minute **sample session** so every
screen has data. Turn it off with `DROWRIZZ_SEED_DEMO_DATA=false`.

## Try it without a camera

Turn on **Demo** in the top bar (or press **Space**). A scripted driver cycles through alert, distracted, tired
and asleep. It runs through the same engine as the real camera, so your thresholds apply, and you can watch the
warning pop-up, events, analytics and the emergency ladder react.

## How it works

```
Browser camera ── JPEG frames (~6/s) ──► WebSocket /ws/detection ──► MediaPipe Face Mesh
                                                                       │ EAR, MAR, head pose
                                                                       ▼
Dashboard ◄── detection + events ◄── DetectionEngine (thresholds, PERCLOS, safety score)
                                              │                         │
                                              ▼                         ▼
                                    SQLite: events, samples      EmergencyService (simulated ladder)
```

| BRD item | Where |
|---|---|
| EAR, drowsiness and distraction levels, driver status | `backend/app/services/engine.py`, `detector.py` |
| Safety score (65 % drowsiness, 35 % distraction) | `engine.safety_score` |
| PERCLOS and yawn (MAR) signals | `engine.py` |
| Warning and danger delay, EAR threshold sliders | Settings page, applied live to the engine |
| Alerts: full-screen pop-up, beep, toast, vibration patterns | `frontend/src/lib/alerts.js`, `components/Overlays.jsx` |
| Event log, Events page, CSV export | `routers/api.py`, `pages/Events.jsx` |
| Analytics charts | `services/analytics.py`, `pages/Analytics.jsx` |
| Escalation ladder and driver-response check | `services/emergency.py`, `pages/Emergency.jsx` |
| Demo mode, session timer, clock, fullscreen, dark mode, shortcuts (Space, Esc), mobile layout | Top bar and `App.jsx` |
| Privacy: video stays on the device, nothing recorded | Frames are analysed in memory and dropped; no video is stored |

### Emergency ladder

Warning → hazard lights → lane shift → medical check → call 112 → hospital link. Each step lasts the
**driver response timeout** (Settings, default 8 s). It starts when the driver is DROWSY, and stops when:

- the driver presses **I'm awake**, or
- the driver has been back in a SAFE state for 3 seconds.

## API at a glance

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Server status and whether face analysis is available |
| `POST /api/sessions/start` · `POST /api/sessions/{id}/end` · `GET /api/sessions/current` | Monitoring sessions |
| `GET /api/events` (filters, search, paging) · `POST /api/events` · `GET /api/events/export.csv` | Events |
| `GET /api/analytics?scope=session\|today` | Analytics screen data |
| `GET/PUT /api/settings` · `POST /api/settings/reset` | Settings |
| `GET /api/emergency` · `POST /api/emergency/trigger\|respond\|location` | Simulated escalation |
| `WS /ws/detection?session_id=&mode=live\|demo` | Frames in, detections and events out (protocol in `routers/detection.py`) |

## Configuration (environment variables)

| Variable | Default |
|---|---|
| `DROWRIZZ_DATABASE_URL` | `sqlite:///backend/drowrizz.db` (any SQLAlchemy URL, e.g. PostgreSQL) |
| `DROWRIZZ_CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` |
| `DROWRIZZ_SEED_DEMO_DATA` | `true` |
| `DROWRIZZ_STATIC_DIR` | `frontend/dist` |
| `VITE_API_URL` (frontend) | empty: same origin |

## Tests

```bash
cd backend && pytest
```

Covers the detection engine, the demo script, the emergency ladder, every REST endpoint and the demo WebSocket.

## Known limits and next steps

- **Detection is approximate.** Head pose comes from face landmarks, not a calibrated model. Test with your own face
  and tune EAR (0.25 is a common starting point); real calibration per driver is not built yet.
- Not built yet: face-landmark overlay on the camera preview, phone and gaze detection (YOLO), infrared night
  mode, wearable heart-rate input, GPS lookup of the nearest police station and hospital, SMS through Twilio,
  black-box recording, voice copilot, fatigue forecasting.
- No login. This is a single-driver prototype; add auth before any shared deployment.
- Dashboard **Clear** only hides the log on that card. The Events page keeps the full session history.
- If MediaPipe fails to install, the server still starts and Demo mode works. The dashboard shows a notice.
