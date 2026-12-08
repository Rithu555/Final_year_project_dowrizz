import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { api } from '../lib/api.js';
import { Card, FilterMenu, Pill, StatePill } from '../components/ui.jsx';
import { SearchIcon } from '../components/Icons.jsx';
import { dateLabel, hm, label } from '../lib/format.js';

const PAGE = 8;

export default function Events() {
  const { session, events: liveEvents } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [state, setState] = useState('');
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const id = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(id);
  }, [q]);
  useEffect(() => setPage(1), [state, type, debounced]);

  useEffect(() => {
    let cancelled = false;
    api.events({ session_id: session?.id, driver_state: state, notification: type, q: debounced, page, page_size: PAGE })
      .then((d) => { if (!cancelled) { setData(d); setError(''); } })
      .catch((e) => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [session?.id, state, type, debounced, page, liveEvents]);

  const s = data?.summary;
  const pages = Math.max(1, Math.ceil((data?.total || 0) / PAGE));
  const from = data?.total ? (page - 1) * PAGE + 1 : 0;
  const to = Math.min(page * PAGE, data?.total || 0);
  const filtered = state || type || debounced;

  return (
    <>
      <div className="section-head">
        <h2>Session event history</h2>
        <span className="row-gap">
          <span className="muted">{s?.range_start ? `${dateLabel(s.range_start)} · ${hm(s.range_start)}–${hm(s.range_end)}` : ''}</span>
          <a className="btn btn-sm" href={api.eventsCsvUrl(session?.id)} download>Export CSV</a>
        </span>
      </div>
      {error && <div className="banner banner-error" role="alert">{error}</div>}

      <div className="grid-stats">
        <div className="stat card"><small>Events recorded</small><strong>{s?.events_recorded ?? 0}</strong><span>Current driving session</span></div>
        <div className="stat card"><small>Driver alerts</small><strong>{s?.driver_alerts ?? 0}</strong><span>Drowsiness and distraction</span></div>
        <div className="stat card"><small>Emergency calls</small><strong>{s?.emergency_calls ?? 0}</strong><span>{s?.emergency_calls ? 'Simulated only. No real call was made' : 'No calls made'}</span></div>
      </div>

      <Card title="Event history" aside={data ? `${data.total} events · newest first` : ''}>
        <div className="filters">
          <button className={`chip ${filtered ? '' : 'chip-on'}`} onClick={() => { setState(''); setType(''); setQ(''); }}>All events</button>
          <FilterMenu title="Driver state" options={['monitoring', 'safe', 'warning', 'distracted', 'drowsy', 'emergency']} value={state} onChange={setState} />
          <FilterMenu title="Notification type" options={['info', 'success', 'warning', 'danger', 'medical']} value={type} onChange={setType} />
          <label className="search"><SearchIcon width={16} height={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events" aria-label="Search events" /></label>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Time</th><th>Driver state</th><th>Notification</th><th>Detail</th><th>Status</th></tr></thead>
            <tbody>
              {data?.items.map((e) => (
                <tr key={e.id}>
                  <td>{hm(e.ts)}</td>
                  <td><strong>{label(e.driver_state)}</strong></td>
                  <td><Pill kind={e.notification}>{label(e.notification)}</Pill></td>
                  <td className="detail">{e.detail}</td>
                  <td className="muted">{e.status}</td>
                </tr>
              ))}
              {data && data.items.length === 0 && (
                <tr><td colSpan={5} className="empty">{filtered ? 'No events match these filters. Clear a filter to see more.' : 'No events yet. Start monitoring to record events.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <footer className="pager">
          <span className="muted">Showing {from}–{to} of {data?.total || 0} events</span>
          <span className="row-gap">
            <span className="muted">Page {page} of {pages}</span>
            <button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <button className="btn btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </span>
        </footer>
      </Card>
    </>
  );
}
