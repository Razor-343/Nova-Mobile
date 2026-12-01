// Boarding live, crippled ships (design 8.2, ISL-59): the pure rules. A ship whose drive or reactor is down (hit-location
// damage or EMP, sim/combat/components.ts mobilityKill) can be clamped and boarded. The encounter is a short text-choice
// sequence like the derelict events: how to get aboard (storm, demand surrender, cut into the hold, leave), then what
// happens to the crew, then to the ship (capture into the fleet, salvage, cast adrift). Every roll is seeded from the
// encounter seed, the step and the choice, so the same encounter and choices give the same outcome.
//
// resolveBoarding() is pure: it returns the next encounter state and a BoardingDelta. applyBoardingDelta() is the only
// function here that touches the player (credits, cargo, reputation, fleet). The arena glue is arenaBoarding.ts.
//
// Crew hook (ISL-27): boarding strength comes from boardingStrength(). With no crew it is the content table's
// baseStrength; setBoardingStrengthSource() lets the crew integration feed marines in (and read marinesLost back).
import { BOARDING, type BoardingContent, type BoardRole, type BoardTextKey } from '../../content/boarding';
import { COMMODITIES, COMMODITY, FACTION, MODULE, SHIP } from '../../content/tables';
import { RNG, clamp, cr, hashStr } from '../../core/util';
import { XP } from '../../content/data/progression';
import { addXp } from '../progression';
import { MAX_FLEET, type Wingman } from './living';
import { P, addCargo, addCredits, adjustRep, logLine } from './state';
import { wageFor } from './fleet';

// ------------------------------------------------------------------ content and the crew hook

let content: BoardingContent = BOARDING;
/** The boarding table in use (the authored pack unless swapped). */
export const boardingContent = (): BoardingContent => content;
/** Swap the boarding table (tests, mods); null restores the authored one. */
export function setBoardingContent(c: BoardingContent | null): void { content = c ?? BOARDING; }

let strengthSource: (() => number) | null = null;
/**
 * Where boarding strength comes from. ISL-27 wires this to the marines aboard; null restores the no-crew default.
 * The source is read once, when the clamp locks.
 */
export function setBoardingStrengthSource(fn: (() => number) | null): void { strengthSource = fn; }
let lossSink: ((lost: number) => void) | null = null;
/** Where a boarding party's losses go (ISL-27 turns them into marine casualties); null restores the no-crew default (nobody to lose). */
export function setMarineLossSink(fn: ((lost: number) => void) | null): void { lossSink = fn; }
/** Boarding strength in marine-equivalents: the source's value, or the no-crew default when unset or invalid. */
export function boardingStrength(): number {
  const base = content.tuning.baseStrength, v = strengthSource ? strengthSource() : base;
  return Number.isFinite(v) && v > 0 ? v : base;
}

// ------------------------------------------------------------------ the target

/** What the rules need to know about the ship being boarded. Plain data, so tests need no arena. */
export interface BoardTarget {
  id: number; name: string; faction: string; ship: string; mods: string[];
  /** AI role; null (story or scripted ships) counts as a patrol. */
  role: BoardRole | null;
  /** Hull as a share of its maximum, 0..1. */
  hullFrac: number;
  /** Crew-zone efficiency 0..1 (hit-location damage to the crew spaces thins the defenders). */
  crewEff: number;
  /** Drive or reactor down (or EMP'd): the ship cannot manoeuvre. */
  mobilityKill: boolean;
  dead: boolean;
  /** One of the player's own (a wingman) or the player. */
  own: boolean;
}

/** Why `t` cannot be boarded, or '' when it can. Only a live ship with its drive or reactor down can be boarded. */
export function boardBlock(t: BoardTarget): string {
  if (t.dead) return 'Nothing left to board';
  if (t.own) return 'One of your own ships';
  if (!t.mobilityKill) return 'Not disabled: knock out the drive or reactor first';
  return '';
}
export const canBoard = (t: BoardTarget): boolean => boardBlock(t) === '';

/** Why the clamp cannot catch a hull `gap` gu away (edge to edge) closing at `relSpeed` gu/s, or ''. */
export function clampBlock(gap: number, relSpeed: number): string {
  const tu = content.tuning;
  if (gap > tu.clampRange) return `Close to ${Math.round(tu.clampRange)} u`;
  if (relSpeed > tu.clampSpeed) return `Match speed (${Math.round(relSpeed)} u/s)`;
  return '';
}

const isPirate = (f: string) => !!FACTION[f]?.pirate;
const isLawful = (f: string) => !!FACTION[f] && !FACTION[f].pirate;
const short = (f: string) => FACTION[f]?.short ?? f;

/** Defenders in marine-equivalents: crew by hull size, times role, thinned by crew-zone damage. */
export function defendersOf(t: BoardTarget): number {
  const tu = content.tuning, def = SHIP[t.ship];
  const size = clamp(Math.round(def?.size ?? 1), 0, tu.crewBySize.length - 1);
  const crew = tu.crewBySize[size] * tu.roleMult[t.role ?? 'patrol'];
  return crew * (tu.crewFloor + (1 - tu.crewFloor) * clamp(t.crewEff, 0, 1));
}
/** Chance a boarding party of strength `s` takes a ship held by `d` defenders. */
export function stormChance(s: number, d: number): number {
  if (d <= 0) return 1;
  if (s <= 0) return 0;
  const k = content.tuning.exponent, a = Math.pow(s, k);
  return a / (a + Math.pow(d, k));
}
/** Faction resistance to surrender (1 or more: never). */
const resolveOf = (f: string) => content.tuning.resolve[f] ?? content.tuning.resolve.default ?? 0;
/** Chance the crew gives up when hailed. */
export function surrenderChance(s: number, d: number, faction: string): number {
  const tu = content.tuning, r = resolveOf(faction);
  if (r >= 1) return 0;
  if (d <= 0) return 1;
  return clamp(tu.surrenderBase + tu.surrenderPerRatio * (s / d - 1) - r, 0.02, 0.95);
}
/** Resale value of a hull and its fit, credits (the same 70/60 rule as state.shipValue). */
export function valueOf(t: Pick<BoardTarget, 'ship' | 'mods'>): number {
  return Math.round((SHIP[t.ship]?.cost ?? 0) * 0.7 + t.mods.reduce((n, m) => n + (MODULE[m]?.cost ?? 0) * 0.6, 0));
}

// ------------------------------------------------------------------ the encounter

export type BoardStep = 'approach' | 'crew' | 'ship' | 'done';
export type BoardChoice = 'storm' | 'demand' | 'cut' | 'leave' | 'prisoners' | 'release' | 'capture' | 'salvage' | 'adrift';
export const STEP_CHOICES: Record<Exclude<BoardStep, 'done'>, BoardChoice[]> = {
  approach: ['storm', 'demand', 'cut', 'leave'],
  crew: ['prisoners', 'release'],
  ship: ['capture', 'salvage', 'adrift'],
};

export interface Cargo { id: string; qty: number }
/** What one choice did. The arena glue applies it (applyBoardingDelta) and acts on `ship` in the live arena. */
export interface BoardingDelta {
  text: string;
  credits: number;
  cargo: Cargo[];
  rep: Record<string, number>;
  /** Boarding party lost (marine-equivalents, rounded): ISL-27 turns this into marine casualties. */
  marinesLost: number;
  /** Share of the player's max hull lost. */
  hull: number;
  prisoners: number; freed: number;
  /** Combat XP for the player. */
  xp: number;
  /** What became of the boarded ship: captured into the fleet, salvaged (gone), stripped and adrift, or untouched. */
  ship: 'captured' | 'salvaged' | 'adrift' | 'boarded' | null;
  /** The prize pilot when the ship was captured (added to P.fleet by applyBoardingDelta). */
  prize: Wingman | null;
}

export interface BoardingEncounter {
  target: BoardTarget;
  seed: number;
  step: BoardStep;
  /** Boarding party strength now (losses come off it). */
  strength: number;
  /** Defenders now (they take losses and dig in). */
  defenders: number;
  /** Boarding a lawful ship is piracy (design 8.2, 8.5). */
  lawful: boolean;
  /** Local lawful faction (system owner): pays pirate bounties, thanks you for freed captives. '' when none. */
  local: string;
  /** Captives held aboard (pirate ships only), rolled once at the start. */
  captives: number;
  /** The hold, rolled once at the start. */
  hold: Cargo[];
  demanded: boolean;
  attempts: number;
  /** Narrative of the current step. */
  text: string;
  /** Running totals over the encounter, for the result card. */
  total: BoardingDelta;
}

/** Player-side context a choice depends on. */
export interface BoardContext { cargoFree: number; fleetRoom: boolean; day: number }

const emptyDelta = (): BoardingDelta => ({ text: '', credits: 0, cargo: [], rep: {}, marinesLost: 0, hull: 0, prisoners: 0, freed: 0, xp: 0, ship: null, prize: null });

function line(key: BoardTextKey, r: RNG, vars: Record<string, string | number>): string {
  const rows = content.text[key]; const s = rows[Math.floor(r.next() * rows.length)] ?? '';
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] === undefined ? m : String(vars[k])));
}
const varsOf = (e: BoardingEncounter, more: Record<string, string | number> = {}) => ({ ship: e.target.name, faction: short(e.target.faction), ...more });

/** The hold's contents from the hull's capacity and role: traders carry trade goods, miners ore, pirates loot and contraband. */
function rollHold(t: BoardTarget, r: RNG): Cargo[] {
  const def = SHIP[t.ship]; if (!def) return [];
  const [lo, hi] = content.tuning.holdFill;
  let tonnes = Math.round((def.cargo ?? 0) * r.range(lo, hi));
  const legal = COMMODITIES.filter(c => !c.illegal && c.id !== 'relics' && !c.ore).map(c => c.id);
  const ore = COMMODITIES.filter(c => c.ore).map(c => c.id);
  const out = new Map<string, number>();
  for (let i = 0; i < 3 && tonnes > 0; i++) {
    const id = t.role === 'miner' && ore.length ? r.pick(ore) : isPirate(t.faction) && r.chance(0.3) && COMMODITY.glint ? 'glint' : r.pick(legal);
    const q = i === 2 ? tonnes : Math.max(1, Math.round(tonnes * r.range(0.3, 0.7)));
    out.set(id, (out.get(id) ?? 0) + q); tonnes -= q;
  }
  return [...out].filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty }));
}

/** Opens an encounter with `t` (which must be boardable) at strength `strength`. Deterministic in `seed`. */
export function startBoarding(t: BoardTarget, seed: number, strength: number = boardingStrength(), local = ''): BoardingEncounter {
  const r = new RNG(`board|${seed}|start`), tu = content.tuning;
  const captives = isPirate(t.faction) && r.chance(tu.captiveChance) ? r.int(1, Math.max(1, tu.captiveMax)) : 0;
  const e: BoardingEncounter = {
    target: { ...t, mods: t.mods.slice() }, seed, step: 'approach', strength, defenders: defendersOf(t), lawful: isLawful(t.faction),
    local: isLawful(local) ? local : '', captives, hold: rollHold(t, r), demanded: false, attempts: 0, text: '', total: emptyDelta(),
  };
  const parts = [line('intro', r, varsOf(e))];
  if (e.lawful) parts.push(line('introLawful', r, varsOf(e)));
  if (e.defenders >= 0.5) parts.push(line('introDefended', r, varsOf(e, { n: Math.max(1, Math.round(e.defenders)) })));
  e.text = parts.join(' ');
  return e;
}

export interface BoardOption { choice: BoardChoice; label: string; available: boolean; reason: string; chance: number | null }

/** The choices at the current step, with availability and (where there is a roll) the chance of success. */
export function boardingOptions(e: BoardingEncounter, ctx: BoardContext): BoardOption[] {
  if (e.step === 'done') return [];
  const tu = content.tuning, r = new RNG(`board|${e.seed}|labels|${e.step}`);
  return STEP_CHOICES[e.step].map(choice => {
    let reason = '', chance: number | null = null;
    if (choice === 'storm') { chance = stormChance(e.strength, e.defenders); if (e.strength < tu.minStrength) reason = 'No boarding party left'; }
    else if (choice === 'demand') { chance = surrenderChance(e.strength, e.defenders, e.target.faction); if (e.demanded) reason = 'They already refused'; }
    else if (choice === 'cut') { if (!e.hold.length) reason = 'Her hold is empty'; else if (ctx.cargoFree <= 0) reason = 'Your hold is full'; }
    else if (choice === 'capture') {
      const def = SHIP[e.target.ship];
      if (!ctx.fleetRoom) reason = 'Fleet full';
      else if (!def || def.size > tu.captureMaxSize) reason = 'Too big for a prize crew';
      else if (!e.target.mods.some(m => MODULE[m])) reason = 'Nothing aboard worth flying';
    }
    return { choice, label: line(choice, r, varsOf(e)), available: !reason, reason, chance };
  });
}

function addTo(total: BoardingDelta, d: BoardingDelta): void {
  total.text = d.text; total.credits += d.credits; total.marinesLost += d.marinesLost; total.hull += d.hull;
  total.prisoners += d.prisoners; total.freed += d.freed; total.xp += d.xp; total.ship = d.ship ?? total.ship; total.prize = d.prize ?? total.prize;
  for (const c of d.cargo) { const h = total.cargo.find(x => x.id === c.id); if (h) h.qty += c.qty; else total.cargo.push({ ...c }); }
  for (const [f, v] of Object.entries(d.rep)) total.rep[f] = (total.rep[f] ?? 0) + v;
}
const addRep = (d: BoardingDelta, f: string, v: number) => { if (f && v) d.rep[f] = (d.rep[f] ?? 0) + v; };

/** Takes up to `room` tonnes from `hold` (in order), scaled by `share`. */
function take(hold: Cargo[], share: number, room: number): Cargo[] {
  const out: Cargo[] = [];
  for (const c of hold) {
    const q = Math.min(Math.floor(c.qty * share), room); if (q <= 0) continue;
    out.push({ id: c.id, qty: q }); room -= q;
  }
  return out;
}

/** The prize pilot who signs on to fly a captured ship. */
export function prizePilot(e: BoardingEncounter, day: number): Wingman {
  const r = new RNG(`board|${e.seed}|prize`), def = SHIP[e.target.ship];
  const skill = clamp(Math.round(2 + (def?.size ?? 1) + r.range(0, 2)), 1, 10);
  const id = `prize-${(hashStr(`${e.seed}|${e.target.id}`) >>> 0).toString(36)}`;
  const def0 = def ?? SHIP.skiff;
  return {
    id, name: r.pick(content.pilots).slice(0, 18), portrait: r.int(0, 11), skill, wage: wageFor(skill, def0), line: line('prizeLine', r, {}),
    faction: e.target.faction, ship: e.target.ship, mods: e.target.mods.filter(m => MODULE[m]),
    hull: Math.max(1, Math.round(e.target.hullFrac * (def0.hull || 1))), xp: 0, kills: 0, level: 1, order: 'formation', hiredDay: day,
  };
}

/**
 * Resolves `choice` at the current step. Pure: returns the next encounter (a new object) and what the choice did.
 * An unavailable or unknown choice changes nothing and returns an empty delta with `error` set.
 */
export function resolveBoarding(e: BoardingEncounter, choice: BoardChoice, ctx: BoardContext): { encounter: BoardingEncounter; delta: BoardingDelta; error: string } {
  const opt = boardingOptions(e, ctx).find(o => o.choice === choice);
  if (!opt) return { encounter: e, delta: emptyDelta(), error: 'Not a choice here' };
  if (!opt.available) return { encounter: e, delta: emptyDelta(), error: opt.reason };
  const n: BoardingEncounter = { ...e, target: e.target, hold: e.hold.map(c => ({ ...c })), total: { ...e.total, cargo: e.total.cargo.map(c => ({ ...c })), rep: { ...e.total.rep } } };
  const d = emptyDelta(), tu = content.tuning, t = n.target;
  const r = new RNG(`board|${e.seed}|${e.step}|${e.attempts}|${choice}`);
  const pirate = isPirate(t.faction), size = SHIP[t.ship]?.size ?? 1;
  const takeShip = () => { n.step = 'crew'; d.xp += pirate || !n.lawful ? XP.kill + XP.killPerSize * size : 0; };
  switch (choice) {
    case 'storm': {
      n.attempts++;
      if (r.next() < stormChance(n.strength, n.defenders)) {
        d.marinesLost = Math.round(n.defenders * tu.winLoss * r.range(0.2, 1) * n.defenders / (n.strength + n.defenders));
        d.text = line('stormWin', r, varsOf(n)); takeShip();
      } else {
        d.marinesLost = Math.max(1, Math.round(n.strength * tu.repelLoss * r.range(0.5, 1)));
        d.hull = tu.repelHull * r.range(0.5, 1);
        n.defenders *= 1 - tu.repelDefenderLoss;
        d.text = line('stormLose', r, varsOf(n));
      }
      n.strength = Math.max(0, n.strength - d.marinesLost);
      break;
    }
    case 'demand': {
      n.demanded = true;
      if (resolveOf(t.faction) >= 1) { d.text = line('neverSurrender', r, varsOf(n)); n.defenders *= tu.defiantMult; }
      else if (r.next() < surrenderChance(n.strength, n.defenders, t.faction)) { d.text = line('surrender', r, varsOf(n)); takeShip(); }
      else { d.text = line('defiant', r, varsOf(n)); n.defenders *= tu.defiantMult; }
      break;
    }
    case 'cut': {
      d.cargo = take(n.hold, tu.cutShare, ctx.cargoFree);
      if (r.next() < tu.cutRisk * n.defenders / (n.strength + n.defenders)) { d.hull = tu.cutHull * r.range(0.5, 1); d.text = line('cutHot', r, varsOf(n)); }
      else d.text = line('cutClean', r, varsOf(n));
      d.ship = 'boarded'; n.step = 'done';
      break;
    }
    case 'leave': d.text = line('left', r, varsOf(n)); n.step = 'done'; break;
    case 'prisoners':
    case 'release': {
      const crew = Math.max(1, Math.round(n.defenders)), parts: string[] = [];
      if (choice === 'prisoners') {
        d.prisoners = crew;
        if (pirate) { d.credits = crew * tu.prisonerBounty; parts.push(line('crewTaken', r, varsOf(n, { n: crew, cr: cr(d.credits) }))); }
        else { d.credits = crew * tu.ransom; addRep(d, t.faction, tu.kidnapRep); parts.push(line('crewTakenLawful', r, varsOf(n, { n: crew, cr: cr(d.credits) }))); }
      } else {
        if (n.lawful) addRep(d, t.faction, tu.releaseRep);
        parts.push(line('crewReleased', r, varsOf(n)));
      }
      if (n.captives > 0) { d.freed = n.captives; addRep(d, n.local, tu.freedRep); parts.push(line('captivesFreed', r, varsOf(n, { n: n.captives }))); }
      d.text = parts.join(' '); n.step = 'ship';
      break;
    }
    case 'capture':
    case 'salvage':
    case 'adrift': {
      d.cargo = take(n.hold, 1, ctx.cargoFree);
      if (n.lawful) addRep(d, t.faction, choice === 'adrift' ? 0 : tu.seizeRep);
      else if (pirate) { addRep(d, n.local, tu.pirateTakenRep); addRep(d, t.faction, -tu.pirateTakenRep); }
      if (choice === 'capture') {
        d.prize = prizePilot(n, ctx.day); d.ship = 'captured';
        d.text = line('captured', r, varsOf(n, { pilot: d.prize.name }));
      } else if (choice === 'salvage') {
        d.credits = Math.round(valueOf(t) * (n.lawful ? tu.fenceShare : tu.salvageShare) * (0.5 + 0.5 * clamp(t.hullFrac, 0, 1)));
        d.ship = 'salvaged';
        d.text = line(n.lawful ? 'fenced' : 'salvaged', r, varsOf(n, { cr: cr(d.credits) }));
      } else { d.ship = 'adrift'; d.text = line('castAdrift', r, varsOf(n)); }
      n.step = 'done';
      break;
    }
  }
  n.text = d.text;
  addTo(n.total, d);
  return { encounter: n, delta: d, error: '' };
}

/** Applies a delta to the player: credits, cargo, reputation, XP, the prize pilot. Returns what actually landed. */
export function applyBoardingDelta(d: BoardingDelta, e: BoardingEncounter): { cargo: Cargo[]; prize: Wingman | null } {
  if (d.credits) addCredits(d.credits);
  const got: Cargo[] = [];
  for (const c of d.cargo) { const q = addCargo(c.id, c.qty); if (q > 0) got.push({ id: c.id, qty: q }); }
  for (const [f, v] of Object.entries(d.rep)) adjustRep(f, v);
  if (d.xp) addXp(P, 'combat', d.xp);
  if (d.marinesLost > 0 && lossSink) lossSink(d.marinesLost);
  let prize: Wingman | null = null;
  if (d.prize && P.fleet.length < MAX_FLEET && !P.fleet.some(w => w.id === d.prize!.id)) { prize = { ...d.prize, mods: d.prize.mods.slice() }; P.fleet.push(prize); }
  if (d.ship === 'captured') logLine(`Captured the ${e.target.name}`);
  else if (d.ship === 'salvaged') logLine(`Salvaged the ${e.target.name} for ${cr(d.credits)}`);
  else if (d.ship === 'adrift' || d.ship === 'boarded') logLine(`Boarded the ${e.target.name}`);
  return { cargo: got, prize };
}
