import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { Card, Toggle } from '../components/ui.jsx';
import { NOTIFICATION_TYPES } from '../lib/alerts.js';

function NumberField({ id, label, unit, value, onChange, step = 1, error }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={`input-unit ${error ? 'bad' : ''}`}>
        <input id={id} type="number" inputMode="decimal" step={step} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} />
        {unit && <span>{unit}</span>}
      </div>
      {error && <small className="err">{error}</small>}
    </div>
  );
}

function validate(d) {
  const e = {};
  const ear = Number(d.ear_threshold), mar = Number(d.mar_threshold ?? 0.45), w = Number(d.warning_delay), dg = Number(d.danger_delay), t = Number(d.response_timeout);
  if (!(ear >= 0.1 && ear <= 0.4)) e.ear_threshold = 'Enter a value from 0.10 to 0.40.';
  if (!(mar >= 0.2 && mar <= 0.9)) e.mar_threshold = 'Enter a value from 0.20 to 0.90.';
  if (!(w >= 0.5 && w <= 30)) e.warning_delay = 'Enter 0.5 to 30 seconds.';
  if (!(dg >= 1 && dg <= 60)) e.danger_delay = 'Enter 1 to 60 seconds.';
  else if (!e.warning_delay && dg <= w) e.danger_delay = 'Must be longer than the warning delay.';
  if (!(Number.isInteger(t) && t >= 3 && t <= 60)) e.response_timeout = 'Enter a whole number from 3 to 60.';
  if (!/^[0-9+ ]{2,15}$/.test(String(d.emergency_number))) e.emergency_number = 'Use digits only, for example 112.';
  return e;
}

export default function Settings() {
  const { settings, saveSettings, resetSettings, toast } = useApp();
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [cameras, setCameras] = useState([]);

  useEffect(() => { if (settings) setDraft(settings); }, [settings]);
  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices?.().then((d) => setCameras(d.filter((x) => x.kind === 'videoinput'))).catch(() => {});
  }, []);

  if (!draft) return <p className="empty">Loading settings…</p>;
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const errors = validate(draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);

  const save = async () => {
    if (Object.keys(errors).length) return;
    setSaving(true);
    try {
      const saved = await saveSettings({
        ...draft,
        ear_threshold: Number(draft.ear_threshold), mar_threshold: Number(draft.mar_threshold ?? 0.45),
        warning_delay: Number(draft.warning_delay),
        danger_delay: Number(draft.danger_delay), response_timeout: Number(draft.response_timeout),
        record_video: false,
      });
      setDraft(saved);
      toast('success', 'Settings saved.');
    } catch (e) { toast('danger', e.message); } finally { setSaving(false); }
  };
  const reset = async () => {
    try { setDraft(await resetSettings()); toast('success', 'Defaults restored.'); } catch (e) { toast('danger', e.message); }
  };

  return (
    <>
      <div className="section-head"><h2>Monitoring preferences</h2><span className="muted">Configure detection, alerts and privacy</span></div>
      <div className="grid-settings">
        <Card title="Detection thresholds">
          <p className="muted">Tune when DrowRizz flags a change in driver state.</p>
          <NumberField id="ear" label="EAR warning threshold" unit="EAR" step="0.01" value={draft.ear_threshold} onChange={(v) => set('ear_threshold', v)} error={errors.ear_threshold} />
          <NumberField id="mar" label="MAR mouth-open / yawn threshold" unit="MAR" step="0.01" value={draft.mar_threshold ?? 0.45} onChange={(v) => set('mar_threshold', v)} error={errors.mar_threshold} />
          <NumberField id="wd" label="Warning delay" unit="sec" step="0.5" value={draft.warning_delay} onChange={(v) => set('warning_delay', v)} error={errors.warning_delay} />
          <NumberField id="dd" label="Danger delay" unit="sec" step="0.5" value={draft.danger_delay} onChange={(v) => set('danger_delay', v)} error={errors.danger_delay} />
          <p className="note"><strong>Lower EAR indicates closed eyes; higher MAR indicates an open mouth or yawn.</strong><br />Thresholds support monitoring; they are not a medical diagnosis.</p>
        </Card>

        <Card title="Camera and privacy">
          <p className="muted">Manage the monitoring source and local preview.</p>
          <div className="field row">
            <label htmlFor="cam">Camera source</label>
            <select id="cam" value={draft.camera_source} onChange={(e) => set('camera_source', e.target.value)}>
              <option value="default">Default camera</option>
              {cameras.filter((c) => c.deviceId).map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${String(i + 1).padStart(2, '0')}`}</option>)}
            </select>
          </div>
          <div className="field row"><div><strong>Camera enabled</strong><small>Use camera for driver monitoring</small></div><Toggle label="Camera enabled" checked={draft.camera_enabled} onChange={(v) => set('camera_enabled', v)} /></div>
          <div className="field row"><div><strong>Record video</strong><small>Not available: video is never saved</small></div><Toggle label="Record video" checked={false} onChange={() => {}} disabled /></div>
          <p className="note">Video stays on this device. No recordings are saved. Frames are analysed by the server and discarded straight away.</p>
        </Card>

        <Card title="Notification preferences">
          <p className="muted">Notification types and their vibration patterns.</p>
          <ul className="prefs">
            {NOTIFICATION_TYPES.map((n) => (
              <li key={n.key}>
                <span className={`pref-name tx-${n.key}`}><i className={`dot bg-${n.key}`} />{n.name}</span>
                <small>{n.pattern}</small>
                <Toggle label={`${n.name} notifications`} checked={draft.notifications[n.key]} onChange={(v) => set('notifications', { ...draft.notifications, [n.key]: v })} />
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Demo and safety">
          <p className="muted">Emergency actions remain simulated in this prototype.</p>
          <div className="field row"><label>Demo mode</label><span className="row-gap"><small>{draft.demo_mode ? 'On' : 'Off'}</small><Toggle label="Demo mode" checked={draft.demo_mode} onChange={(v) => set('demo_mode', v)} /></span></div>
          <NumberField id="rt" label="Driver response timeout" unit="sec" value={draft.response_timeout} onChange={(v) => set('response_timeout', v)} error={errors.response_timeout} />
          <div className="field">
            <label htmlFor="num">Emergency number</label>
            <div className={`input-unit ${errors.emergency_number ? 'bad' : ''}`}><input id="num" value={draft.emergency_number} onChange={(e) => set('emergency_number', e.target.value)} aria-invalid={!!errors.emergency_number} /></div>
            {errors.emergency_number && <small className="err">{errors.emergency_number}</small>}
          </div>
          <p className="note"><strong>No real emergency calls</strong><br />Vehicle actions, medical checks and 112 payloads are simulated.</p>
        </Card>
      </div>
      <footer className="settings-foot">
        <span className="muted tiny">Changes apply to this prototype only.</span>
        <span className="row-gap">
          <button className="btn" onClick={reset}>Reset defaults</button>
          <button className="btn btn-primary" onClick={save} disabled={saving || !dirty || Object.keys(errors).length > 0}>{saving ? 'Saving…' : 'Save changes'}</button>
        </span>
      </footer>
    </>
  );
}
