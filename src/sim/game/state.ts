// Player state, derived ship statistics, persistence.
import { Layout, layoutOf, setLayout } from './layout';
import { setFormed } from './formation';
import { FACTIONS, FACTION, MODULE, SHIP, ShipDef, ModuleDef, Slot, autoFit, COMMODITY } from '../../content/tables';
import { clamp, RNG, hashStr } from '../../core/util';
import { galaxy } from './galaxy';
import { noteCodex } from './codex';
import { bus } from '../../core/events';
import type { SkillTrack, RepTier } from '../../content/data/progression';
import { emptyXp, noteRepChange, perkFx, hullAccess, repUnlocks, addXp } from '../progression';
import { XP } from '../../content/data/progression';
import { LivingState, livingDefaults } from './living';
import { syncWorld } from './worldTick';
import { StoryState, storyDefaults, repCeiling } from './storyState';
import { startCodex } from './storyContent';
import { ClockState, bindClock, newClock, gameDay } from '../clock';
import { AssetsState, assetsDefaults, crewFx, FLAGSHIP } from './holdings';
import { BasesState, basesDefaults } from './baseTypes';
import type { GatesState } from './gateTypes';
import { JobsState, jobsDefaults } from '../jobs';
import type { SurveyState, Trip } from './interstellar';
import type { GenStep, ArcState } from '../../content/gen/missions';

/** A procedurally generated contract's objective state (ISL-144, src/content/gen/missions.ts). `type: 'gen'`; the top-level destSys,
 *  destSite, bodyId, cargo, pax and target fields mirror the current step so the board, markers and arena read them as before. */
export interface GenInfo {
  a: string; c: string[]; tw: string; at: number; steps: GenStep[]; patron: string; role: string;
  trk: SkillTrack; fx: 'deliveryPay' | 'paxPay' | 'bounty' | 'miningPay' | 'surveyPay'; arc?: { id: string; th: string; n: number; of: number };
}
export interface Mission {
  id: string; type: 'delivery' | 'passenger' | 'bounty' | 'mining' | 'survey' | 'smuggle' | 'gen';
  /** Generated contracts only. */
  gen?: GenInfo;
  title: string; desc: string; faction: string; reward: number; deadline: number;
  destSite?: string; destSys: number; destName: string;
  cargo?: { id: string; qty: number }; pax?: number;
  targetName?: string; targetShip?: string; bodyId?: string; done?: boolean;
  /** Pilot rank needed to accept, on top of the mission type's gate (content/data/progression.ts MISSION_RANK). */
  minRank?: number;
  /** Faction contract: only offered, and only accepted, at this standing with `faction` or better. */
  exclusive?: RepTier;
  /** Faction-war contract (design 8.4): completing it moves `faction`'s control in system `sys` by `amount` (see war.ts). */
  war?: { sys: number; faction: string; amount: number };
}

/** The player's effect on the seeded galaxy (design 3.5). Small by construction: only changes are stored. */
export interface GalaxyDiff {
  owner: Record<string, string>;      // system id -> faction that now holds it
  strength: Record<string, number>;   // `${sysId}|${faction}` -> control 0..100 (see living.controlKey)
  destroyed: string[];                // ids of stations that no longer exist
  outposts: { sys: number; body: string; kind: string }[];
  /** Patrol-coverage drift per system in points (ISL-197, see patrol.ts); optional, absent on saves from before it. */
  patrol?: Record<string, number>;
}
export const emptyDiff = (): GalaxyDiff => ({ owner: {}, strength: {}, destroyed: [], outposts: [] });

/** First-hour tutorial progress (design 7.1). Pure data; the state machine that drives it lives in src/ui/tutorial. */
export interface TutProgress {
  /** Current step id ('done' once the sandbox is open). */ step: string;
  skipped: boolean; /** contextual first-time tips enabled */ tips: boolean; /** tip ids already shown */ seen: string[];
  mentor: { name: string; sys: number; site: string; seed: number } | null;
  /** id of the first delivery contract */ first: string | null;
  /** the three introductory contracts still on offer */ intro: Mission[];
  /** id of the intro contract the player took */ picked: string | null;
  /** the player's own ship, held while a loaner is flown */ loan: { ship: string; mods: string[]; missionId: string } | null;
}
export const newTut = (skipped = false): TutProgress => ({ step: skipped ? 'done' : 'steer', skipped, tips: true, seen: [], mentor: null, first: null, intro: [], picked: null, loan: null });

/** The save payload. Includes the M4 living-galaxy fields (ISL-25, src/sim/game/living.ts). */
export interface Player extends LivingState {
  v: number; name: string; credits: number; ship: string; mods: string[];
  cargo: Record<string, number>; hull: number; fuel: number; sys: number;
  rep: Record<string, number>; missions: Mission[]; visited: number[];
  /** Generated-mission arcs in progress (ISL-144, save v13): at most ARC_LIMITS.maxActive small records. */
  arcs: ArcState[];
  scanned: Record<string, number>; data: number; clock: number; kills: number;
  pos: { x: number; z: number } | null; routeTo: number | null;
  depleted: Record<string, number>; looted: Record<string, number>; taken: Record<string, number>;
  log: string[]; rescues: number; diff: GalaxyDiff; tut: TutProgress;
  /** Galaxy size chosen at new game (Addendum A1): 600, 2000 or 10000. Absent means the original 180 systems. Optional, so it needs no save-version bump. */
  galaxySize?: number;
  /** Save v5 (progression): XP per skill track; pilot rank is derived from the sum (sim/progression.ts). */
  xp: Record<SkillTrack, number>;
  /** Save v5: average price paid per tonne of cargo held, by commodity, so a sale's profit can earn trade XP. */
  paid: Record<string, number>;
  /** Save v7 (ISL-50): campaign, codex, rivals and event-chain progress (storyState.ts). */
  story: StoryState;
  /** Save v8 (ISL-55): station storage, owned ships and crews (sim/game/assets.ts). */
  assets: AssetsState;
  /** Save v10 (ISL-27): player outposts and stations (sim/game/bases.ts). */
  bases: BasesState;
  /** ISL-63 (optional, no version bump): 'real' for games started on the real star-system layout; absent = legacy layout. */
  layout?: 'real';
  /** Save v15 (ISL-145): true for games started on the formed galaxy (formation.ts); saves migrated from v14 and before keep their unformed stars. */
  formed: boolean;
  /** ISL-63, real layout only: id of the body `pos` is measured from (orbits move bodies while docked, so `pos` is relative). */
  frame?: string;
  /** Save v11 (ISL-66): industry jobs, fabricated items and unlocked recipes (sim/game/jobs.ts). */
  jobs: JobsState;
  /** Save v9 (ISL-65): the galaxy clock anchor. Replaces the old day counter; the day is gameDay() (sim/clock.ts). */
  gclock: ClockState;
  /** ISL-64 (optional, no version bump): the interstellar trip under way, if any (sim/game/interstellar.ts). */
  trip?: Trip;
  /** ISL-64: adrift at this deep-space site (not in any system). `sys` is then the last system visited. */
  deep?: { id: string };
  /** ISL-64: deep-space sites found, probes and charted dark systems. */
  survey?: SurveyState;
  /** ISL-67 (optional, no version bump): player-built gateways, kept in their own world section (sim/game/gateways.ts). */
  gates?: GatesState;
  /** Save v12 (ISL-142): true once the developer cheat menu has changed this game; the HUD shows a DEV tag. Absent = never. */
  dev?: boolean;
}

export interface Stats {
  hullMax: number; shieldMax: number; regen: number; resist: number; ecap: number; eregen: number;
  accel: number; turn: number; speed: number; cargo: number; fuelMax: number; mass: number; powerFree: number;
  scan: number; scoop: number; tractor: number; refine: number; cabins: number; heat: number; repair: number;
  stealth: number; probes: number; salvage: number; drill: number; grav: number; pd: number; jump: number; cruise: number;
  /** Long-haul parts (ISL-64): acceleration (g), top speed (fraction of c), fuel per ship-year of thrust, braking-fuel saving, cryosleep berths, life-support person-years. */
  lhAccel: number; lhBeta: number; lhFlow: number; lhBrake: number; lhCryo: number; lhLife: number;
}

export function computeStats(def: ShipDef, mods: string[], cargoMass = 0): Stats {
  const sum: Record<string, number> = {};
  let mass = 0, power = def.power;
  for (const id of mods) {
    const m = MODULE[id]; if (!m) continue;
    mass += m.mass; power += m.power;
    for (const k in m.s) sum[k] = (sum[k] || 0) + m.s[k];
  }
  const g = (k: string) => sum[k] || 0;
  const massF = def.mass / (def.mass + mass * 0.45 + cargoMass * 0.12);
  return {
    hullMax: def.hull + g('hull'), shieldMax: g('shield'), regen: g('regen'), resist: Math.min(0.6, g('resist')),
    ecap: 60 + def.size * 60 + g('ecap'), eregen: 8 + def.size * 6 + g('eregen'),
    accel: def.accel * (1 + g('thrust')) * massF, turn: def.turn * (1 + g('turn')) * (0.6 + 0.4 * massF), speed: def.speed * (1 + g('speed')),
    cargo: def.cargo + g('cargo'), fuelMax: def.fuel + g('fuel'), mass: def.mass + mass, powerFree: power,
    scan: g('scan'), scoop: g('scoop'), tractor: 70 + g('tractor'), refine: sum.refine === undefined ? -1 : g('refine'), cabins: g('cabins'), heat: g('heat'),
    repair: g('repair'), stealth: Math.min(0.9, g('stealth')), probes: g('probes'), salvage: g('salvage'), drill: g('drill'), grav: g('grav'),
    pd: g('pd'), jump: Math.min(0.7, g('jump')), cruise: g('cruise'),
    lhAccel: g('lhAccel') * massF, lhBeta: g('lhBeta'), lhFlow: g('lhFlow'), lhBrake: Math.min(0.8, g('lhBrake')), lhCryo: g('lhCryo'), lhLife: g('lhLife'),
  };
}

export function slotsUsed(mods: string[]): Record<Slot, number> {
  const u: Record<Slot, number> = { W: 0, T: 0, D: 0, C: 0, U: 0 };
  for (const id of mods) { const m = MODULE[id]; if (m) u[m.slot]++; }
  return u;
}

/** Returns '' if the module can be installed, otherwise the reason it cannot. */
export function installBlock(def: ShipDef, mods: string[], m: ModuleDef): string {
  if (m.size > def.size) return `Needs a size ${m.size} hull`;
  if (slotsUsed(mods)[m.slot] >= def.slots[m.slot]) return 'No free slot';
  if (computeStats(def, mods).powerFree + m.power < 0) return 'Not enough power';
  return '';
}

export let P: Player;
export function setPlayer(p: Player) { P = p; setLayout(layoutOf(p)); setFormed(p.formed !== false); bindClock(p.gclock ?? (p.gclock = newClock())); }

/** A fresh pilot. `layout` 'real' starts a game on the real star-system layout (ISL-63; the game's New Game does this). */
export function newPlayer(name: string, startSys: number, layout: Layout = 'legacy'): Player {
  setLayout(layout); setFormed(true);
  const def = SHIP.skiff;
  const mods = ['reactor1', 'pulse1', 'shield1', 'thruster1', 'cargo1', 'scanner1'];
  P = {
    v: SAVE_VERSION, name: cleanName(name), credits: 6000, ship: def.id, mods, cargo: {}, hull: def.hull, fuel: def.fuel, sys: startSys,
    rep: Object.fromEntries(FACTIONS.map(f => [f.id, f.startRep])), missions: [], arcs: [], visited: [startSys], scanned: {}, data: 0,
    clock: 0, kills: 0, pos: null, routeTo: null, depleted: {}, looted: {}, taken: {}, log: [], rescues: 0, diff: emptyDiff(), tut: newTut(true),
    xp: emptyXp(), paid: {}, ...livingDefaults(1), story: storyDefaults(), assets: assetsDefaults(1), gclock: newClock(), bases: basesDefaults(1), jobs: jobsDefaults(), formed: true,
  };
  bindClock(P.gclock);
  P.story.codex = startCodex();
  if (layout === 'real') P.layout = 'real';
  void autoFit;
  return P;
}

/** Version of the Player payload. Bump together with a new entry in src/save/migrate.ts. */
export const SAVE_VERSION = 15;

/** Player names are shown in HTML and toasts: strip markup characters and control codes. */
export function cleanName(n: unknown): string {
  const s = typeof n === 'string' ? n.replace(/[<>&"'`\u0000-\u001f]/g, '').trim().slice(0, 18) : '';
  return s || 'Pilot';
}

/** The flown ship's stats with its crew's effects applied (pilots sharpen turn and thrust, engineers speed repair and lift energy regeneration). */
export function stats(): Stats {
  const st = computeStats(SHIP[P.ship], P.mods, cargoUsed());
  const fx = flagCrewFx();
  if (fx.turn !== 1 || fx.thrust !== 1 || fx.repair !== 1) { st.turn *= fx.turn; st.accel *= fx.thrust; st.repair *= fx.repair; }
  if (fx.power) st.eregen *= 1 + fx.power; // engineers coax more out of the reactor
  return st;
}
/** Effects of the crew aboard the ship being flown. */
export const flagCrewFx = () => crewFx(P.assets?.crew.filter(c => c.ship === FLAGSHIP) ?? []);
export function cargoUsed(): number {
  let n = 0;
  for (const k in P.cargo) n += P.cargo[k];
  // Mining contracts are filled from the hold itself, so their tonnage is not extra cargo.
  for (const m of P.missions) if (m.cargo && !m.done && m.type !== 'mining') n += m.cargo.qty;
  return n;
}
export function cargoFree(): number { return computeStats(SHIP[P.ship], P.mods).cargo - cargoUsed(); }
/** Adds up to `qty` t. `unitCost` (default: the base price) feeds the held cargo's average price paid, for trade XP on sale. */
export function addCargo(id: string, qty: number, unitCost = COMMODITY[id]?.base ?? 0): number {
  const n = Math.max(0, Math.min(qty, cargoFree()));
  if (n > 0) {
    const held = P.cargo[id] || 0, basis = P.paid[id] ?? COMMODITY[id]?.base ?? 0;
    P.paid[id] = (basis * held + unitCost * n) / (held + n);
    P.cargo[id] = held + n; bus.emit('cargoChanged', {});
  }
  return n;
}
export function removeCargo(id: string, qty: number) {
  P.cargo[id] = (P.cargo[id] || 0) - qty;
  if (P.cargo[id] <= 0) { delete P.cargo[id]; delete P.paid[id]; }
  bus.emit('cargoChanged', {});
}

/** Changes the player's credits and announces it. Every credit movement should go through here. */
export function addCredits(delta: number) {
  if (!delta) return;
  P.credits += delta;
  bus.emit('creditsChanged', { delta });
}
export function paxUsed(): number { return P.missions.reduce((n, m) => n + (m.pax && !m.done ? m.pax : 0), 0); }
export function hasIllegal(): number {
  let n = 0; for (const k in P.cargo) if (COMMODITY[k]?.illegal) n += P.cargo[k];
  for (const m of P.missions) if (m.type === 'smuggle' && m.cargo) n += m.cargo.qty;
  return n;
}

export function rep(f: string): number { return P.rep[f] ?? 0; }
export function adjustRep(f: string, d: number) {
  if (!FACTION[f]) return;
  const before = P.rep[f] ?? 0;
  P.rep[f] = Math.min(clamp(before + d, -100, 100), repCeiling(P.story, f));
  bus.emit('repChanged', { faction: f, delta: d }); noteRepChange(f, before, P.rep[f]);
  // Hurting a faction pleases its enemies a little, and the reverse.
  for (const e of FACTION[f].enemies) if (FACTION[e] && !FACTION[e].pirate) {
    const b = P.rep[e] ?? 0; P.rep[e] = Math.min(clamp(b - d * 0.25, -100, 100), repCeiling(P.story, e)); bus.emit('repChanged', { faction: e, delta: -d * 0.25 }); noteRepChange(e, b, P.rep[e]);
  }
}
/** Pulls every standing down to its story ceiling (storyState.repCeiling), announcing each change. No knock-on to enemies. */
export function applyRepCeilings() {
  for (const f in P.rep) {
    const cap = repCeiling(P.story, f), before = P.rep[f];
    if (before > cap) { P.rep[f] = cap; bus.emit('repChanged', { faction: f, delta: cap - before }); noteRepChange(f, before, cap); }
  }
}
export function repLabel(v: number): string {
  return v <= -60 ? 'Kill on sight' : v <= -30 ? 'Hostile' : v < -5 ? 'Distrusted' : v < 15 ? 'Neutral' : v < 40 ? 'Friendly' : v < 75 ? 'Trusted' : 'Honoured';
}
export function logLine(s: string) { P.log.unshift(`Day ${gameDay()}: ${s}`); if (P.log.length > 40) P.log.length = 40; }

/** Resale value of the current ship and fittings. */
export function shipValue(): number {
  return Math.round(SHIP[P.ship].cost * 0.7 + P.mods.reduce((n, m) => n + MODULE[m].cost * 0.6, 0));
}

// ------------------------------------------------------------------ shipyard

/** Faction that holds the player's current system ('none' when unclaimed), after the player's changes to the galaxy. */
export function localFaction(): string { return P.diff.owner[String(P.sys)] ?? galaxy()[P.sys]?.faction ?? 'none'; }
/** Price multiplier the local faction's reputation tier puts on hulls and modules (1 outside faction space). */
export function localPriceMul(): number { const f = localFaction(); return FACTION[f] ? repUnlocks(rep(f)).priceMul : 1; }

/** Price to move into `d` with its standard fit, net of the trade-in value of the current ship. Reputation discounts the new ship, not the trade-in. */
export function shipQuote(d: ShipDef, tech: number): { mods: string[]; net: number } {
  const mods = autoFit(d, tech, hashStr(d.id));
  const fit = mods.reduce((n, m) => n + MODULE[m].cost, 0);
  return { mods, net: Math.round((d.cost + fit) * localPriceMul()) - shipValue() };
}

/** Buys `id` if allowed. Hull and fuel carry over proportionally: a purchase is not a free repair or refuel. */
export function buyShip(id: string, tech: number): { ok: boolean; msg: string } {
  const d = SHIP[id]; if (!d) return { ok: false, msg: 'Unknown ship.' };
  const locked = hullAccess(P, d); if (locked) return { ok: false, msg: `${locked}.` };
  const { mods, net } = shipQuote(d, tech); const st = computeStats(d, mods);
  if (P.credits < net) return { ok: false, msg: 'Not enough credits.' };
  if (st.cargo < cargoUsed()) return { ok: false, msg: `The ${d.name} cannot hold your current cargo. Sell some first.` };
  if (st.cabins < paxUsed()) return { ok: false, msg: `The ${d.name}'s standard fit has too few cabins for your passengers.` };
  const old = computeStats(SHIP[P.ship], P.mods);
  const hullF = clamp(P.hull / old.hullMax, 0, 1), fuelF = clamp(P.fuel / old.fuelMax, 0, 1);
  // A policy covers one ship (insurance.ts): the new hull starts uninsured.
  addCredits(-net); P.ship = id; P.mods = mods; P.insured = false; P.hull = Math.max(1, st.hullMax * hullF); P.fuel = st.fuelMax * fuelF;
  logLine(`Bought a ${d.name}`); if (d.maker) noteCodex('visit', [d.maker]);
  return { ok: true, msg: `The ${d.name} is yours. Check the outfitter before you launch.` };
}

/** Returns '' if module `idx` can be sold, otherwise the reason it cannot. */
export function unfitBlock(idx: number): string {
  const mods = P.mods.slice(); mods.splice(idx, 1); const st = computeStats(SHIP[P.ship], mods);
  if (st.powerFree < 0) return 'Other modules depend on that power. Remove them first.';
  if (st.cargo < cargoUsed()) return 'Your cargo would no longer fit. Sell some first.';
  if (st.cabins < paxUsed()) return 'You are carrying passengers who need those cabins.';
  return '';
}

// ------------------------------------------------------------------ fuel and rescue

/** Fuel per jump: drive modules, then the Exploration fuel perk. */
export const jumpCostOf = (st: Stats) => Math.max(0.35, 1 - st.jump) * (P ? perkFx(P).jumpFuel * flagCrewFx().jumpFuel : 1);

/** True when the ship cannot make even one jump. */
export function strandedFuel(): boolean { return P.fuel < jumpCostOf(stats()); }

/**
 * Distress call: a tanker tops up enough fuel for a few jumps for a fee (never more than the player has,
 * so it works at zero credits) and costs no game time (the galaxy clock only runs on the wall clock, sim/clock.ts).
 */
export function callRescue(): { ok: boolean; msg: string } {
  const st = stats(); const jc = jumpCostOf(st);
  if (P.fuel >= jc) return { ok: false, msg: 'You have enough fuel to jump. No rescue needed.' };
  const units = Math.min(st.fuelMax, jc * 3) - P.fuel;
  const fee = Math.min(P.credits, Math.round(units * 85 * 2 * perkFx(P).rescueFee));
  addCredits(-fee); P.fuel += units; P.rescues++; syncWorld();
  logLine(`Distress call answered: ${fee.toLocaleString()} cr for ${units.toFixed(1)} fuel`);
  return { ok: true, msg: `A fuel tanker answers your distress call. ${fee ? `Fee ${fee.toLocaleString()} cr` : 'No fee: you had no credits to take'}, ${units.toFixed(1)} fuel delivered.` };
}

// ------------------------------------------------------------------ gas giant skimming

const SKIM_RESET_DAYS = 12;
/** Helium-3 yield multiplier for a body: each pass drains it by a third until it has had time to recover. */
export function skimEfficiency(bodyId: string): number {
  const last = P.looted['s' + bodyId + 'd'] ?? -Infinity;
  const runs = gameDay() - last >= SKIM_RESET_DAYS ? 0 : (P.depleted['s' + bodyId] || 0);
  return Math.max(0, 1 - runs / 3);
}

/** One skimming pass. fuel is free, Helium-3 is finite per body. */
export function skimPass(st: Stats, bodyId: string, r: RNG): { fuel: number; helium: number; dmg: number } {
  const eff = skimEfficiency(bodyId);
  const fuel = Math.max(0, Math.min(st.fuelMax - P.fuel, st.scoop * 1.5)); P.fuel += fuel;
  const helium = eff > 0 ? addCargo('helium', Math.floor(r.int(1, 3) * st.scoop * eff * perkFx(P).skim)) : 0;
  addXp(P, 'mining', helium * XP.skimPerTonne);
  const dmg = st.heat ? 0 : Math.round(st.hullMax * r.range(0.02, 0.06)); P.hull = Math.max(1, P.hull - dmg);
  const runs = gameDay() - (P.looted['s' + bodyId + 'd'] ?? -Infinity) >= SKIM_RESET_DAYS ? 0 : (P.depleted['s' + bodyId] || 0);
  P.depleted['s' + bodyId] = runs + 1; P.looted['s' + bodyId + 'd'] = gameDay(); syncWorld();
  return { fuel, helium, dmg };
}
