// Shared helpers: seeded randomness, noise, maths, formatting.

export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function angDiff(a: number, b: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export class RNG {
  private s: number;
  constructor(seed: number | string) { this.s = (typeof seed === 'string' ? hashStr(seed) : seed) >>> 0 || 1; }
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  pick<T>(arr: T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p: number) { return this.next() < p; }
  shuffle<T>(arr: T[]): T[] {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
}

/** Smooth 2D fractal noise in 0..1, tileable in x with period `wrap` (for sphere textures). */
export function makeNoise(seed: number) {
  const h = (x: number, y: number) => {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const base = (x: number, y: number, wrap: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % wrap) + wrap) % wrap, x1 = (x0 + 1) % wrap;
    return lerp(lerp(h(x0, yi), h(x1, yi), u), lerp(h(x0, yi + 1), h(x1, yi + 1), u), v);
  };
  return (x: number, y: number, octaves = 4, wrap = 8) => {
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let o = 0; o < octaves; o++) { sum += amp * base(x * f, y * f, wrap * f); norm += amp; amp *= 0.5; f *= 2; }
    return sum / norm;
  };
}

const SYL_A = ['Ka', 'Ve', 'Or', 'Ti', 'Sa', 'Mu', 'Be', 'Lo', 'Ny', 'Ar', 'El', 'Ho', 'Zu', 'Ce', 'Ta', 'Ix', 'Ru', 'Fa', 'Qe', 'Da', 'Im', 'Os', 'Ul', 'Pra', 'Sho', 'Tre', 'Gal', 'Vin', 'Hes', 'Mar'];
const SYL_B = ['ra', 'len', 'dis', 'mor', 'tha', 'vi', 'no', 'rak', 'sen', 'lo', 'mi', 'dra', 'kos', 'bel', 'tu', 'ri', 'ne', 'sha', 'go', 'phi', 'za', 'li', 'var', 'on'];
const SYL_C = ['n', 's', 'r', 'th', 'x', 'l', 'm', '', '', '', 'ia', 'os', 'us', 'is', 'ar', 'el', 'um', 'a'];
export function makeName(r: RNG): string {
  let s = r.pick(SYL_A) + r.pick(SYL_B);
  if (r.chance(0.35)) s += r.pick(SYL_B);
  return s + r.pick(SYL_C);
}

export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export function fmt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}
export function cr(n: number): string { return fmt(n) + ' cr'; }
export function hex(c: number): string { return '#' + c.toString(16).padStart(6, '0'); }

/** Escapes text for safe insertion into HTML. */
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
