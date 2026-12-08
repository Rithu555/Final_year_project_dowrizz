import { useEffect } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { DangerOverlay, Toasts } from './components/Overlays.jsx';
import { useApp } from './context/AppContext.jsx';
import Analytics from './pages/Analytics.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Emergency from './pages/Emergency.jsx';
import Events from './pages/Events.jsx';
import Settings from './pages/Settings.jsx';

export default function App() {
  const { setDemo, settings, serverError } = useApp();

  // Keyboard shortcut: Space toggles demo mode (Esc closes the warning, handled in the overlay)
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (e.code !== 'Space' || ['input', 'textarea', 'select', 'button', 'a'].includes(tag) || e.target.isContentEditable) return;
      e.preventDefault();
      if (settings) setDemo(!settings.demo_mode);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settings, setDemo]);

  return (
    <>
      {serverError && <div className="banner banner-error" role="alert">{serverError}</div>}
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="events" element={<Events />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="emergency" element={<Emergency />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Dashboard />} />
        </Route>
      </Routes>
      <Toasts />
      <DangerOverlay />
    </>
  );
}
