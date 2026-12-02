// Names that are unique by construction (ISL-84). The 10,000-system galaxy keeps a table of every name it has handed out and redraws
// on a collision, which costs memory and time in proportion to the galaxy. At 100,000 and 1,000,000 systems a name is instead a
// bijection of the id: the id is scrambled by an invertible multiply-add modulo the size of the name space, then written out as a
// base word and a designation ("Velorin Tau"). Two ids can never share a name, whatever order they are asked for in, and nothing
// is stored. Past the name space (more than 1,166,400 systems) a numeral is added, so there is no cap, only a longer name.
import { hashStr } from '../../core/util';

const A = ['Ka', 'Ve', 'Or', 'Ti', 'Sa', 'Mu', 'Be', 'Lo', 'Ny', 'Ar', 'El', 'Ho', 'Zu', 'Ce', 'Ta', 'Ix', 'Ru', 'Fa', 'Qe', 'Da', 'Im', 'Os', 'Ul', 'Pra', 'Sho', 'Tre', 'Gal', 'Vin', 'Hes', 'Mar',
  'Ba', 'Ke', 'Ni', 'Pe', 'Ro', 'Su', 'Va', 'Wo', 'Yl', 'Za', 'Dro', 'Fen', 'Gra', 'Jor', 'Kyl', 'Lun', 'Nar', 'Pol', 'Syr', 'Thu'];
const B = ['ra', 'len', 'dis', 'mor', 'tha', 'vi', 'no', 'rak', 'sen', 'lo', 'mi', 'dra', 'kos', 'bel', 'tu', 'ri', 'ne', 'sha', 'go', 'phi', 'za', 'li', 'var', 'on',
  'ka', 'dar', 'me', 'sul', 'ven', 'tor', 'xi', 'bra', 'cal', 'hyr', 'pa', 'zen'];
const C = ['n', 's', 'r', 'th', 'x', 'l', 'm', 'ia', 'os', 'us', 'is', 'ar', 'el', 'um', 'a', '', 'on', 'en', 'an', 'ix', 'or', 'ek', 'ul', 'yn'];
const DESIGNATION = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta', 'Iota', 'Kappa', 'Lambda', 'Mu', 'Nu', 'Xi', 'Omicron', 'Pi', 'Rho', 'Sigma', 'Tau',
  'Upsilon', 'Phi', 'Chi', 'Psi', 'Omega', 'Prime', 'Major', 'Minor'];

/** Distinct base words (no designation). */
export const BASE_NAMES = A.length * B.length * C.length;
/** Distinct system names before a numeral is needed. */
export const NAME_SPACE = BASE_NAMES * DESIGNATION.length;

function gcd(a: number, b: number): number { while (b) { [a, b] = [b, a % b]; } return a; }
/** An invertible scramble of 0..m-1: (i * mul + add) mod m, with mul coprime to m, so no two inputs share an output. */
function scrambleParams(m: number, key: string): { mul: number; add: number } {
  let mul = (hashStr(key + '|m') % (m - 2)) + 1; while (gcd(mul, m) !== 1) mul++;
  return { mul, add: hashStr(key + '|a') % m };
}
function scramble(i: number, m: number, key: string): number {
  const { mul, add } = scrambleParams(m, key);
  // i * mul can pass 2^53 only for m above ~9e7; split the product so it stays exact either way
  const hi = Math.floor(i / 65536), lo = i % 65536;
  return ((((hi * mul) % m) * 65536 % m) + (lo * mul) % m + add) % m;
}
const base = (n: number) => { const c = n % C.length, b = Math.floor(n / C.length) % B.length, a = Math.floor(n / (C.length * B.length)); return A[a] + B[b] + C[c]; };
const round = (i: number, m: number) => { const r = Math.floor(i / m); return r ? ' ' + (r + 1) : ''; };

/** The unique name of system `id` in a galaxy of `size` systems: base word, designation, and a numeral only past the name space. */
export function uniqueSystemName(key: string, id: number): string {
  const i = id % NAME_SPACE, p = scramble(i, NAME_SPACE, key);
  return base(p % BASE_NAMES) + ' ' + DESIGNATION[Math.floor(p / BASE_NAMES)] + round(id, NAME_SPACE);
}
/** Unique base word for a sector or region (a different key per level keeps the two lists independent). */
export function uniqueBaseName(key: string, index: number): string {
  const i = index % BASE_NAMES; return base(scramble(i, BASE_NAMES, key)) + round(index, BASE_NAMES);
}

/** Modular inverse of `a` mod `m` (coprime), by the extended Euclidean algorithm. */
function modInverse(a: bigint, m: bigint): bigint {
  let [r0, r1, t0, t1] = [m, a % m, 0n, 1n];
  while (r1 !== 0n) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [t0, t1] = [t1, t0 - q * t1]; }
  return ((t0 % m) + m) % m;
}
let baseIndex: Map<string, number[]> | null = null;
/** Finds the system id whose name is `name` (case-insensitive) without generating any system: the name is a bijection of the id, so the
 *  scramble is undone. Returns null when the text is not a whole name. Costs a fixed table of base words once, never a scan of the galaxy. */
export function idOfUniqueName(key: string, name: string): number | null {
  const words = name.trim().toLowerCase().split(/\s+/);
  if (words.length < 2 || words.length > 3) return null;
  const d = DESIGNATION.findIndex(x => x.toLowerCase() === words[1]); if (d < 0) return null;
  const round = words[2] === undefined ? 0 : /^\d+$/.test(words[2]) && +words[2] >= 2 ? +words[2] - 1 : -1; if (round < 0) return null;
  if (!baseIndex) { baseIndex = new Map(); for (let n = 0; n < BASE_NAMES; n++) { const w = base(n).toLowerCase(); const a = baseIndex.get(w); if (a) a.push(n); else baseIndex.set(w, [n]); } }
  const { mul, add } = scrambleParams(NAME_SPACE, key), M = BigInt(NAME_SPACE), inv = modInverse(BigInt(mul), M);
  for (const n of baseIndex.get(words[0]) ?? []) {
    const p = BigInt(d * BASE_NAMES + n);
    const i = Number((((p - BigInt(add)) % M + M) % M) * inv % M);
    const id = i + round * NAME_SPACE;
    if (uniqueSystemName(key, id).toLowerCase() === words.join(' ')) return id;
  }
  return null;
}
