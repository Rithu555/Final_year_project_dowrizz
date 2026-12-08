import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { api } from '../lib/api.js';
import { Card, Pill } from '../components/ui.jsx';
import { hm } from '../lib/format.js';

const mmss = (s) => `00:${String(Math.max(0, s ?? 0)).padStart(2, '0')}`;

function stageTag(st) {
  if (st.status === 'done') return 'Done';
  if (st.status === 'active') return 'Active';
  return st.simulated ? 'Simulated' : 'Standby';
}

export default function Emergency() {
  const { emergency, refreshEmergency, respondToEmergency, setEmergency, refreshEvents, settings, toast } = useApp();
  const [located, setLocated] = useState(false);

  useEffect(() => {
    refreshEmergency();
    const id = setInterval(refreshEmergency, 1000);
    return () => clearInterval(id);
  }, [refreshEmergency]);

  const e = emergency;
  const active = !!e?.active;
  const current = e?.stages.find((s) => s.status === 'active');

  const run = async () => {
    try { setEmergency(await api.triggerEmergency()); refreshEvents(); } catch (err) { toast('danger', err.message); }
  };
  const share = () => {
    if (!navigator.geolocation) return toast('warning', 'This browser cannot share a location.');
    navigator.geolocation.getCurrentPosition(
      async (p) => { await api.sendLocation(p.coords.latitude, p.coords.longitude, p.coords.heading); setLocated(true); refreshEmergency(); },
      () => toast('warning', 'Location permission was blocked.'),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };
  const loc = e?.payload.location;

  return (
    <>
      <div className="section-head">
        <h2>Emergency response</h2>
        <span className="row-gap"><span className="muted">Safety escalation preview</span>
          {active ? <Pill kind="warning">Response required</Pill> : <Pill kind="success">No active emergency</Pill>}</span>
      </div>

      <div className="grid-emergency">
        <Card title="Escalation ladder">
          <p className="muted">{active && current ? `Current stage: ${current.label.toLowerCase()}` : e?.completed ? 'Ladder finished: every step was simulated' : 'Current stage: none'}</p>
          <ol className="ladder">
            {e?.stages.map((s) => (
              <li key={s.key} className={`stage stage-${s.status}`}>
                <span className="num">{s.number}</span><strong>{s.label}</strong><em>{stageTag(s)}</em>
              </li>
            ))}
          </ol>
          <div className="ladder-foot">
            <p className="tiny muted"><strong>Prototype simulation only</strong><br />No vehicle actions or emergency calls are made.</p>
            <button className="btn btn-sm" onClick={run} disabled={active}>Run simulation</button>
          </div>
        </Card>

        <div className="stack-col">
          <Card title="Driver response check">
            <div className="respond">
              {active ? (
                <>
                  <p>Respond within {e.timeout} seconds</p>
                  <div className="countdown" aria-live="off">{mmss(e.countdown)}</div>
                  <p className="muted">Confirm that you are alert and able to drive.</p>
                </>
              ) : (
                <>
                  <p>No response needed right now</p>
                  <div className="countdown idle">{mmss(e?.timeout)}</div>
                  <p className="muted">If you become drowsy, you get {e?.timeout ?? 8} seconds per step to respond.</p>
                </>
              )}
              <button className="btn btn-primary btn-wide" disabled={!active} onClick={respondToEmergency}>I’m awake</button>
            </div>
          </Card>

          <Card title={`Payload sent to ${e?.emergency_number ?? settings?.emergency_number ?? '112'}`} aside={<Pill kind="info">Simulated</Pill>}>
            <ul className="payload">
              <li><strong>Location (GPS)</strong><span>{loc ? `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}` : 'Current coordinates and travel direction'}</span>
                <button className="link" onClick={share}>{located || loc ? 'Update my location' : 'Use my location'}</button></li>
              <li><strong>Vehicle details</strong><span>Vehicle identifier and registration</span></li>
              <li><strong>Time and driver status</strong><span>{e ? `${hm(e.payload.time)} · ${e.payload.driver_status}` : '–'}</span></li>
            </ul>
            <p className="tiny muted">Simulated in this prototype: nothing has been sent.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
