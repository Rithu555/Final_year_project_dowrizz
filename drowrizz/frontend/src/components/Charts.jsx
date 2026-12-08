import { hm } from '../lib/format.js';

export function EarChart({ series, threshold }) {
  const W = 620, H = 230, L = 40, R = 14, T = 12, B = 30;
  if (!series?.length) return <p className="empty">EAR readings appear here once monitoring has run for a few seconds.</p>;
  const vals = series.map((p) => p.ear);
  const lo = Math.min(0.15, Math.floor((Math.min(...vals, threshold) - 0.01) * 20) / 20);
  const hi = Math.max(0.35, Math.ceil((Math.max(...vals) + 0.01) * 20) / 20);
  const x = (i) => L + (i * (W - L - R)) / Math.max(1, series.length - 1);
  const y = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const ticks = [];
  for (let v = lo; v <= hi + 1e-9; v += 0.05) ticks.push(+v.toFixed(2));
  const path = series.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.ear).toFixed(1)}`).join(' ');
  const labelIdx = [0, 1, 2, 3, 4].map((k) => Math.round((k * (series.length - 1)) / 4));
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Eye aspect ratio over the session">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" className="axis">{t.toFixed(2)}</text>
        </g>
      ))}
      <line x1={L} x2={W - R} y1={y(threshold)} y2={y(threshold)} className="threshold" />
      <path d={path} className="line" />
      {labelIdx.map((i) => (
        <text key={i} x={x(i)} y={H - 8} textAnchor="middle" className="axis">{hm(series[i].t)}</text>
      ))}
    </svg>
  );
}

export function StackedBar({ parts }) {
  return (
    <div className="stack" role="img" aria-label="Share of time by driver state">
      {parts.filter((p) => p.percent > 0).map((p) => <i key={p.state} className={`st-${p.state}`} style={{ width: `${p.percent}%` }} />)}
    </div>
  );
}
