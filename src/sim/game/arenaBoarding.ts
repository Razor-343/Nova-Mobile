// Boarding in the live arena (design 8.2, ISL-59). The rules are in boarding.ts; this file finds boardable ships near the
// player, runs the approach and the docking clamp, sets off the AI's response, hands the encounter to the UI and acts
// on the outcome in the arena (the prize joins the fleet, a salvaged hull is towed off, a stripped one is left adrift).
//
// The arena calls two hooks: boardContext() from updateContext (the context button) and boardingStep() every step.
// The UI calls beginBoarding() from the context button, takeEncounter() each frame and chooseBoarding() per choice.
import type { Arena, SimShip } from './arena';
import { FACTION } from '../../content/tables';
import { P, cargoFree } from './state';
import { commitCrime } from './law';
import { trafficFaction } from './war';
import { maxFleetNow } from './fleet';
import { storyEvent } from './campaign';
import type { BoardRole } from '../../content/boarding';
import { gameDay } from '../clock';
import {
  BoardChoice, BoardContext, BoardTarget, BoardingDelta, BoardingEncounter, applyBoardingDelta, boardBlock, boardingContent, boardingStrength,
  clampBlock, resolveBoarding, startBoarding, valueOf,
} from './boarding';

/** A docking clamp closing on `ship`: `t` seconds until the hatch is cut. */
export interface Clamp { ship: SimShip; t: number; seed: number }

const clamps = new WeakMap<Arena, Clamp>();
const pending = new WeakMap<Arena, { encounter: BoardingEncounter; ship: SimShip; shown: boolean }>();
/** Ships already boarded this visit: never boardable twice. */
const boarded = new WeakSet<SimShip>();

const ROLES: readonly string[] = ['trader', 'miner', 'patrol', 'pirate'];

/** The rules' view of an arena ship. */
export function targetOf(s: SimShip): BoardTarget {
  const h = s.combat.hull, role = s.ai?.role;
  return {
    id: s.id, name: s.name, faction: s.faction, ship: s.def.id, mods: s.mods.slice(), role: role && ROLES.includes(role) ? role as BoardRole : null,
    hullFrac: s.st.hullMax > 0 ? Math.max(0, s.hull / s.st.hullMax) : 0, crewEff: h.zoneEfficiency('crew'),
    mobilityKill: h.mobilityKill, dead: s.dead || s.hull <= 0, own: s.isPlayer || s.ally,
  };
}

/** Whether `s` can be boarded at all (alive, not ours, drive or reactor down, not boarded already). */
export function boardable(s: SimShip): boolean { return !boarded.has(s) && boardBlock(targetOf(s)) === ''; }

const gapOf = (a: Arena, s: SimShip) => Math.hypot(s.x - a.player.x, s.z - a.player.z) - s.radius - a.player.radius;
const relSpeed = (a: Arena, s: SimShip) => Math.hypot(s.vx - a.player.vx, s.vz - a.player.vz);

/** The nearest boardable ship within approach range, and why the clamp cannot reach it yet ('' when it can). */
export function boardCandidate(a: Arena): { ship: SimShip; block: string } | null {
  const p = a.player; if (!p || p.dead || p.cruiseF > 0.2 || a.jumping > 0) return null;
  const range = boardingContent().tuning.approachRange;
  let best: SimShip | null = null, bg = range;
  for (const s of a.ships) {
    if (s === p || s.dead) continue;
    const g = gapOf(a, s); if (g > bg || !boardable(s)) continue;
    bg = g; best = s;
  }
  return best ? { ship: best, block: clampBlock(Math.max(0, bg), relSpeed(a, best)) } : null;
}

/** An able hostile (not crippled, not the boarded ship) close enough to stop the clamp. */
function underFire(a: Arena, except: SimShip): SimShip | null {
  const p = a.player, r = boardingContent().tuning.underFireRange;
  for (const s of a.ships) {
    if (s === p || s === except || s.dead || s.crippled || !a.hostile(p, s)) continue;
    if ((s.x - p.x) ** 2 + (s.z - p.z) ** 2 < r * r) return s;
  }
  return null;
}

/** Context-button state for boarding, or null to fall through to bodies and jumps. */
export function boardContext(a: Arena): Arena['context'] | null {
  const c = clamps.get(a);
  if (c) return { label: 'BOARDING', kind: '', hint: `Clamp locking: ${Math.max(0, c.t).toFixed(1)} s` };
  if (pending.has(a)) return { label: 'BOARDING', kind: '', hint: pending.get(a)!.ship.name };
  const cand = boardCandidate(a); if (!cand) return null;
  return cand.block ? { label: 'BOARD', kind: '', hint: cand.block } : { label: 'BOARD', kind: 'board', ship: cand.ship, hint: cand.ship.name };
}

/** The clamp in progress, if any. */
export const clampOf = (a: Arena): Clamp | null => clamps.get(a) ?? null;

/**
 * The AI's response when the clamp starts: the boarded ship's own side within aidRange turn on the player and come
 * hunting. They were already in the system, so if they get within underFireRange before the clamp locks, it lets go.
 */
function respond(a: Arena, s: SimShip): string[] {
  const tu = boardingContent().tuning, p = a.player;
  s.angry = true;
  let aid = 0;
  for (const o of a.ships) {
    if (o === s || o === p || o.dead || o.ally || o.faction !== s.faction || o.crippled || !o.ai) continue;
    if ((o.x - s.x) ** 2 + (o.z - s.z) ** 2 > tu.aidRange * tu.aidRange) continue;
    o.angry = true; o.hunt = true; o.ai.tgt = p; o.ai.state = 'attack'; aid++;
  }
  return aid ? [`${FACTION[s.faction]?.short ?? s.faction} ships are coming to the ${s.name}'s aid`] : [];
}

/**
 * The law's response when the clamp locks and the hatch is cut: boarding a lawful ship is piracy (bounty, standing) and,
 * where the system's owner keeps the law, police respond. This happens at the lock, not when the clamp starts: police
 * summoned at the start would arrive inside underFireRange before the clamp finished and break it, and a clamp broken
 * off early would still count as a crime, so each retry added another bounty.
 */
function piracy(a: Arena, s: SimShip): string[] {
  const tu = boardingContent().tuning;
  if (!FACTION[s.faction] || FACTION[s.faction].pirate) return [];
  commitCrime('boarding', s.faction, P.sys, valueOf({ ship: s.def.id, mods: s.mods }));
  const owner = trafficFaction(a.det.sys.id);
  if (!FACTION[owner] || FACTION[owner].pirate || tu.policeResponse <= 0) return [];
  a.summonPolice(owner, tu.policeResponse);
  return [`${FACTION[owner].short} police are responding to an act of piracy`];
}

/** Starts the docking clamp on the context ship. Returns the message to show ('' on success, toasted by the arena). */
export function beginBoarding(a: Arena): string {
  if (clamps.has(a) || pending.has(a)) return 'Already boarding';
  const cand = boardCandidate(a);
  if (!cand) return 'Nothing to board in range';
  if (cand.block) return cand.block;
  const foe = underFire(a, cand.ship);
  if (foe) return `Cannot board under fire: ${foe.name}`;
  clamps.set(a, { ship: cand.ship, t: boardingContent().tuning.clampSeconds, seed: a.rng.int(1, 2 ** 31 - 2) });
  a.autopilot = false; a.cruise = false;
  a.on.toast(`Docking clamp on the ${cand.ship.name}`);
  for (const m of respond(a, cand.ship)) a.on.toast(m);
  return '';
}

/** Releases a clamp in progress (the player broke away, or a fight turned up). */
export function cancelBoarding(a: Arena, why = ''): void {
  if (!clamps.delete(a)) return;
  if (why) a.on.toast(why);
}

/**
 * Arena step hook. While the clamp closes the two hulls move as one (the player's velocity is matched to the target's)
 * and it counts down; another able hostile turning up or the target dying releases it. When it locks, a lawful target
 * makes it piracy (police respond) and the encounter is opened and waits for the UI (takeEncounter).
 */
export function boardingStep(a: Arena, dt: number): void {
  const c = clamps.get(a); if (!c) return;
  const p = a.player, s = c.ship;
  if (p.dead || s.dead || !boardable(s)) { cancelBoarding(a, 'Clamp released: the target is gone'); return; }
  if (gapOf(a, s) > boardingContent().tuning.clampRange * 2) { cancelBoarding(a, 'Clamp released: you pulled away'); return; }
  const foe = underFire(a, s);
  if (foe) { cancelBoarding(a, `Clamp released: ${foe.name} is closing`); return; }
  p.vx = s.vx; p.vz = s.vz;
  c.t -= dt;
  if (c.t > 0) return;
  clamps.delete(a);
  for (const m of piracy(a, s)) a.on.toast(m);
  const local = trafficFaction(a.det.sys.id);
  pending.set(a, { encounter: startBoarding(targetOf(s), c.seed, boardingStrength(), local), ship: s, shown: false });
}

/** The encounter waiting to be shown, once (the UI opens its panel). Null when none. */
export function takeEncounter(a: Arena): BoardingEncounter | null {
  const q = pending.get(a); if (!q || q.shown) return null;
  q.shown = true; return q.encounter;
}
/** The encounter in progress (shown or not). */
export const currentEncounter = (a: Arena): BoardingEncounter | null => pending.get(a)?.encounter ?? null;

/** Player-side context for the rules. */
export const boardCtx = (): BoardContext => ({ cargoFree: cargoFree(), fleetRoom: P.fleet.length < maxFleetNow(), day: gameDay() });

/**
 * Resolves `choice` in the arena's encounter, applies it to the player and, when the encounter ends, to the ship.
 * Returns the step's delta and the encounter after it (null when there was none).
 */
export function chooseBoarding(a: Arena, choice: BoardChoice): { encounter: BoardingEncounter; delta: BoardingDelta; error: string } | null {
  const q = pending.get(a); if (!q) return null;
  const res = resolveBoarding(q.encounter, choice, boardCtx());
  if (res.error) return res;
  q.encounter = res.encounter;
  const d = res.delta, p = a.player;
  const got = applyBoardingDelta(d, res.encounter);
  d.cargo = got.cargo; // what fitted in the hold
  if (d.hull > 0) { p.hull = Math.max(1, p.hull - d.hull * p.st.hullMax); P.hull = p.hull; }
  if (res.encounter.step === 'done') finish(a, q.ship, res.encounter, got.prize !== null);
  return res;
}

/** Ends the encounter: the ship's fate in the arena, and the campaign's 'boarded' objective. */
function finish(a: Arena, s: SimShip, e: BoardingEncounter, prized: boolean): void {
  pending.delete(a);
  const fate = e.total.ship;
  if (fate === null) return; // left without boarding: still crippled, still boardable
  boarded.add(s);
  if (s.story?.role === 'board' && s.story.mission && !s.story.done) { s.story.done = true; for (const m of storyEvent(s.story.mission, 'boarded')) a.on.toast(m); }
  if (fate === 'captured' || fate === 'salvaged') {
    if (a.target === s) a.target = null;
    s.dead = true; // the arena drops it from the next step; no kill: nothing exploded
    a.flash(s.x, s.z, 0x9fd0ff, s.radius * 4, 0.6);
    if (fate === 'captured' && prized) a.syncWingmen();
  } else { s.angry = false; s.hunt = false; s.ai = null; } // stripped and adrift: a dead hulk
}

