// Lightweight Web Audio API synthesizer for Sword Drills review games

let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq, duration, type = 'sine', gainVal = 0.08, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(gainVal, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration);
}

export const gameSound = {
  correct(enabled = true) {
    if (!enabled) return;
    tone(587.33, 0.09, 'triangle', 0.09, 0);
    tone(880, 0.14, 'triangle', 0.09, 0.06);
  },
  wrong(enabled = true) {
    if (!enabled) return;
    tone(220, 0.14, 'sawtooth', 0.07, 0);
    tone(155, 0.22, 'sawtooth', 0.07, 0.1);
  },
  streak(enabled = true) {
    if (!enabled) return;
    tone(523.25, 0.08, 'sine', 0.08, 0);
    tone(659.25, 0.08, 'sine', 0.08, 0.07);
    tone(783.99, 0.08, 'sine', 0.08, 0.14);
    tone(1046.5, 0.18, 'sine', 0.09, 0.21);
  },
  victory(enabled = true) {
    if (!enabled) return;
    tone(523.25, 0.1, 'triangle', 0.09, 0);
    tone(659.25, 0.1, 'triangle', 0.09, 0.09);
    tone(783.99, 0.1, 'triangle', 0.09, 0.18);
    tone(1046.5, 0.28, 'triangle', 0.1, 0.27);
  },
  tick(enabled = true) {
    if (!enabled) return;
    tone(740, 0.04, 'sine', 0.04, 0);
  }
};
