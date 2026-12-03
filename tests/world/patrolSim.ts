// Headless encounter harness for ISL-70: a stock starter ship flown by a simple scripted pilot in a real Arena.
import { newPlayer, P } from '../../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS, SimShip } from '../../src/sim/game/arena';
import { galaxy } from '../../src/sim/game/galaxy';
import { FACTION } from '../../src/content/tables';
import { coverageOf, bandOf, CoverageBand, BAND_INDEX } from '../../src/sim/game/patrol';
import { combatStrength, pirateGrade } from '../../src/sim/game/ai';
import { SHIP } from '../../src/content/tables';
import { SIM_DT } from '../../src/sim/units';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

/** First `n` systems of a band that have at least one lane (and a station-free, non-pirate-held neighbourhood is not needed). */
export function systemsOfBand(band: CoverageBand, n: number): number[] {
  return galaxy().filter(s => bandOf(coverageOf(s.id)) === band && s.links.length).slice(0, n).map(s => s.id);
}

export function freshArena(sys: number, seed: number, from = 0): Arena {
  newPlayer('Tester', 0); P.clock = 1000 + seed * 977; P.pos = null; P.sys = sys; P.routeTo = galaxy()[sys].links[0];
  const a = new Arena(DEFAULT_BUDGETS); a.load(sys, from); return a;
}

const ang = (a: SimShip, b: { x: number; z: number }) => Math.atan2(b.z - a.z, b.x - a.x);
const hostiles = (a: Arena) => a.ships.filter(s => !s.isPlayer && !s.dead && a.hostile(a.player, s));

const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
/**
 * The brawler pilot: stands its ground, keeps the nose on the nearest hostile with the turn keys, guns firing, and
 * never wastes a burn. A deliberately plain pilot: the test fixes it so only the encounter varies.
 */
export function installBrawler(a: Arena): void {
  const A = a as any, orig = A.updatePlayer.bind(a);
  A.updatePlayer = (dt: number) => {
    const p = a.player, hs = hostiles(a), inp = a.input; inp.jmag = 0; inp.up = false;
    if (hs.length && a.jumping <= 0) {
      const t = hs.reduce((m, s) => (s.x - p.x) ** 2 + (s.z - p.z) ** 2 < (m.x - p.x) ** 2 + (m.z - p.z) ** 2 ? s : m);
      a.target = t; inp.touchAim = true; // a player with the touch aim assist: fixed guns follow the lead solution
      const lead = a.leadPoint(), err = wrap(ang(p, lead ?? t) - p.rot - p.body.angVel * 0.3);
      inp.left = err < -0.01; inp.right = err > 0.01; inp.fire = true;
    } else { inp.left = inp.right = inp.fire = false; }
    orig(dt);
  };
}
/**
 * Scripted runner: away from the pack at full burn, and into cruise as soon as the pack is far enough to allow it. ISL-145: jumps
 * only happen at gates (far out past the habitable zone), so breaking contact on the cruise drive is how a ship escapes an ambush.
 */
function flee(a: Arena): void {
  const p = a.player, hs = hostiles(a); const inp = a.input; inp.fire = false; inp.up = false; inp.left = inp.right = false;
  if (!hs.length) { inp.jmag = 0; return; }
  let cx = 0, cz = 0; for (const s of hs) { cx += s.x; cz += s.z; } cx /= hs.length; cz /= hs.length;
  const th = ang(p, { x: cx, z: cz }) + Math.PI; inp.jx = Math.cos(th); inp.jy = Math.sin(th); inp.jmag = 1;
  if (!a.hostileNear(2200)) a.cruise = true;
}

export type Outcome = 'win' | 'loss' | 'timeout' | 'escaped';

/** One stock starter against `n` pirates dropped 2600 gu away (what an ambush does), spawned through the arena's own grading. */
export function duel(sys: number, seed: number, n: number | 'graded', mode: 'fight' | 'flee', maxS = 120, range = 2600): { outcome: Outcome; pirates: string[]; t: number; php: number; hp: number } {
  const a = freshArena(sys, seed); a.ambient = false;
  for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.step(SIM_DT);
  const p = a.player, base = a.rng.range(0, 6.283), pirates: SimShip[] = [];
  const count = n === 'graded' ? pirateGrade(combatStrength(SHIP[P.ship], P.mods), BAND_INDEX[bandOf(coverageOf(sys))]).group : n;
  for (let i = 0; i < count; i++) pirates.push(a.spawn('pirate', 'redwake', p.x + Math.cos(base + i * 0.3) * range, p.z + Math.sin(base + i * 0.3) * range));
  for (const q of pirates) q.hunt = true; // an ambush has found you: every pirate commits
  const names = pirates.map(s => `${s.def.name}:${s.mods.length}`);
  const start = P.sys; if (mode === 'fight') installBrawler(a);
  for (let i = 0; i < maxS / SIM_DT; i++) {
    if (mode === 'flee' && i % 6 === 0) flee(a);
    a.step(SIM_DT);
    const r = (outcome: Outcome) => ({ outcome, pirates: names, t: i * SIM_DT, php: Math.round(p.hull), hp: Math.round(pirates.reduce((n, s) => n + Math.max(0, s.hull), 0)) });
    if (p.hull <= 0 || p.dead) return r('loss');
    if (P.sys !== start || (mode === 'flee' && p.cruiseF > 0.9 && !a.hostileNear(2200))) return r('escaped');   // jumped out, or broke contact in cruise
    if (mode === 'fight' && !pirates.some(s => !s.dead && s.ai!.state !== 'flee' && s.ai!.state !== 'leave')) return r('win'); // dead or driven off
  }
  return { outcome: 'timeout', pirates: names, t: maxS, php: Math.round(p.hull), hp: Math.round(pirates.reduce((n, s) => n + Math.max(0, s.hull), 0)) };
}

/** Non-pirate systems of a band (pirate-held space keeps its own, fixed pirate presence and is tested separately). */
export function openSystemsOfBand(band: CoverageBand, n: number): number[] {
  return galaxy().filter(s => bandOf(coverageOf(s.id)) === band && s.links.length && !FACTION[s.faction]?.pirate).slice(0, n).map(s => s.id);
}

export interface FlightLog { preplaced: number; nearArrival: number; ambushes: number[]; ambushShips: number }
/**
 * Jump into `sys`, count the pirates already there (and how many sit within `clearance` of the arrival point), then fly
 * (parked) for `minutes`, removing every pirate so each ambush roll is counted on its own.
 */
export function flyIn(sys: number, seed: number, minutes: number, clearance: number): FlightLog {
  const a = freshArena(sys, seed, galaxy()[sys].links[0]); const p = a.player; P.hull = 1e9; p.hull = 1e9; p.st.hullMax = 1e9;
  const pirates = () => a.ships.filter(s => !s.isPlayer && !s.dead && s.ai?.role === 'pirate');
  const log: FlightLog = { preplaced: pirates().length, nearArrival: pirates().filter(s => Math.hypot(s.x - p.x, s.z - p.z) < clearance).length, ambushes: [], ambushShips: 0 };
  for (const s of pirates()) s.dead = true;
  // The ambient spawner is driven directly in 1 s ticks: this is the code the encounter curve lives in, without paying for physics.
  let t = 0; a.on.toast = (m: string) => { if (m.startsWith('Contacts dropping out')) log.ambushes.push(t); };
  for (t = 1; t <= minutes * 60; t++) {
    (a as any).spawnTick(1);
    const ps = pirates(); log.ambushShips += ps.length; for (const s of ps) s.dead = true;
  }
  return log;
}

/** Time to kill between two AI-flown hulls of the same class (one pirate, one lawful patrol) in a low-sec system: the first death, in seconds. */
export function aiTtk(hull: string, seed: number, maxS = 300): { t: number; dead: 'pirate' | 'patrol' | null } {
  const sys = systemsOfBand('frontier', 1)[0], a = freshArena(sys, seed); a.ambient = false;
  for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.step(SIM_DT);
  const p = a.player; p.x = 1e5; p.z = 1e5; // the player is parked well out of the fight
  const pir = a.spawn('pirate', 'redwake', 0, 0, SHIP[hull]), pat = a.spawn('patrol', 'concord', 600, 0, SHIP[hull]);
  pir.hunt = true; P.hull = 1e9; p.hull = 1e9;
  for (let i = 0; i < maxS / SIM_DT; i++) {
    a.step(SIM_DT);
    if (pir.dead || pir.hull <= 0) return { t: i * SIM_DT, dead: 'pirate' };
    if (pat.dead || pat.hull <= 0) return { t: i * SIM_DT, dead: 'patrol' };
  }
  return { t: maxS, dead: null };
}
