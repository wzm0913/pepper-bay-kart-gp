// Every sound is synthesized with WebAudio: no audio files, no network.
// The engine is two detuned oscillators whose pitch follows the player's
// speed; the rest are short one-shots built from envelopes and noise.

let ctx = null;
let master = null;
let engineOsc = null;
let engineOsc2 = null;
let engineGain = null;
let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);

  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc2 = ctx.createOscillator();
  engineOsc2.type = 'square';
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(filter);
  engineOsc2.connect(filter);
  filter.connect(engineGain);
  engineGain.connect(master);
  engineOsc.start();
  engineOsc2.start();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() { return muted; }

// speed01: 0..1 of top speed; racing: engine audible at all.
export function engine(speed01, racing, drifting) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const freq = 55 + speed01 * 165 + (drifting ? 18 : 0);
  engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
  engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, t, 0.05);
  engineGain.gain.setTargetAtTime(racing ? 0.045 + speed01 * 0.05 : 0, t, 0.09);
}

function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, vol = 0.14, freq = 1200, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start(t0);
}

export const sfx = {
  countBeep(final) {
    tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.12);
  },
  itemBox() {
    tone(660, 0.09, 'triangle', 0.14);
    tone(990, 0.12, 'triangle', 0.14, null, 0.07);
  },
  itemReady() {
    tone(1175, 0.1, 'triangle', 0.13);
    tone(1568, 0.16, 'triangle', 0.13, null, 0.08);
  },
  boost() {
    noise(0.45, 0.16, 700);
    tone(220, 0.45, 'sawtooth', 0.07, 660);
  },
  driftBoost(level) {
    noise(0.35, 0.13, 900 + level * 400);
    tone(330 + level * 110, 0.3, 'triangle', 0.1, 880);
  },
  coin() {
    tone(1568, 0.07, 'square', 0.06);
    tone(2093, 0.14, 'square', 0.06, null, 0.05);
  },
  shield() {
    tone(523, 0.25, 'sine', 0.14, 784);
    tone(1046, 0.3, 'sine', 0.08, null, 0.05);
  },
  bombDrop() { tone(392, 0.16, 'triangle', 0.12, 196); },
  explosion() {
    noise(0.55, 0.24, 320);
    tone(120, 0.5, 'sine', 0.22, 40);
  },
  spinOut() {
    tone(740, 0.55, 'square', 0.09, 180);
    noise(0.4, 0.1, 1600);
  },
  shieldBlock() {
    tone(988, 0.18, 'triangle', 0.14, 1319);
    noise(0.18, 0.08, 2400);
  },
  bump() { noise(0.12, 0.12, 500); },
  lap() {
    tone(784, 0.12, 'triangle', 0.13);
    tone(1046, 0.2, 'triangle', 0.13, null, 0.1);
  },
  finalLap() {
    [659, 784, 1046, 1319].forEach((f, i) => tone(f, 0.16, 'triangle', 0.13, null, i * 0.11));
  },
  finish(win) {
    const notes = win ? [523, 659, 784, 1046, 1319] : [392, 440, 523, 659];
    notes.forEach((f, i) => tone(f, 0.34, 'triangle', 0.15, null, i * 0.16));
    if (win) noise(0.8, 0.05, 3000, 0.2);
  },
};
