// Every sound, made from noise and sines. Each returns samples; nothing here
// touches an audio device, so the whole bank can be checked without one.

export const RATE = 32000;

function rngOf(seed) {
  let s = seed * 7919 + 17;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
}

const make = (seconds) => new Float32Array(Math.ceil(seconds * RATE));
const env = (t, attack, decay) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));

/** A one-pole pair: low-passed at `lo`, then high-passed at `hi` (Hz). */
function band(noise, lo, hi) {
  let l = 0, h = 0;
  const a = 1 - Math.exp((-2 * Math.PI * lo) / RATE), b = 1 - Math.exp((-2 * Math.PI * hi) / RATE);
  return () => {
    l += (noise() - l) * a;
    h += (l - h) * b;
    return l - h;
  };
}

/** Adds a band of noise with an envelope to `out`. */
function burst(out, seed, { at = 0, lo, hi = 20, attack = 0.0006, decay, gain = 1 }) {
  const n = band(rngOf(seed), lo, hi);
  const k = gain * Math.sqrt(9000 / Math.max(200, lo - hi));
  for (let i = Math.floor(at * RATE); i < out.length; i++) out[i] += n() * env((i - at * RATE) / RATE, attack, decay) * k;
}

/** Adds a sine that slides from one pitch to another. */
function tone(out, { at = 0, from, to = from, attack = 0.001, decay, gain = 1, slide = decay, wobble = 0 }) {
  let phase = 0;
  for (let i = Math.floor(at * RATE); i < out.length; i++) {
    const t = (i - at * RATE) / RATE;
    phase += (2 * Math.PI * (to + (from - to) * Math.exp(-t / slide) + wobble * Math.sin(t * 37))) / RATE;
    out[i] += Math.sin(phase) * env(t, attack, decay) * gain;
  }
}

/** Brings the peak to `peak` with soft shoulders, and the ends to nothing. */
function level(out, peak = 0.9, drive = 1) {
  let most = 0;
  for (let i = 0; i < out.length; i++) most = Math.max(most, Math.abs(out[i]));
  const k = drive / (most || 1), top = Math.tanh(drive);
  const fade = Math.min(out.length, 0.01 * RATE);
  for (let i = 0; i < out.length; i++) out[i] = (Math.tanh(out[i] * k) / top) * peak * Math.min(1, (out.length - 1 - i) / fade);
  return out;
}

/** Noise whose top end closes from `from` to `to` (Hz) as it dies away. */
function wash(out, seed, { at = 0, from, to, close, hi = 60, attack = 0.001, decay, gain = 1 }) {
  const n = rngOf(seed), b = 1 - Math.exp((-2 * Math.PI * hi) / RATE);
  let l1 = 0, l2 = 0, h = 0;
  for (let i = Math.floor(at * RATE); i < out.length; i++) {
    const t = (i - at * RATE) / RATE, cut = to + (from - to) * Math.exp(-t / close);
    const a = 1 - Math.exp((-2 * Math.PI * cut) / RATE);
    l1 += (n() - l1) * a;
    l2 += (l1 - l2) * a;
    h += (l2 - h) * b;
    out[i] += (l2 - h) * env(t, attack, decay) * gain * Math.sqrt(9000 / Math.max(300, cut));
  }
}

// snap: how long the crack lasts; bite: the middle of the body's band; boom:
// the low knock under it; roll: how long the air goes on.
const GUNS = {
  small: { time: 0.5, snap: 0.0035, bite: 2100, body: 0.026, boom: 190, low: 0.35, roll: 0.09, clack: 0.045 },
  pistol: { time: 0.62, snap: 0.0045, bite: 1500, body: 0.036, boom: 150, low: 0.5, roll: 0.12, clack: 0.05 },
  magnum: { time: 0.8, snap: 0.006, bite: 1150, body: 0.052, boom: 118, low: 0.7, roll: 0.17, clack: 0 },
  rifle: { time: 0.95, snap: 0.0055, bite: 1350, body: 0.05, boom: 112, low: 0.62, roll: 0.2, clack: 0.055 },
  heavy: { time: 1.2, snap: 0.007, bite: 950, body: 0.068, boom: 92, low: 0.8, roll: 0.26, clack: 0.065 },
  shotgun: { time: 1.1, snap: 0.008, bite: 760, body: 0.082, boom: 84, low: 0.85, roll: 0.24, clack: 0 },
};

function shot(name, k) {
  const g = GUNS[name], out = make(g.time);
  const v = 1 + (((k * 31) % 7) - 3) * 0.02;
  // The pressure front: up, down and gone within a millisecond.
  const front = Math.floor(0.0009 * RATE);
  for (let i = 0; i < front; i++) out[i] += 2.4 * (1 - (2 * i) / front);
  burst(out, k + 1, { lo: 15000, hi: 1800, attack: 0.0002, decay: g.snap, gain: 2.6 });
  // The body, a snarl in the band the ear is keenest in.
  wash(out, k + 2, { from: g.bite * 5 * v, to: g.bite * 0.9, close: g.body * 0.8, hi: g.bite * 0.22, attack: 0.0004, decay: g.body, gain: 3.1 });
  burst(out, k + 3, { at: 0.002, lo: g.bite * 1.5 * v, hi: g.bite * 0.55, decay: g.body * 1.5, gain: 1.1 });
  // A short rough knock underneath, never a held note.
  wash(out, k + 4, { from: g.boom * 3.2, to: g.boom * 1.2, close: 0.02, hi: 38, attack: 0.001, decay: g.body * 0.95, gain: g.low * 1.5 });
  tone(out, { from: g.boom * 2.1 * v, to: g.boom * 0.8, decay: g.body * 0.6, slide: 0.016, gain: g.low * 0.8 });
  // The air after it, darkening, with a few returns off whatever is near.
  wash(out, k + 5, { at: 0.012, from: 4200, to: 380, close: g.roll * 0.7, hi: 110, attack: 0.012, decay: g.roll, gain: 0.5 });
  for (const [at, q] of [[0.031, 0.3], [0.058, 0.2], [0.094, 0.13]]) wash(out, k + 60 * at, { at: at * v, from: 3000, to: 700, close: 0.02, hi: 180, attack: 0.002, decay: 0.022, gain: q });
  if (g.clack > 0) for (const [d, q] of [[0, 1], [0.021, 0.7]]) {
    burst(out, k + 7, { at: g.clack + d, lo: 7000, hi: 2200, decay: 0.004, gain: 0.2 * q });
    tone(out, { at: g.clack + d, from: 1750 + k, decay: 0.007, gain: 0.05 * q });
  }
  return level(out, 0.97, 2.4);
}

function quiet(name, k) {
  const g = GUNS[name], out = make(0.32);
  // Gas let out slowly, and the action, which is now what is heard most.
  wash(out, k + 4, { from: 3400, to: 700, close: 0.03, hi: 210, attack: 0.0015, decay: 0.03 + g.body * 0.4, gain: 1.6 });
  tone(out, { from: g.boom * 1.6, to: g.boom, decay: 0.022, gain: 0.3 });
  for (const [at, q] of [[0.032, 1], [0.056, 0.75]]) burst(out, k + 5, { at, lo: 8000, hi: 2300, decay: 0.005, gain: 0.5 * q });
  return level(out, 0.6, 1.3);
}

function click(k, parts, time = 0.2) {
  const out = make(time);
  for (const [at, pitch, gain, ring = 0.012] of parts) {
    burst(out, k + at * 1000, { at, lo: pitch * 2.4, hi: pitch * 0.6, decay: 0.006, gain });
    tone(out, { at, from: pitch, to: pitch * 0.94, decay: ring, gain: gain * 0.5 });
  }
  return level(out, 0.5);
}

const STEPS = {
  soft: [900, 60, 0.05, 0.5], gravel: [5200, 700, 0.06, 0.9], hard: [2600, 130, 0.022, 0.8], wood: [1300, 90, 0.045, 0.9], water: [3000, 260, 0.11, 0.8], glass: [11000, 3000, 0.09, 0.9],
};

function step(kind, k) {
  const [lo, hi, decay, gain] = STEPS[kind], out = make(0.3);
  burst(out, k, { lo, hi, attack: 0.004, decay, gain });
  if (kind === 'gravel' || kind === 'glass') for (let i = 0; i < 6; i++) burst(out, k * 9 + i, { at: 0.01 + i * 0.014, lo: lo * 1.2, hi: hi * 1.4, decay: 0.007, gain: 0.6 });
  if (kind === 'wood' || kind === 'hard') tone(out, { from: kind === 'wood' ? 150 : 210, to: 85, decay: 0.03, gain: 0.7 });
  if (kind === 'water') tone(out, { at: 0.03, from: 420, to: 900, decay: 0.05, slide: 0.03, gain: 0.25 });
  return level(out, 0.42);
}

function hit(kind, k) {
  const out = make(kind === 'glass' ? 0.7 : 0.4);
  switch (kind) {
    case 'glass':
      burst(out, k, { lo: 12000, hi: 2600, decay: 0.05, gain: 1 });
      for (let i = 0; i < 9; i++) tone(out, { at: 0.01 + i * 0.035 * (1 + (k % 3) * 0.2), from: 2600 + ((i * 731 + k * 97) % 4200), decay: 0.05, gain: 0.28 });
      break;
    case 'metal':
      burst(out, k, { lo: 9000, hi: 900, decay: 0.012, gain: 1 });
      for (const f of [523, 1240, 1987, 3110]) tone(out, { from: f * (1 + (k % 5) * 0.03), decay: 0.11, gain: 0.35 });
      break;
    case 'plaster': burst(out, k, { lo: 3000, hi: 200, decay: 0.035, gain: 1 }); burst(out, k + 1, { at: 0.03, lo: 5000, hi: 1500, decay: 0.08, gain: 0.3 }); break;
    case 'masonry': burst(out, k, { lo: 5200, hi: 300, decay: 0.022, gain: 1.2 }); tone(out, { from: 320, to: 140, decay: 0.03, gain: 0.7 }); burst(out, k + 1, { at: 0.04, lo: 4200, hi: 900, decay: 0.09, gain: 0.35 }); break;
    case 'wood': burst(out, k, { lo: 2300, hi: 180, decay: 0.025, gain: 1 }); tone(out, { from: 260, to: 170, decay: 0.05, gain: 0.8 }); break;
    default: burst(out, k, { lo: 700, hi: 50, decay: 0.04, gain: 1 });
  }
  return level(out, 0.62);
}

function collapse(kind, k) {
  const out = make(0.9);
  const [lo, hi] = { glass: [12000, 3000], metal: [6000, 500], plaster: [2600, 160], masonry: [3000, 90], wood: [2200, 140], soft: [900, 60] }[kind];
  for (let i = 0; i < 16; i++) burst(out, k + i, { at: i * i * 0.0028, lo: lo * (0.7 + (i % 4) * 0.15), hi, decay: 0.03 + (i % 3) * 0.02, gain: 0.9 - i * 0.045 });
  return level(out, 0.7);
}

function blast(k) {
  const out = make(2.6);
  burst(out, k, { lo: 9000, hi: 400, decay: 0.03, gain: 1.6 });
  burst(out, k + 1, { lo: 900, hi: 25, decay: 0.35, gain: 2 });
  tone(out, { from: 120, to: 32, decay: 0.45, slide: 0.08, gain: 1.8 });
  burst(out, k + 2, { at: 0.06, lo: 420, hi: 30, attack: 0.05, decay: 0.75, gain: 0.7 });
  for (let i = 0; i < 24; i++) burst(out, k + 9 + i, { at: 0.25 + i * 0.06, lo: 4200, hi: 900, decay: 0.012, gain: 0.12 });
  return level(out, 0.98, 2.8);
}

/** A shouted syllable or two: a buzz through two throat resonances. */
function shout(k, pitch, vowels) {
  const each = 0.17, out = make(each * vowels.length + 0.14);
  const noise = rngOf(k + 40);
  let phase = 0;
  const y = [[0, 0], [0, 0], [0, 0]];
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE, n = Math.min(vowels.length - 1, Math.floor(t / each));
    const local = t - n * each, last = n === vowels.length - 1;
    const loud = Math.min(1, local / 0.018) * (last ? Math.exp(-Math.max(0, local - 0.13) / 0.05) : Math.min(1, (each - local) / 0.03 + 0.3));
    const f = pitch * (1.18 - 0.22 * (t / (out.length / RATE))) * (1 + 0.02 * Math.sin(t * 60));
    phase = (phase + f / RATE) % 1;
    const src = (phase < 0.32 ? 1 - phase * 3 : -0.12) + noise() * (local < 0.02 ? 0.7 : 0.12);
    const formants = vowels[n];
    let s = 0;
    for (let q = 0; q < 3; q++) {
      const w = (2 * Math.PI * formants[q]) / RATE, r = Math.exp((-Math.PI * (70 + q * 50)) / RATE);
      const v = src * (1 - r) + 2 * r * Math.cos(w) * y[q][0] - r * r * y[q][1];
      y[q][1] = y[q][0];
      y[q][0] = v;
      s += v * [1, 0.7, 0.3][q];
    }
    out[i] = s * loud;
  }
  return level(out, 0.75, 1.8);
}
const A = [750, 1200, 2500], O = [480, 850, 2400], I = [320, 2200, 2900], E = [550, 1800, 2500], U = [340, 750, 2300];
const SHOUTS = { spotted: [O, A], underFire: [E, I, A], flanking: [A, I], reloading: [I, O, I], manDown: [A, A], fragOut: [A, A], grenade: [E, E, I], pain: [A], death: [O], surrender: [O, U] };

/** Looped beds, made to meet end to start. */
function bed(kind) {
  const seconds = kind === 'ring' ? 2 : 4, out = make(seconds);
  const n = rngOf(kind.length * 31);
  const b = kind === 'rain' ? band(n, 9000, 900) : kind === 'wind' ? band(n, 420, 60) : kind === 'hum' ? band(n, 260, 70) : band(n, 700, 120);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE, turn = (2 * Math.PI * t) / seconds;
    if (kind === 'ring') out[i] = 0.5 * Math.sin(2 * Math.PI * 3850 * t) + 0.3 * Math.sin(2 * Math.PI * 5120 * t);
    else if (kind === 'hum') out[i] = b() * 0.5 + 0.4 * Math.sin(2 * Math.PI * 100 * t) + 0.16 * Math.sin(2 * Math.PI * 200 * t);
    else if (kind === 'wind') out[i] = b() * (0.55 + 0.3 * Math.sin(turn) + 0.15 * Math.sin(turn * 3 + 1));
    else if (kind === 'breath') { const p = (t / seconds) * 4 % 1; out[i] = b() * Math.sin(Math.PI * p) ** 2 * (Math.floor((t / seconds) * 4) % 2 ? 1 : 0.6); }
    else out[i] = b();
  }
  // The end is folded over the start so the loop has no seam.
  const lap = Math.floor(0.25 * RATE), body = out.slice(0, out.length - lap);
  if (kind !== 'ring' && kind !== 'breath') for (let i = 0; i < lap; i++) body[i] = body[i] * (i / lap) + out[out.length - lap + i] * (1 - i / lap);
  let most = 0;
  for (const v of body) most = Math.max(most, Math.abs(v));
  return body.map((v) => (v / most) * 0.6);
}

/** The bank: a name to a list of takes. */
export function recipes() {
  const out = {};
  const takes = (name, n, f) => { out[name] = () => Array.from({ length: n }, (_, k) => f(k * 53 + name.length)); };
  for (const g of Object.keys(GUNS)) {
    takes(`shot.${g}`, 3, (k) => shot(g, k));
    takes(`quiet.${g}`, 2, (k) => quiet(g, k));
  }
  takes('far', 3, (k) => { const o = make(1.7); wash(o, k, { from: 1500, to: 320, close: 0.12, hi: 110, attack: 0.004, decay: 0.1, gain: 1.4 }); wash(o, k + 1, { at: 0.05, from: 800, to: 240, close: 0.3, hi: 90, attack: 0.05, decay: 0.42, gain: 0.7 }); for (const at of [0.16, 0.29, 0.47]) wash(o, k + at * 90, { at, from: 900, to: 300, close: 0.05, hi: 120, attack: 0.02, decay: 0.09, gain: 0.35 }); return level(o, 0.8, 1.4); });
  takes('crack', 3, (k) => { const o = make(0.16); burst(o, k, { lo: 14000, hi: 1800, decay: 0.007, gain: 1.5 }); burst(o, k + 1, { at: 0.004, lo: 4000, hi: 500, decay: 0.03, gain: 0.5 }); return level(o, 0.85, 1.6); });
  takes('whizz', 3, (k) => { const o = make(0.3); const n = band(rngOf(k), 5200, 1500); for (let i = 0; i < o.length; i++) { const t = i / RATE; o[i] = n() * Math.exp(-(((t - 0.09) / 0.05) ** 2)); } return level(o, 0.5); });
  takes('ricochet', 4, (k) => { const o = make(0.7); tone(o, { from: 3300 + k * 6, to: 900 + k * 3, decay: 0.2, slide: 0.24, gain: 0.8, wobble: 60 }); burst(o, k, { lo: 8000, hi: 2000, decay: 0.02 }); return level(o, 0.6); });
  for (const s of Object.keys(STEPS)) takes(`step.${s}`, 5, (k) => step(s, k));
  for (const h of ['glass', 'metal', 'plaster', 'masonry', 'wood', 'soft']) {
    takes(`hit.${h}`, 4, (k) => hit(h, k));
    takes(`fall.${h}`, 2, (k) => collapse(h, k));
  }
  takes('flesh', 4, (k) => { const o = make(0.25); burst(o, k, { lo: 1100, hi: 70, decay: 0.03 }); tone(o, { from: 160, to: 70, decay: 0.05, gain: 0.8 }); return level(o, 0.7, 1.5); });
  takes('plate', 3, (k) => { const o = make(0.35); burst(o, k, { lo: 5000, hi: 400, decay: 0.012 }); tone(o, { from: 640 + k, decay: 0.05, gain: 0.5 }); tone(o, { from: 200, to: 120, decay: 0.05, gain: 0.7 }); return level(o, 0.7); });
  takes('blast', 2, blast);
  takes('fire', 1, (k) => { const o = blast(k + 7); const n = band(rngOf(3), 1600, 80); for (let i = 0; i < o.length; i++) o[i] = o[i] * 0.8 + n() * Math.exp(-i / RATE / 0.9) * 0.6; return level(o, 0.95); });
  takes('hiss', 1, (k) => { const o = make(3); burst(o, k, { lo: 9000, hi: 1600, attack: 0.05, decay: 1.4 }); return level(o, 0.4); });
  takes('creak', 3, (k) => { const o = make(0.6); for (let i = 0; i < 14; i++) tone(o, { at: 0.02 + i * 0.032 * (1 + (i % 3) * 0.2), from: 310 + k + i * 22, to: 260, decay: 0.018, gain: 0.5 }); return level(o, 0.35); });
  takes('slam', 3, (k) => { const o = make(0.5); burst(o, k, { lo: 1900, hi: 60, decay: 0.06, gain: 1.4 }); tone(o, { from: 170, to: 62, decay: 0.11, gain: 1.2 }); burst(o, k + 1, { at: 0.05, lo: 3000, hi: 500, decay: 0.03, gain: 0.3 }); return level(o, 0.85, 1.6); });
  takes('thump', 3, (k) => { const o = make(0.35); burst(o, k, { lo: 600, hi: 40, decay: 0.05 }); tone(o, { from: 120, to: 50, decay: 0.09 }); return level(o, 0.75, 1.4); });
  takes('whoosh', 3, (k) => { const o = make(0.32); const n = band(rngOf(k), 2200, 350); for (let i = 0; i < o.length; i++) o[i] = n() * Math.sin(Math.PI * Math.min(1, i / RATE / 0.3)) ** 2; return level(o, 0.4); });
  takes('cloth', 4, (k) => { const o = make(0.35); burst(o, k, { lo: 3600, hi: 700, attack: 0.05, decay: 0.07 }); burst(o, k + 1, { at: 0.13, lo: 3000, hi: 600, attack: 0.03, decay: 0.05, gain: 0.7 }); return level(o, 0.2); });
  takes('case', 5, (k) => { const o = make(0.4); for (const [at, g] of [[0, 1], [0.09, 0.6], [0.15, 0.4], [0.19, 0.25]]) for (const f of [3300, 5150, 7400]) tone(o, { at, from: f + k * 9, decay: 0.022, gain: g * 0.4 }); return level(o, 0.22); });
  takes('shellCase', 3, (k) => { const o = make(0.3); for (const [at, g] of [[0, 1], [0.1, 0.5], [0.16, 0.3]]) tone(o, { at, from: 900 + k * 3, to: 700, decay: 0.014, gain: g }); return level(o, 0.2); });
  takes('clink', 3, (k) => { const o = make(0.25); for (const f of [1450, 2600, 4100]) tone(o, { from: f + k * 4, decay: 0.03, gain: 0.5 }); burst(o, k, { lo: 5000, hi: 900, decay: 0.008 }); return level(o, 0.5); });
  takes('act.magOut', 2, (k) => click(k, [[0, 1300, 0.7], [0.05, 700, 0.9], [0.12, 420, 0.4]], 0.25));
  takes('act.magIn', 2, (k) => click(k, [[0, 520, 0.7], [0.07, 900, 1, 0.02], [0.09, 1700, 0.6]], 0.25));
  takes('act.bolt', 3, (k) => click(k, [[0, 1500, 0.7], [0.03, 900, 0.5], [0.11, 1100, 1, 0.02], [0.125, 2300, 0.6]], 0.28));
  takes('act.roundIn', 4, (k) => click(k, [[0, 1900, 0.5], [0.03, 1200, 0.6]], 0.12));
  takes('act.dry', 2, (k) => click(k, [[0, 2300, 0.8]], 0.08));
  takes('act.selector', 2, (k) => click(k, [[0, 2900, 0.5]], 0.07));
  takes('act.pin', 2, (k) => click(k, [[0, 3600, 0.6, 0.04], [0.06, 2400, 0.7]], 0.2));
  takes('act.bandage', 2, (k) => { const o = make(0.4); burst(o, k, { lo: 7000, hi: 1500, attack: 0.08, decay: 0.05 }); burst(o, k + 1, { at: 0.2, lo: 5000, hi: 900, attack: 0.03, decay: 0.05, gain: 0.7 }); return level(o, 0.3); });
  takes('radio', 2, (k) => { const o = make(1.3); burst(o, k, { lo: 3000, hi: 900, attack: 0.02, decay: 0.6, gain: 0.5 }); for (let i = 0; i < 6; i++) tone(o, { at: 0.1 + i * 0.17, from: i % 2 ? 1150 : 870, decay: 0.05, gain: 0.5 }); return level(o, 0.4); });
  takes('beat', 1, () => { const o = make(0.55); tone(o, { from: 74, to: 42, attack: 0.008, decay: 0.06 }); tone(o, { at: 0.2, from: 62, to: 38, attack: 0.008, decay: 0.07, gain: 0.7 }); return level(o, 0.8); });
  takes('done', 1, () => { const o = make(1.1); tone(o, { from: 392, decay: 0.3, attack: 0.01, gain: 0.5 }); tone(o, { at: 0.13, from: 587, decay: 0.42, attack: 0.01, gain: 0.5 }); return level(o, 0.28); });
  takes('tick', 1, () => { const o = make(0.05); tone(o, { from: 1150, decay: 0.01 }); return level(o, 0.16); });
  for (const [name, vowels] of Object.entries(SHOUTS)) takes(`voice.${name}`, 5, (k) => shout(k, 104 + (Math.floor(k / 53) % 5) * 15, vowels));
  for (const b of ['rain', 'wind', 'hum', 'ring', 'breath']) out[`bed.${b}`] = () => [bed(b)];
  return out;
}
