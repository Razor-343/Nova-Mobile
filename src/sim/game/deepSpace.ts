// Deep-space sites (ISL-64, Addendum C3): the things between the stars. Comets and the Oort cloud near each star, rogue planets,
// brown dwarfs, relay beacons on busy routes, derelict arks, Antecedent relics, pirate hideouts and strange signals. They are fixed
// objects in space, generated from the galaxy seed at densities per square light-year (content/data/interstellar.ts CONTACTS), so
// the same site is there whichever way a ship crosses it. Sensors (ISL-62's profile) decide which a ship sees. Pure and
// deterministic: nothing here is saved.
//
// Multiplayer-readiness (D5): world content from the seed; stable structural ids (`ds:cx:cy:k`, `oort:sys:k`, `bc:a:b:k`).
import { RNG, TAU, hashStr } from '../../core/util';
import { GALAXY_SEED } from '../../content/tables';
import { BEACON, CONTACT, CONTACTS, DEEP_SENSE, LY, type ContactKind } from '../../content/data/interstellar';
import { sensorProfile, passiveRange, type SensorProfile } from './sensors';
import { CHANNELS } from '../../content/data/sensors';
import { galaxy, type Sys } from './galaxy';
import { darkSystem, isDarkId } from './darkSystems';
import { galaxySize } from './galaxyScale';

export interface DeepSite { id: string; kind: ContactKind; name: string; x: number; y: number; seed: number; }
/** A site near a route: `along` is the distance along it (ly), `off` how far from the track (ly). */
export interface RouteSite { site: DeepSite; along: number; off: number; }

/** Side of one site cell, ly. */
export const DEEP_CELL_LY = 4;
const CELL = DEEP_CELL_LY / LY.perUnit;
/** Kinds drawn from the cell grid (beacons are laid on routes, comets near stars also come from the Oort cloud). */
const GRID_KINDS = CONTACTS.filter(c => c.density > 0);

const poisson = (r: RNG, lam: number): number => { const L = Math.exp(-lam); let k = 0, p = 1; do { k++; p *= r.next(); } while (p > L && k < 40); return k - 1; };
const name = (r: RNG, kind: ContactKind): string => `${r.pick(CONTACT[kind].names)} ${String.fromCharCode(65 + r.int(0, 25))}${r.int(1, 99)}`;

const cells = new Map<string, DeepSite[]>();
let cellsFor = '';
/** The sites of one 4 ly cell. A function of (seed, galaxy size, cell). */
export function cellSites(cx: number, cy: number): DeepSite[] {
  const tag = `${galaxySize()}`; if (tag !== cellsFor) { cells.clear(); cellsFor = tag; }
  const key = `${cx}|${cy}`, hit = cells.get(key); if (hit) return hit;
  const r = new RNG(`${GALAXY_SEED}|${tag}|deep|${cx}|${cy}`), out: DeepSite[] = [];
  let k = 0;
  for (const def of GRID_KINDS) for (let i = poisson(r, def.density * DEEP_CELL_LY * DEEP_CELL_LY); i > 0; i--, k++) {
    out.push({ id: `ds:${cx}:${cy}:${k}`, kind: def.kind, name: name(r, def.kind), x: (cx + r.next()) * CELL, y: (cy + r.next()) * CELL, seed: r.int(1, 2 ** 30) });
  }
  cells.set(key, out); if (cells.size > 2000) cells.delete(cells.keys().next().value!);
  return out;
}

/** The Oort cloud of a system: comets inside the gravitational edge, at seeded bearings and distances. */
export function oortSites(sys: Sys): DeepSite[] {
  const r = new RNG(`${GALAXY_SEED}|oort|${sys.id}|${sys.seed}`), out: DeepSite[] = [];
  for (let k = 0; k < 3; k++) {
    const a = r.range(0, TAU), d = (0.35 + (DEEP_SENSE.oortLy - 0.35) * Math.sqrt(r.next())) / LY.perUnit;
    out.push({ id: `oort:${sys.id}:${k}`, kind: 'comet', name: `${sys.name} Oort comet ${k + 1}`, x: sys.x + Math.cos(a) * d, y: sys.y + Math.sin(a) * d, seed: r.int(1, 2 ** 30) });
  }
  return out;
}

const inhabited = (s: Sys | undefined) => !!s && s.faction !== 'none';
/** Relay beacons on a well-used route (both ends inhabited): one every BEACON.spacingLy, clear of the ends. */
export function beaconsBetween(a: Sys, b: Sys): DeepSite[] {
  if (!inhabited(a) || !inhabited(b)) return [];
  const [lo, hi] = a.id < b.id ? [a, b] : [b, a];
  const d = Math.hypot(hi.x - lo.x, hi.y - lo.y) * LY.perUnit, out: DeepSite[] = [];
  const room = d - 2 * BEACON.endClearLy; if (room <= 0) return out;
  const n = Math.max(0, Math.floor(room / BEACON.spacingLy) + 1);
  const r = new RNG(`${GALAXY_SEED}|beacon|${lo.id}|${hi.id}`);
  for (let k = 0; k < n; k++) {
    const f = (BEACON.endClearLy + (n === 1 ? room / 2 : room * k / (n - 1))) / d, off = r.range(-0.15, 0.15) / LY.perUnit;
    const nx = -(hi.y - lo.y), ny = hi.x - lo.x, nl = Math.hypot(nx, ny) || 1;
    out.push({ id: `bc:${lo.id}:${hi.id}:${k}`, kind: 'beacon', name: `${r.pick(CONTACT.beacon.names)} ${lo.name}-${hi.name} ${k + 1}`,
      x: lo.x + (hi.x - lo.x) * f + nx / nl * off, y: lo.y + (hi.y - lo.y) * f + ny / nl * off, seed: r.int(1, 2 ** 30) });
  }
  return out;
}

const sysOf = (id: number): Sys | undefined => (isDarkId(id) ? darkSystem(id) : galaxy()[id]);
/** A site by id, or null when the id does not name one that exists. */
export function siteById(id: string): DeepSite | null {
  const p = id.split(':');
  if (p[0] === 'ds' && p.length === 4) { const cx = +p[1], cy = +p[2], k = +p[3]; if (![cx, cy, k].every(Number.isInteger)) return null; return cellSites(cx, cy).find(s => s.id === id) ?? null; }
  if (p[0] === 'oort' && p.length === 3) { const s = sysOf(+p[1]); return s ? oortSites(s).find(o => o.id === id) ?? null : null; }
  if (p[0] === 'bc' && p.length === 4) { const a = sysOf(+p[1]), b = sysOf(+p[2]); return a && b ? beaconsBetween(a, b).find(o => o.id === id) ?? null : null; }
  return null;
}

/** Sites within `halfWidthLy` of the straight track a -> b (map units in, ly out), nearest the start first. Endpoint systems contribute their Oort clouds, and the two ends' route beacons. */
export function sitesAlong(a: { x: number; y: number; sys?: Sys }, b: { x: number; y: number; sys?: Sys }, halfWidthLy = DEEP_SENSE.corridorLy / 2): RouteSite[] {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy); if (len < 1e-9) return [];
  const ux = dx / len, uy = dy / len, seen = new Set<string>(), pool: DeepSite[] = [];
  const add = (s: DeepSite) => { if (!seen.has(s.id)) { seen.add(s.id); pool.push(s); } };
  const steps = Math.max(1, Math.ceil(len * LY.perUnit));
  for (let i = 0; i <= steps; i++) {
    const x = a.x + dx * i / steps, y = a.y + dy * i / steps, cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const s of cellSites(cx + u, cy + v)) add(s);
  }
  for (const e of [a.sys, b.sys]) if (e) for (const s of oortSites(e)) add(s);
  if (a.sys && b.sys) for (const s of beaconsBetween(a.sys, b.sys)) add(s);
  const out: RouteSite[] = [];
  for (const s of pool) {
    const rx = s.x - a.x, ry = s.y - a.y, along = (rx * ux + ry * uy) * LY.perUnit, off = Math.abs(rx * uy - ry * ux) * LY.perUnit;
    if (along > 0.05 && along < len * LY.perUnit - 0.05 && off <= halfWidthLy) out.push({ site: s, along, off });
  }
  return out.sort((p, q) => p.along - q.along || (p.site.id < q.site.id ? -1 : 1));
}

/**
 * How far (ly) a ship's sensors reach a contact of this kind. Built on ISL-62's profile: passive heat and signals, and (through the
 * ping channels the fit opens) radar, magnetic and gamma. A bare hull holds a signature-1 contact at DEEP_SENSE.baseLy; telescopes, signals
 * arrays, a survey scanner, a magnetometer or a gamma spectrometer lengthen it on their channel; hard contacts shorten it.
 */
export function reachLy(p: SensorProfile, kind: ContactKind): number {
  const s = CONTACT[kind].sig, ping = 0.35;
  const g = Math.max(
    passiveRange(p, 'ir', s.heat) / CHANNELS.ir.passive,
    passiveRange(p, 'emission', s.emission) / CHANNELS.emission.passive,
    p.ch.radar.active * p.scan * Math.pow(Math.max(0, s.radar), CHANNELS.radar.exp) * ping,
    p.ch.mag.active * Math.pow(Math.max(0, s.metal), CHANNELS.mag.exp) * ping,
    p.ch.gamma.active * Math.pow(Math.max(0, s.rad), CHANNELS.gamma.exp) * ping,
  );
  return DEEP_SENSE.baseLy * g / CONTACT[kind].hard;
}
/** Whether a ship fitted `mods` with scan strength `scan` sees a site that passes `off` ly from its track. */
export function detects(mods: readonly string[], scan: number, kind: ContactKind, off: number): boolean { return reachLy(sensorProfile(mods, scan), kind) >= off; }
/** A seed for a site-independent random choice. */
export const siteSeed = (id: string): number => hashStr(`site|${GALAXY_SEED}|${id}`);
