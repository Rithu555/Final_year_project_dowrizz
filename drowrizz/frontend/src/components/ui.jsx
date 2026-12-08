import { useEffect, useRef, useState } from 'react';
import { ChevronDownIcon } from './Icons.jsx';
import { label } from '../lib/format.js';

export const Card = ({ title, aside, children, className = '' }) => (
  <section className={`card ${className}`}>
    {(title || aside) && (
      <header className="card-head">
        <h2>{title}</h2>
        {aside && <span className="card-aside">{aside}</span>}
      </header>
    )}
    {children}
  </section>
);

export const Toggle = ({ checked, onChange, label: aria, disabled }) => (
  <button type="button" role="switch" aria-checked={checked} aria-label={aria} disabled={disabled}
    className={`toggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}>
    <span />
  </button>
);

export const Pill = ({ kind = 'info', children }) => <span className={`pill pill-${kind}`}>{children}</span>;

// Driver-state pills (Safe, Warning, Drowsy, ...) and notification pills share one colour set
export const statePill = (state) =>
  ({ safe: 'success', warning: 'warning', distracted: 'distracted', drowsy: 'danger', monitoring: 'info', emergency: 'medical' }[state] || 'info');

export const StatePill = ({ state }) => <Pill kind={statePill(state)}>{label(state)}</Pill>;

export const Bar = ({ value, max = 100, tone = 'green' }) => (
  <div className="bar" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={max}>
    <i className={`bar-${tone}`} style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} />
  </div>
);

export const levelTone = (v) => (v >= 60 ? 'red' : v >= 30 ? 'amber' : 'green');

export function ScoreRing({ score }) {
  const r = 52, c = 2 * Math.PI * r;
  const has = typeof score === 'number';
  const arc = has ? (c * 0.75 * score) / 100 : 0;
  return (
    <div className="ring" role="img" aria-label={has ? `Safety score ${score} out of 100` : 'Safety score not available'}>
      <svg viewBox="0 0 130 130">
        <circle cx="65" cy="65" r={r} className="ring-track" strokeDasharray={`${c * 0.75} ${c}`} transform="rotate(135 65 65)" />
        <circle cx="65" cy="65" r={r} className="ring-value" strokeDasharray={`${arc} ${c}`} transform="rotate(135 65 65)" />
      </svg>
      <div className="ring-text"><strong>{has ? score : '–'}</strong><span>out of 100</span></div>
    </div>
  );
}

export function FilterMenu({ title, options, value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <div className="filter" ref={ref}>
      <button type="button" className={`chip ${value ? 'chip-on' : ''}`} onClick={() => setOpen(!open)} aria-haspopup="listbox" aria-expanded={open}>
        {value ? label(value) : title} <ChevronDownIcon width={14} height={14} />
      </button>
      {open && (
        <ul className="menu" role="listbox">
          <li><button type="button" onClick={() => { onChange(''); setOpen(false); }}>Any</button></li>
          {options.map((o) => (
            <li key={o}><button type="button" className={o === value ? 'sel' : ''} onClick={() => { onChange(o); setOpen(false); }}>{label(o)}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
