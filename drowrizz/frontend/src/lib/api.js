const BASE = import.meta.env.VITE_API_URL || '';

function errorText(body, status) {
  const d = body && body.detail;
  if (Array.isArray(d) && d.length) {
    return d.map((x) => String(x.msg || '').replace(/^Value error, /, '')).join(' ');
  }
  return typeof d === 'string' ? d : `Request failed (${status}).`;
}

async function req(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the DrowRizz server. Check that the backend is running.');
  }
  if (!res.ok) {
    let parsed = null;
    try { parsed = await res.json(); } catch { /* not json */ }
    throw new Error(errorText(parsed, res.status));
  }
  return res.status === 204 ? null : res.json();
}

export const api = {
  health: () => req('/api/health'),
  settings: () => req('/api/settings'),
  saveSettings: (s) => req('/api/settings', { method: 'PUT', body: s }),
  resetSettings: () => req('/api/settings/reset', { method: 'POST' }),
  currentSession: () => req('/api/sessions/current'),
  startSession: (source) => req('/api/sessions/start', { method: 'POST', body: { source } }),
  endSession: (id) => req(`/api/sessions/${id}/end`, { method: 'POST' }),
  events: (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null));
    return req(`/api/events?${q}`);
  },
  addEvent: (body) => req('/api/events', { method: 'POST', body }),
  eventsCsvUrl: (sessionId) => `${BASE}/api/events/export.csv${sessionId ? `?session_id=${sessionId}` : ''}`,
  analytics: (scope = 'session', sessionId) => {
    const q = new URLSearchParams({ scope, tz_offset: String(-new Date().getTimezoneOffset()) });
    if (sessionId) q.set('session_id', sessionId);
    return req(`/api/analytics?${q}`);
  },
  emergency: () => req('/api/emergency'),
  triggerEmergency: () => req('/api/emergency/trigger', { method: 'POST', body: {} }),
  respond: () => req('/api/emergency/respond', { method: 'POST' }),
  sendLocation: (lat, lng, heading) => req('/api/emergency/location', { method: 'POST', body: { lat, lng, heading } }),
};

export function wsUrl(path) {
  const base = BASE || window.location.origin;
  return base.replace(/^http/, 'ws') + path;
}
