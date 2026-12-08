import { useEffect } from 'react';
import { useApp } from '../context/AppContext.jsx';

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <button key={t.id} className={`toast toast-${t.type}`} onClick={() => dismissToast(t.id)}>{t.text}</button>
      ))}
    </div>
  );
}

export function DangerOverlay() {
  const { overlay, dismissOverlay, respondToEmergency } = useApp();
  useEffect(() => {
    if (!overlay) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') dismissOverlay(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overlay, dismissOverlay]);
  if (!overlay) return null;
  return (
    <div className="danger-overlay" role="alertdialog" aria-modal="true" aria-labelledby="danger-title">
      <div className="danger-box">
        <h2 id="danger-title">Wake up. Drowsiness detected.</h2>
        <p>{overlay.detail || 'Your eyes have been closed longer than the danger delay.'} Pull over when it is safe to do so.</p>
        <div className="danger-actions">
          <button className="btn btn-primary" onClick={respondToEmergency} autoFocus>I’m awake</button>
          <button className="btn" onClick={dismissOverlay}>Dismiss (Esc)</button>
        </div>
      </div>
    </div>
  );
}
