// Vibration patterns (ms) and beep patterns for each notification type.
export const NOTIFICATION_TYPES = [
  { key: 'info', name: 'Info', pattern: '1 short buzz', vibrate: [80], beeps: [[660, 0.12]] },
  { key: 'success', name: 'Success', pattern: 'No vibration', vibrate: [], beeps: [] },
  { key: 'warning', name: 'Warning', pattern: '2 pulses', vibrate: [150, 100, 150], beeps: [[740, 0.18], [0, 0.1], [740, 0.18]] },
  { key: 'danger', name: 'Danger', pattern: 'Long repeat', vibrate: [700, 200, 700, 200, 700], beeps: [[880, 0.6], [0, 0.15], [880, 0.6], [0, 0.15], [880, 0.6]] },
  { key: 'medical', name: 'Medical', pattern: 'SOS pattern', vibrate: [100, 80, 100, 80, 100, 200, 300, 80, 300, 80, 300, 200, 100, 80, 100, 80, 100],
    beeps: [[800, 0.1], [0, 0.08], [800, 0.1], [0, 0.08], [800, 0.1], [0, 0.2], [800, 0.3], [0, 0.08], [800, 0.3], [0, 0.08], [800, 0.3]] },
];

let audioCtx = null;
export function ensureAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch { /* audio not available */ }
}

export function playBeeps(beeps) {
  if (!audioCtx || !beeps.length) return;
  let t = audioCtx.currentTime;
  for (const [freq, dur] of beeps) {
    if (freq > 0) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
    t += dur;
  }
}

export function requestNotificationPermission() {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  } catch { /* notifications unsupported */ }
}

export function notify(type, message) {
  const def = NOTIFICATION_TYPES.find((n) => n.key === type);
  if (!def) return;
  ensureAudio();
  playBeeps(def.beeps);
  if (def.vibrate.length && navigator.vibrate) navigator.vibrate(def.vibrate);
  try {
    if (
      message
      && ['warning', 'danger', 'medical'].includes(type)
      && typeof Notification !== 'undefined'
      && Notification.permission === 'granted'
    ) {
      new Notification(`DrowRizz · ${def.name}`, { body: message, tag: 'drowrizz-alert' });
    }
  } catch { /* desktop notification blocked */ }
}
