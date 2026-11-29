// Pure procedural sample generator (ISL-31, design 5.1/5.2). No Web Audio, no DOM: runs in node for tests and renders
// every catalogue entry to a mono Float32Array that the engine wraps in an AudioBuffer. Nothing is downloaded.

export const SYNTH_RATE = 24000;

export type Wave = 'sine' | 'square' | 'saw' | 'tri' | 'noise' | 'pulse';
export type Hz = number | [number, number];

/** One voice of a recipe: an oscillator (or noise) through an optional filter, envelope and shaping. */
export interface Layer {
  w: Wave;
  /** Frequency in Hz, or [start, end] swept exponentially over the layer. Ignored by noise. */
  f?: Hz;
  g?: number;            // linear gain, default 1
  delay?: number;        // seconds before the layer starts
  len?: number;          // layer length (default: the rest of the sound)
  att?: number;          // attack seconds (default 0.002)
  dec?: number;          // exponential decay time-constant; 0 or undefined = hold flat (loops)
  fm?: [number, number]; // [modulator ratio, index] frequency modulation
  flt?: { t: 'lp' | 'hp' | 'bp'; f: Hz; q?: number };
  am?: [number, number]; // [rate Hz, depth 0..1] tremolo
  vib?: [number, number];// [rate Hz, depth in semitones]
  drive?: number;        // tanh waveshaper amount
  crush?: number;        // bit depth reduction (e.g. 6)
  pw?: number;           // pulse width for 'pulse'
}

export interface Recipe { dur: number; layers: Layer[]; /** seamless loop (crossfaded tail) */ loop?: boolean }

const TAU = Math.PI * 2;
const PEAK = 0.9;

/** FNV-1a string hash -> 32 bit seed. */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
function mulberry32(a: number) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const lerpExp = (h: Hz, u: number) => typeof h === 'number' ? h : h[0] * Math.pow(Math.max(h[1], 1e-3) / Math.max(h[0], 1e-3), u);
const wave = (w: Wave, ph: number, pw: number): number => {
  const x = ph - Math.floor(ph);
  switch (w) {
    case 'sine': return Math.sin(x * TAU);
    case 'square': return x < 0.5 ? 1 : -1;
    case 'pulse': return x < pw ? 1 : -1;
    case 'saw': return 2 * x - 1;
    case 'tri': return 4 * Math.abs(x - 0.5) - 1;
    default: return 0;
  }
};

function renderLayer(out: Float32Array, L: Layer, rate: number, pitch: number, rnd: () => number): void {
  const start = Math.floor((L.delay ?? 0) * rate); if (start >= out.length) return;
  const n = Math.min(out.length - start, Math.floor((L.len ?? out.length / rate) * rate));
  const att = Math.max(1, Math.floor((L.att ?? 0.002) * rate)), dec = L.dec ? L.dec * rate : 0;
  const g = L.g ?? 1, pw = L.pw ?? 0.25;
  let ph = rnd(), mph = 0, ic1 = 0, ic2 = 0, held = 0;
  let a1 = 0, a2 = 0, a3 = 0, k = 1;
  const levels = L.crush ? Math.pow(2, L.crush - 1) : 0;
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? i / (n - 1) : 0, t = i / rate;
    // envelope
    let env = i < att ? i / att : 1;
    if (dec) env *= Math.exp(-(i - att > 0 ? i - att : 0) / dec);
    const tail = Math.min(1, (n - i) / Math.max(1, 0.004 * rate)); env *= tail;
    // source
    let s: number;
    if (L.w === 'noise') s = rnd() * 2 - 1;
    else {
      let f = lerpExp(L.f ?? 440, u) * pitch;
      if (L.vib) f *= Math.pow(2, Math.sin(TAU * L.vib[0] * t) * L.vib[1] / 12);
      let mod = 0;
      if (L.fm) { mph += f * L.fm[0] / rate; mod = Math.sin(mph * TAU) * L.fm[1]; }
      ph += f / rate; s = wave(L.w, ph + mod / TAU, pw);
    }
    // filter (TPT state-variable); coefficients refreshed every 8 samples while sweeping
    if (L.flt) {
      if ((i & 7) === 0) {
        const fc = Math.min(Math.max(lerpExp(L.flt.f, u) * pitch, 20), rate * 0.45);
        const gg = Math.tan(Math.PI * fc / rate); k = 1 / (L.flt.q ?? 0.8);
        a1 = 1 / (1 + gg * (gg + k)); a2 = gg * a1; a3 = gg * a2;
      }
      const v3 = s - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
      s = L.flt.t === 'lp' ? v2 : L.flt.t === 'bp' ? v1 * k : s - k * v1 - v2;
    }
    if (L.am) s *= 1 - L.am[1] + L.am[1] * (0.5 + 0.5 * Math.sin(TAU * L.am[0] * t));
    if (L.drive) s = Math.tanh(s * (1 + L.drive * 4)) / Math.tanh(1 + L.drive * 4);
    if (levels) { held = Math.round(s * levels) / levels; s = held; }
    out[start + i] += s * env * g;
  }
}

/**
 * Renders one recipe. `variation` (0-based) shifts pitch and reseeds the noise so repeated sounds do not machine-gun.
 * The result is peak-normalised to 0.9 (the engine's per-sound `vol` sets loudness), never contains NaN, and loops
 * seamlessly when `recipe.loop`.
 */
export function renderRecipe(id: string, recipe: Recipe, variation = 0, variations = 1, rate = SYNTH_RATE): Float32Array {
  const rnd = mulberry32(hashSeed(id) ^ Math.imul(variation + 1, 0x9e3779b1));
  const pitch = Math.pow(2, (variation - (variations - 1) / 2) * 0.06);
  const xf = recipe.loop ? Math.floor(Math.min(0.12, recipe.dur * 0.25) * rate) : 0;
  const N = Math.max(8, Math.floor(recipe.dur * rate)), total = N + xf;
  const buf = new Float32Array(total);
  for (const L of recipe.layers) renderLayer(buf, L, rate, pitch, rnd);
  let out = buf;
  if (xf) {
    out = new Float32Array(N); out.set(buf.subarray(0, N));
    for (let i = 0; i < xf; i++) { const w = i / xf; out[i] = buf[i] * Math.sqrt(w) + buf[N + i] * Math.sqrt(1 - w); }
  }
  // remove DC, sanitise, normalise
  let mean = 0; for (let i = 0; i < out.length; i++) mean += out[i]; mean /= out.length;
  let peak = 0;
  for (let i = 0; i < out.length; i++) { let v = out[i] - mean; if (!Number.isFinite(v)) v = 0; out[i] = v; const a = Math.abs(v); if (a > peak) peak = a; }
  const scale = peak > 1e-6 ? PEAK / peak : 0;
  for (let i = 0; i < out.length; i++) out[i] *= scale;
  return out;
}
