import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, wsUrl } from '../lib/api.js';
import { ensureAudio, notify, requestNotificationPermission } from '../lib/alerts.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const FRAME_GAP_MS = 150; // pause between frames; the next one is sent after the server answers

const readTheme = () => {
  try { return localStorage.getItem('drowrizz-theme') || 'light'; } catch { return 'light'; }
};

function cameraMessage(err) {
  if (!navigator.mediaDevices?.getUserMedia) return 'The camera needs a secure page. Open DrowRizz on localhost or over HTTPS.';
  if (err?.name === 'NotAllowedError') return 'Camera permission was blocked. Allow camera access in your browser and try again.';
  if (err?.name === 'NotFoundError') return 'No camera was found on this device.';
  if (err?.name === 'NotReadableError') return 'The camera is in use by another app.';
  return 'Could not start the camera.';
}

export function AppProvider({ children }) {
  const [settings, setSettings] = useState(null);
  const [session, setSession] = useState(null);
  const [mode, setMode] = useState('idle'); // idle | camera | demo
  const [live, setLive] = useState(null);
  const [emergency, setEmergency] = useState(null);
  const [events, setEvents] = useState([]);
  const [logClearedAt, setLogClearedAt] = useState(0);
  const [analytics, setAnalytics] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [overlay, setOverlay] = useState(null);
  const [unread, setUnread] = useState(0);
  const [aiError, setAiError] = useState(null);
  const [cameraError, setCameraError] = useState(null);
  const [serverError, setServerError] = useState(null);
  const [stream, setStream] = useState(null);
  const [theme, setThemeState] = useState(readTheme);

  const wsRef = useRef(null);
  const modeRef = useRef('idle');
  const busyRef = useRef(false);
  const sessionRef = useRef(null);
  const settingsRef = useRef(null);
  const streamRef = useRef(null);
  const videoRef = useRef(null);
  const loopRef = useRef(null);
  settingsRef.current = settings;
  sessionRef.current = session;

  // ---------- theme ----------
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('drowrizz-theme', theme); } catch { /* storage unavailable */ }
  }, [theme]);
  const toggleTheme = useCallback(() => setThemeState((t) => (t === 'dark' ? 'light' : 'dark')), []);

  // ---------- toasts ----------
  const toast = useCallback((type, text) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, type, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  // ---------- data loading ----------
  const refreshAnalytics = useCallback(async (sid) => {
    try { setAnalytics(await api.analytics('session', sid || sessionRef.current?.id)); } catch { /* shown elsewhere */ }
  }, []);
  const refreshEvents = useCallback(async (sid) => {
    const id = sid || sessionRef.current?.id;
    if (!id) return setEvents([]);
    try { setEvents((await api.events({ session_id: id, page_size: 10 })).items); } catch { /* ignore */ }
  }, []);
  const refreshEmergency = useCallback(async () => {
    try { setEmergency(await api.emergency()); } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [s, cur] = await Promise.all([api.settings(), api.currentSession()]);
        setSettings(s);
        let sess = cur;
        if (cur && !cur.ended_at) sess = await api.endSession(cur.id); // a page reload cannot resume a camera
        setSession(sess);
        sessionRef.current = sess;
        await Promise.all([refreshEvents(sess?.id), refreshAnalytics(sess?.id), refreshEmergency()]);
        setServerError(null);
      } catch (e) {
        setServerError(e.message);
      }
    })();
  }, [refreshAnalytics, refreshEvents, refreshEmergency]);

  // ---------- alerts ----------
  const deliver = useCallback((ev) => {
    const prefs = settingsRef.current?.notifications || {};
    if (prefs[ev.notification] === false) return;
    notify(ev.notification, ev.detail);
    if (ev.notification !== 'info') toast(ev.notification, ev.detail);
  }, [toast]);

  const handleServerEvent = useCallback((ev) => {
    setEvents((list) => [ev, ...list].slice(0, 50));
    if (['warning', 'danger', 'medical'].includes(ev.notification)) setUnread((n) => n + 1);
    if (ev.notification === 'danger' && ev.kind === 'state') setOverlay(ev);
    deliver(ev);
  }, [deliver]);

  // ---------- socket ----------
  const closeSocket = useCallback(() => {
    clearTimeout(loopRef.current);
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) { ws.onclose = null; ws.close(); }
  }, []);

  const sendFrame = useCallback(() => {
    const ws = wsRef.current;
    const v = videoRef.current;
    if (!ws || ws.readyState !== 1 || !v || !v.videoWidth) {
      loopRef.current = setTimeout(sendFrame, FRAME_GAP_MS);
      return;
    }
    const canvas = sendFrame.canvas || (sendFrame.canvas = document.createElement('canvas'));
    canvas.width = 320;
    canvas.height = Math.round((320 * v.videoHeight) / v.videoWidth);
    canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
    ws.send(JSON.stringify({ type: 'frame', image: canvas.toDataURL('image/jpeg', 0.6) }));
    // safety net in case an answer never arrives
    loopRef.current = setTimeout(sendFrame, 2000);
  }, []);

  const openSocket = useCallback((sessionId, source) => {
    const ws = new WebSocket(wsUrl(`/ws/detection?session_id=${sessionId}&mode=${source === 'demo' ? 'demo' : 'live'}`));
    wsRef.current = ws;
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.type === 'hello') {
        if (source === 'camera') {
          if (!msg.ai_available) setAiError(msg.ai_reason);
          else sendFrame();
        }
      } else if (msg.type === 'detection') {
        const { type, emergency: em, ...det } = msg;
        setLive(det);
        setEmergency(em);
        if (source === 'camera') {
          clearTimeout(loopRef.current);
          loopRef.current = setTimeout(sendFrame, FRAME_GAP_MS);
        }
      } else if (msg.type === 'event') {
        handleServerEvent(msg.event);
      } else if (msg.type === 'error') {
        if (msg.code === 'ai_unavailable') setAiError(msg.message);
        else toast('warning', msg.message);
      }
    };
    ws.onclose = () => {
      if (modeRef.current !== 'idle') {
        toast('warning', 'Lost the connection to the server. Monitoring stopped.');
        stopMonitoringRef.current?.();
      }
    };
  }, [handleServerEvent, sendFrame, toast]);

  // ---------- monitoring ----------
  const stopMonitoringRef = useRef(null);

  const stopMonitoring = useCallback(async () => {
    if (modeRef.current === 'idle') return;
    modeRef.current = 'idle';
    setMode('idle');
    closeSocket();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    videoRef.current = null;
    setStream(null);
    setLive(null);
    setOverlay(null);
    setAiError(null);
    const sid = sessionRef.current?.id;
    if (sid) {
      try {
        const ended = await api.endSession(sid);
        setSession(ended);
        sessionRef.current = ended;
      } catch { /* ignore */ }
      await Promise.all([refreshEvents(sid), refreshAnalytics(sid), refreshEmergency()]);
    }
  }, [closeSocket, refreshAnalytics, refreshEvents, refreshEmergency]);
  stopMonitoringRef.current = stopMonitoring;

  const startMonitoring = useCallback(async (source) => {
    if (modeRef.current !== 'idle' || busyRef.current) return;
    busyRef.current = true;
    setCameraError(null);
    setAiError(null);
    ensureAudio();
    requestNotificationPermission();
    try {
      let media = null;
      if (source === 'camera') {
        const cam = settingsRef.current?.camera_source;
        try {
          media = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480, ...(cam && cam !== 'default' ? { deviceId: { exact: cam } } : {}) },
            audio: false,
          });
        } catch (e) {
          setCameraError(cameraMessage(e));
          return;
        }
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.srcObject = media;
        await v.play().catch(() => {});
        videoRef.current = v;
        streamRef.current = media;
        setStream(media);
      }
      const sess = await api.startSession(source);
      setSession(sess);
      sessionRef.current = sess;
      setLogClearedAt(0);
      modeRef.current = source;
      setMode(source);
      openSocket(sess.id, source);
      await refreshEvents(sess.id);
    } catch (e) {
      media_cleanup();
      toast('danger', e.message);
    } finally {
      busyRef.current = false;
    }
    function media_cleanup() {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setStream(null);
    }
  }, [openSocket, refreshEvents, toast]);

  useEffect(() => () => closeSocket(), [closeSocket]);

  // Demo mode follows the saved setting (header toggle, Settings page, Space key)
  useEffect(() => {
    if (!settings) return;
    if (settings.demo_mode && modeRef.current === 'idle') startMonitoring('demo');
    if (!settings.demo_mode && modeRef.current === 'demo') stopMonitoring();
  }, [settings?.demo_mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh analytics now and then while monitoring
  useEffect(() => {
    if (mode === 'idle') return undefined;
    const id = setInterval(() => refreshAnalytics(), 10000);
    return () => clearInterval(id);
  }, [mode, refreshAnalytics]);

  // Hide the full-screen warning once the driver is safe again
  useEffect(() => {
    if (overlay && live?.state === 'safe') setOverlay(null);
  }, [live?.state, overlay]);

  // ---------- settings ----------
  const saveSettings = useCallback(async (next) => {
    const saved = await api.saveSettings(next);
    setSettings(saved);
    settingsRef.current = saved;
    if (wsRef.current?.readyState === 1) wsRef.current.send(JSON.stringify({ type: 'settings' }));
    return saved;
  }, []);
  const resetSettings = useCallback(async () => {
    const saved = await api.resetSettings();
    setSettings(saved);
    settingsRef.current = saved;
    if (wsRef.current?.readyState === 1) wsRef.current.send(JSON.stringify({ type: 'settings' }));
    return saved;
  }, []);
  const setDemo = useCallback(async (on) => {
    if (!settingsRef.current) return;
    if (on) {
      ensureAudio();
      requestNotificationPermission();
    }
    try {
      if (on && modeRef.current === 'camera') await stopMonitoring();
      await saveSettings({ ...settingsRef.current, demo_mode: on });
    } catch (e) { toast('danger', e.message); }
  }, [saveSettings, stopMonitoring, toast]);

  // ---------- actions ----------
  const respondToEmergency = useCallback(async () => {
    try { setEmergency(await api.respond()); setOverlay(null); await refreshEvents(); } catch (e) { toast('danger', e.message); }
  }, [refreshEvents, toast]);

  const takeSnapshot = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return toast('warning', 'Start the camera before taking a snapshot.');
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `drowrizz-snapshot-${Date.now()}.png`;
    a.click();
    try {
      await api.addEvent({ driver_state: 'monitoring', notification: 'info', detail: 'Snapshot saved on this device.' });
      refreshEvents();
    } catch { /* snapshot itself already saved */ }
    toast('success', 'Snapshot saved on this device.');
  }, [refreshEvents, toast]);

  const clearLog = useCallback(() => setLogClearedAt(Date.now()), []);
  const clearUnread = useCallback(() => setUnread(0), []);

  const value = useMemo(() => ({
    settings, session, mode, live, emergency, events, logClearedAt, analytics, toasts, overlay, unread,
    aiError, cameraError, serverError, stream, theme,
    startMonitoring, stopMonitoring, saveSettings, resetSettings, setDemo, toggleTheme, toast, dismissToast,
    respondToEmergency, takeSnapshot, clearLog, clearUnread, refreshEmergency, refreshAnalytics, refreshEvents,
    setEmergency, dismissOverlay: () => setOverlay(null),
  }), [settings, session, mode, live, emergency, events, logClearedAt, analytics, toasts, overlay, unread, aiError,
    cameraError, serverError, stream, theme, startMonitoring, stopMonitoring, saveSettings, resetSettings, setDemo,
    toggleTheme, toast, dismissToast, respondToEmergency, takeSnapshot, clearLog, clearUnread, refreshEmergency,
    refreshAnalytics, refreshEvents]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
