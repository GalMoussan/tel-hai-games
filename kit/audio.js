// Small synthesized sounds (Web Audio, no files): paper, stamp, pen, tear, growl, chime.
// iOS plays audio only after a touch, so the context starts on the first gesture. Mute is stored.
import { h } from './dom.js';
import { renderText } from './text.js';

let ctx = null;
let muted = false;
const KEY = 'lesson-games.muted';
try {
  muted = localStorage.getItem(KEY) === '1';
} catch {}

export function unlock() {
  if (ctx) return ctx.state === 'suspended' ? ctx.resume() : undefined;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  // iOS: a silent buffer played inside the gesture unlocks output.
  const src = ctx.createBufferSource();
  src.buffer = ctx.createBuffer(1, 1, 22050);
  src.connect(ctx.destination);
  src.start(0);
}

export const isMuted = () => muted;
export function setMuted(value) {
  muted = value;
  try {
    localStorage.setItem(KEY, value ? '1' : '0');
  } catch {}
}

function noise(seconds) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  return src;
}

function envelope(node, t, attack, hold, release, peak) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  node.connect(g);
  g.connect(ctx.destination);
  return g;
}

function filtered(src, type, freq, q = 1) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  src.connect(f);
  return f;
}

function tone(type, freq, t, { attack = 0.005, hold = 0.02, release = 0.25, peak = 0.2, slideTo } = {}) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + attack + hold + release);
  envelope(o, t, attack, hold, release, peak);
  o.start(t);
  o.stop(t + attack + hold + release + 0.05);
}

const SOUNDS = {
  /** A card slides off the hand: a short paper swish. */
  paper(t) {
    const n = noise(0.25);
    envelope(filtered(n, 'bandpass', 2400, 0.7), t, 0.02, 0.04, 0.16, 0.18);
    n.start(t);
  },
  /** A rubber stamp lands: low thud and a dry click. */
  stamp(t) {
    tone('sine', 120, t, { attack: 0.003, hold: 0.02, release: 0.22, peak: 0.6, slideTo: 60 });
    const n = noise(0.06);
    envelope(filtered(n, 'highpass', 1800), t, 0.001, 0.01, 0.05, 0.3);
    n.start(t);
  },
  /** A pen ticks a box: two quick scratches. */
  pen(t) {
    for (const dt of [0, 0.09]) {
      const n = noise(0.08);
      envelope(filtered(n, 'highpass', 3500, 2), t + dt, 0.005, 0.03, 0.04, 0.12);
      n.start(t + dt);
    }
  },
  /** A page rips: a falling noise sweep. */
  tear(t) {
    const n = noise(0.5);
    const f = filtered(n, 'bandpass', 3000, 1.2);
    f.frequency.exponentialRampToValueAtTime(500, t + 0.45);
    envelope(f, t, 0.01, 0.2, 0.25, 0.35);
    n.start(t);
  },
  /** An ink monster grumbles: low wobbling saw. */
  growl(t) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 70;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 9;
    const depth = ctx.createGain();
    depth.gain.value = 18;
    lfo.connect(depth).connect(o.frequency);
    envelope(filtered(o, 'lowpass', 500), t, 0.05, 0.25, 0.3, 0.25);
    o.start(t);
    lfo.start(t);
    o.stop(t + 0.7);
    lfo.stop(t + 0.7);
  },
  /** A clean page or a saved one: a soft two-note chime. */
  chime(t) {
    tone('sine', 660, t, { release: 0.4, peak: 0.15 });
    tone('sine', 990, t + 0.09, { release: 0.5, peak: 0.12 });
  },
  /** A situation blows up / a clock runs out: a dull knock. */
  knock(t) {
    tone('triangle', 180, t, { attack: 0.002, hold: 0.01, release: 0.12, peak: 0.35, slideTo: 90 });
    tone('triangle', 180, t + 0.14, { attack: 0.002, hold: 0.01, release: 0.12, peak: 0.3, slideTo: 90 });
  },
};

/** Play a named sound now (or after `delay` seconds). Silent when muted or before the first touch. */
export function play(name, delay = 0) {
  if (muted || !ctx || ctx.state !== 'running' || !SOUNDS[name]) return;
  SOUNDS[name](ctx.currentTime + delay);
}

/** The sound on/off button every game shows in its top bar (the choice is stored for all games). */
export function soundToggle() {
  const label = () => (isMuted() ? 'בלי קול' : 'קול');
  const btn = h('button', { class: 'btn quiet', 'data-check': 'sound', 'aria-pressed': String(!isMuted()), onclick: () => {
    setMuted(!isMuted());
    unlock();
    renderText(btn, label());
    btn.setAttribute('aria-pressed', String(!isMuted()));
    play('pen');
  } }, label());
  return btn;
}
