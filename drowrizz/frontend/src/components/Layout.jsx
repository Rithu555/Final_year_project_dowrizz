import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { clock, hms } from '../lib/format.js';
import { Toggle } from './ui.jsx';
import { AnalyticsIcon, BellIcon, ClockIcon, DashboardIcon, EmergencyIcon, EventsIcon, FullscreenIcon, MoonIcon, SettingsIcon, SunIcon, TimerIcon } from './Icons.jsx';

const NAV = [
  { to: '/', label: 'Dashboard', Icon: DashboardIcon, end: true },
  { to: '/events', label: 'Events', Icon: EventsIcon },
  { to: '/analytics', label: 'Analytics', Icon: AnalyticsIcon },
  { to: '/emergency', label: 'Emergency', Icon: EmergencyIcon },
  { to: '/settings', label: 'Settings', Icon: SettingsIcon },
];
const TITLES = { '/': 'Dashboard', '/events': 'Events', '/analytics': 'Analytics', '/emergency': 'Emergency', '/settings': 'Settings' };

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function sessionSeconds(session, now) {
  if (!session) return 0;
  const start = new Date(session.started_at).getTime();
  const end = session.ended_at ? new Date(session.ended_at).getTime() : now.getTime();
  return (end - start) / 1000;
}

function Topbar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const now = useNow();
  const { session, settings, theme, toggleTheme, setDemo, unread, clearUnread } = useApp();

  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  return (
    <header className="topbar">
      <h1>{TITLES[pathname] || 'DrowRizz'}</h1>
      <div className="tools">
        <span className="tool" title="Current time"><ClockIcon width={16} height={16} /> {clock(now)}</span>
        <span className="tool" title="Session time"><TimerIcon width={16} height={16} /> {hms(sessionSeconds(session, now))}</span>
        <span className="tool"><span className="tool-label">Demo</span><Toggle label="Demo mode" checked={!!settings?.demo_mode} onChange={setDemo} disabled={!settings} /></span>
        <button className="icon-btn" onClick={fullscreen} aria-label="Toggle fullscreen"><FullscreenIcon /></button>
        <span className="tool">{theme === 'dark' ? <SunIcon width={16} height={16} /> : <MoonIcon width={16} height={16} />}<Toggle label="Dark mode" checked={theme === 'dark'} onChange={toggleTheme} /></span>
        <button className="icon-btn bell" onClick={() => { clearUnread(); navigate('/events'); }} aria-label={`Alerts, ${unread} new`}>
          <BellIcon />{unread > 0 && <b>{unread > 99 ? '99+' : unread}</b>}
        </button>
      </div>
    </header>
  );
}

export default function Layout() {
  const { mode, settings } = useApp();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><strong>DrowRizz</strong><small>Driver safety</small></div>
        <nav aria-label="Main">
          {NAV.map(({ to, label, Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav ${isActive ? 'active' : ''}`}>
              <Icon /> <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <ul className="side-status">
          <li><i className={mode === 'camera' ? 'dot on' : 'dot'} /> Camera: {mode === 'camera' ? 'on' : 'off'}</li>
          <li><i className={settings?.demo_mode ? 'dot on' : 'dot'} /> Demo: {settings?.demo_mode ? 'on' : 'off'}</li>
        </ul>
      </aside>
      <main className="main">
        <Topbar />
        <div className="page"><Outlet /></div>
      </main>
    </div>
  );
}
