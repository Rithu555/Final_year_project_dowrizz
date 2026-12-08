import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { Bar, Card, StatePill, ScoreRing, levelTone } from '../components/ui.jsx';
import { CameraIcon } from '../components/Icons.jsx';
import { sessionSeconds } from '../components/Layout.jsx';
import { NOTIFICATION_TYPES, ensureAudio, notify } from '../lib/alerts.js';
import { dateLabel, hm, hms } from '../lib/format.js';

const STATUS = { safe: 'SAFE', warning: 'WARNING', drowsy: 'DROWSY', distracted: 'DISTRACTED' };

export default function Dashboard() {
  const { mode, live, stream, session, analytics, events, logClearedAt, settings, aiError, cameraError,
    startMonitoring, stopMonitoring, takeSnapshot, clearLog } = useApp();
  const videoEl = useRef(null);
  const now = new Date();

  useEffect(() => {
    if (videoEl.current) videoEl.current.srcObject = stream || null;
  }, [stream, mode]);

  const monitoring = mode !== 'idle';
  const state = monitoring ? live?.state || 'safe' : 'safe';
  const lastSession = !monitoring;
  const score = monitoring ? live?.safety_score : analytics?.safety_score;
  const pct = (st) => analytics?.time_by_state?.find((t) => t.state === st)?.percent;
  const drowsiness = monitoring ? live?.drowsiness : analytics?.time_by_state && (pct('warning') || 0) + (pct('drowsy') || 0);
  const distraction = monitoring ? live?.distraction : pct('distracted');
  const ear = monitoring ? live?.ear : analytics?.average_ear;
  const mar = monitoring ? live?.mar : null;
  const earThreshold = settings?.ear_threshold ?? 0.25;
  const marThreshold = settings?.mar_threshold ?? 0.45;
  const eyesClosed = monitoring && !!live?.eyes_closed;
  const yawning = monitoring && !!live?.yawning;
  const mouthOpen = monitoring && (yawning || (typeof mar === 'number' && mar >= marThreshold));
  const visibleEvents = events.filter((e) => new Date(e.ts).getTime() > logClearedAt).slice(0, 10);
  const canStart = settings?.camera_enabled && !monitoring;

  return (
    <>
      <div className="section-head">
        <h2>Live monitoring</h2>
        <span className="muted">Current session · {dateLabel(session?.started_at || new Date().toISOString())}
          <span className={`pill ${state === 'safe' ? 'pill-success' : state === 'drowsy' ? 'pill-danger' : 'pill-warning'}`}>{STATUS[state]}</span></span>
      </div>

      {cameraError && <div className="banner banner-error" role="alert">{cameraError}</div>}
      {aiError && <div className="banner banner-warn" role="alert">{aiError}</div>}
      {monitoring && live && live.state !== 'safe' && (
        <div className={`banner ${live.state === 'drowsy' ? 'banner-error' : 'banner-warn'}`} role="alert">
          <strong>{STATUS[live.state]}:</strong> {live.reason}
        </div>
      )}
      {settings && !settings.camera_enabled && <div className="banner banner-warn">The camera is turned off in <Link to="/settings">Settings</Link>.</div>}

      <div className="grid-top">
        <Card title="Live camera" aside={mode === 'camera' ? 'Camera 01 · Connected' : mode === 'demo' ? 'Demo mode · simulated driver' : 'Camera off'} className="camera-card">
          <div className="preview">
            <span className={`pill ${state === 'safe' ? 'pill-success' : state === 'drowsy' ? 'pill-danger' : 'pill-warning'} preview-state`}>{STATUS[state]}</span>
            {monitoring && live && (
              <div className="preview-hud" aria-live="polite">
                {live.face_detected ? (
                  <span className="preview-chip">
                    EAR {typeof ear === 'number' ? ear.toFixed(2) : '–'} · MAR {typeof mar === 'number' ? mar.toFixed(2) : '–'}
                  </span>
                ) : (
                  <span className="preview-chip preview-chip-warn">No face detected</span>
                )}
                {eyesClosed && (
                  <span className="preview-chip preview-chip-danger">
                    Eyes closed ({live.closed_for?.toFixed(1)}s)
                  </span>
                )}
                {mouthOpen && (
                  <span className="preview-chip preview-chip-warn">
                    {yawning ? `Mouth open / sleepy (${live.mouth_open_for?.toFixed(1)}s)` : 'Mouth opening'}
                  </span>
                )}
              </div>
            )}
            {mode === 'camera' ? (
              <video ref={videoEl} autoPlay muted playsInline className="video" />
            ) : (
              <div className="placeholder">
                <CameraIcon width={34} height={34} />
                <p>{mode === 'demo' ? 'Demo mode: no camera in use' : 'Live camera preview'}</p>
                <small>{mode === 'demo' ? 'The driver is simulated' : 'Preview placeholder · no video is recorded'}</small>
              </div>
            )}
          </div>
          <div className="btn-row">
            <button className="btn btn-primary" disabled={!canStart} onClick={() => startMonitoring('camera')}>Start</button>
            <button className="btn" disabled={!monitoring} onClick={stopMonitoring}>Stop</button>
            <button className="btn" disabled={mode !== 'camera'} onClick={takeSnapshot}>Snapshot</button>
          </div>
        </Card>

        <Card title="Safety score">
          <ScoreRing score={typeof score === 'number' ? Math.round(score) : undefined} />
          <dl className="meters">
            <div><dt>Drowsiness</dt><dd>{typeof drowsiness === 'number' ? `${Math.round(drowsiness)}%` : '–'}</dd><Bar value={drowsiness || 0} tone={levelTone(drowsiness || 0)} /></div>
            <div><dt>Distraction</dt><dd>{typeof distraction === 'number' ? `${Math.round(distraction)}%` : '–'}</dd><Bar value={distraction || 0} tone={levelTone(distraction || 0)} /></div>
            <div>
              <dt>EAR (Eye ratio){eyesClosed && <span className="meter-tag meter-tag-danger">Closed</span>}</dt>
              <dd>{typeof ear === 'number' ? `${ear.toFixed(2)} / ${earThreshold.toFixed(2)}` : '–'}</dd>
              <Bar value={ear || 0} max={0.5} tone={eyesClosed ? 'red' : 'green'} />
            </div>
            <div>
              <dt>MAR (Mouth ratio){mouthOpen && <span className="meter-tag meter-tag-warn">Sleepy / Yawn</span>}</dt>
              <dd>{typeof mar === 'number' ? `${mar.toFixed(2)} / ${marThreshold.toFixed(2)}` : '–'}</dd>
              <Bar value={mar || 0} max={0.9} tone={mouthOpen ? 'amber' : 'green'} />
            </div>
          </dl>
          {lastSession && <p className="muted tiny">Showing the last session. Start monitoring for live values.</p>}
        </Card>

        <Card title="Event log">
          <ul className="log">
            {visibleEvents.length === 0 && <li className="empty">No events yet.</li>}
            {visibleEvents.map((e) => (
              <li key={e.id}><time>{hm(e.ts)}</time><StatePill state={e.driver_state} /></li>
            ))}
          </ul>
          <button className="btn btn-sm" onClick={clearLog} disabled={visibleEvents.length === 0}>Clear</button>
        </Card>
      </div>

      <div className="grid-stats">
        <div className="stat card"><small>Session time</small><strong>{hms(sessionSeconds(session, now))}</strong><span>{session ? `Monitoring since ${hm(session.started_at)}` : 'Not started'}</span></div>
        <div className="stat card"><small>Alerts today</small><strong>{analytics?.driver_alerts?.total ?? 0}</strong><span>Current driving session</span></div>
        <div className="stat card"><small>Average EAR</small><strong>{analytics?.average_ear?.toFixed(2) ?? '–'}</strong><span>Eye aspect ratio</span></div>
      </div>

      <Card title="Notification types" aside="Each type has its own colour and vibration pattern">
        <div className="types">
          {NOTIFICATION_TYPES.map((n) => (
            <button key={n.key} className={`type type-${n.key}`} onClick={() => { ensureAudio(); notify(n.key); }} title="Click to preview the sound and vibration">
              <strong>{n.name}</strong><span>{n.pattern}</span>
            </button>
          ))}
        </div>
      </Card>
    </>
  );
}
