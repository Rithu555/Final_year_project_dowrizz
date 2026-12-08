import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { api } from '../lib/api.js';
import { Card } from '../components/ui.jsx';
import { EarChart, StackedBar } from '../components/Charts.jsx';
import { dateLabel, hm, hms } from '../lib/format.js';

const STATE_LABEL = { safe: 'Safe', warning: 'Warning', distracted: 'Distracted', drowsy: 'Drowsy' };

export default function Analytics() {
  const { session, settings, events } = useApp();
  const [scope, setScope] = useState('session');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api.analytics(scope, scope === 'session' ? session?.id : undefined)
      .then((d) => { if (!cancelled) { setData(d); setError(''); } })
      .catch((e) => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [scope, session?.id, events.length]);

  const a = data && !data.empty ? data : null;
  const threshold = settings?.ear_threshold ?? 0.25;

  return (
    <>
      <div className="section-head">
        <h2>Session insights</h2>
        <span className="row-gap">
          <span className="muted">{dateLabel(a?.summary.started_at)}</span>
          <span className="seg" role="tablist">
            <button role="tab" aria-selected={scope === 'session'} className={scope === 'session' ? 'on' : ''} onClick={() => setScope('session')}>Current session</button>
            <button role="tab" aria-selected={scope === 'today'} className={scope === 'today' ? 'on' : ''} onClick={() => setScope('today')}>Today</button>
          </span>
        </span>
      </div>
      {error && <div className="banner banner-error" role="alert">{error}</div>}
      {data?.empty && <div className="banner banner-warn">No monitoring data yet. Start the camera or turn on Demo mode on the Dashboard.</div>}

      <div className="grid-stats">
        <div className="stat card"><small>Safety score</small><strong>{a?.safety_score ?? '–'} <em>/ 100</em></strong><span>{scope === 'today' ? 'Average today' : 'Current session score'}</span></div>
        <div className="stat card"><small>Driver alerts</small><strong>{a?.driver_alerts.total ?? 0}</strong><span>{a ? `${a.driver_alerts.warning} warning · ${a.driver_alerts.danger} danger` : 'No alerts'}</span></div>
        <div className="stat card"><small>Average EAR</small><strong>{a?.average_ear?.toFixed(2) ?? '–'}</strong><span>Eye aspect ratio</span></div>
      </div>

      <div className="grid-charts">
        <Card title="Eye aspect ratio" aside={a?.average_ear ? `Average ${a.average_ear.toFixed(2)}` : ''}>
          <p className="muted tiny">EAR across the {scope === 'today' ? 'day' : 'current session'}</p>
          <EarChart series={a?.ear_series} threshold={threshold} />
          <div className="legend"><span><i className="lg-line" /> Eye aspect ratio</span><span><i className="lg-dash" /> Warning threshold {threshold.toFixed(2)}</span></div>
        </Card>
        <Card title="Time by driver state" aside={a ? `${hms(a.monitoring_seconds)} total monitoring` : ''}>
          {a ? (
            <>
              <StackedBar parts={a.time_by_state} />
              <ul className="states">
                {a.time_by_state.map((t) => (
                  <li key={t.state}><i className={`dot st-${t.state}`} /><span>{STATE_LABEL[t.state]}</span><em>{t.label}</em><b>{t.percent}%</b></li>
                ))}
              </ul>
            </>
          ) : <p className="empty">No data yet.</p>}
        </Card>
      </div>

      <div className="grid-bottom">
        <Card title="Alert breakdown" aside={scope === 'today' ? 'Driver-state alerts today' : 'Driver-state alerts in this session'}>
          <div className="alert-row warn"><span>Warning notifications</span><b>{a?.driver_alerts.warning ?? 0}</b></div>
          <div className="alert-row danger"><span>Danger notifications</span><b>{a?.driver_alerts.danger ?? 0}</b></div>
        </Card>
        <Card title="Session summary">
          <dl className="summary">
            <div><dt>Monitoring started</dt><dd>{a ? hm(a.summary.started_at) : '–'}</dd></div>
            <div><dt>Session duration</dt><dd>{a ? hms(a.summary.duration_seconds) : '–'}</dd></div>
            <div><dt>Events recorded</dt><dd>{a?.summary.events_recorded ?? 0}</dd></div>
            <div><dt>Emergency calls</dt><dd>{a?.summary.emergency_calls ?? 0}</dd></div>
          </dl>
        </Card>
      </div>
    </>
  );
}
