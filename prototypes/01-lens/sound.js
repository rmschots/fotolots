// Synthesised camera sounds (no audio files). Off by default; the user turns them on.
let ctx = null;
let enabled = false;
let noise = null;

function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const len = ctx.sampleRate * 0.25;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function burst(t, { freq = 2000, q = 1, gain = 0.4, decay = 0.04, type = 'bandpass' }) {
  const a = audio();
  const src = a.createBufferSource();
  src.buffer = noise;
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
  src.stop(t + decay + 0.02);
}

function tone(t, { freq = 2700, dur = 0.05, gain = 0.05, type = 'sine' }) {
  const a = audio();
  const o = a.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = a.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.004);
  g.gain.setValueAtTime(gain, t + dur - 0.01);
  g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.01);
}

export const sound = {
  get enabled() { return enabled; },
  set enabled(v) {
    enabled = !!v;
    if (enabled) audio();
  },
  /** Mirror slap + shutter curtain. */
  shutter() {
    if (!enabled) return;
    const t = audio().currentTime + 0.01;
    burst(t, { freq: 1800, q: 0.7, gain: 0.5, decay: 0.05 });
    tone(t, { freq: 110, dur: 0.04, gain: 0.25, type: 'triangle' });
    burst(t + 0.075, { freq: 3200, q: 0.9, gain: 0.35, decay: 0.045 });
    burst(t + 0.08, { freq: 900, q: 0.6, gain: 0.25, decay: 0.06 });
  },
  /** The classic double AF-confirm beep. */
  beep() {
    if (!enabled) return;
    const t = audio().currentTime + 0.01;
    tone(t, { freq: 2750, dur: 0.055, gain: 0.035 });
    tone(t + 0.09, { freq: 2750, dur: 0.055, gain: 0.035 });
  },
  /** A detent click for dials and rings. */
  tick() {
    if (!enabled) return;
    const t = audio().currentTime + 0.005;
    burst(t, { freq: 4200, q: 2, gain: 0.18, decay: 0.012, type: 'highpass' });
  },
};
