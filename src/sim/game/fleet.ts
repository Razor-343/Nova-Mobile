// Wingmen and escorts (design 8.1): the pure rules. Cantina candidates, hiring, wages, levelling, repair and permadeath.
// Flight and orders live in arena.ts and ai/tactics.ts; the cantina panel in ui/panels.ts. Everything here is deterministic:
// candidates come from a seeded RNG keyed by site and 3-day epoch, state changes only on explicit actions and day ticks.
import { FACTION, SHIP, SHIPS, ShipDef, autoFit } from '../../content/tables';
import { RNG, clamp, hashStr } from '../../core/util';
import { MAX_FLEET, NEWS_CAP, WING_ORDERS, WingOrder, Wingman } from './living';
import { P, addCredits, computeStats, logLine } from './state';
import { escortCeiling, wingmanCap, wingmanBlock, wingmanHired, wingmanKill } from '../progression';
import { gameDay } from '../clock';

export { MAX_FLEET, WING_ORDERS };
export type { WingOrder, Wingman };

/** Pilot skill range (1..10): scales accuracy, reaction time and evasion in the arena. */
export const MIN_SKILL = 1, MAX_SKILL = 10, MAX_LEVEL = 10;
/** Cantina candidates refresh every this many days, like the bar rumours. */
export const EPOCH_DAYS = 3;

/** A pilot offering their services, with the ship that comes with them. Not yet on the payroll. */
export interface Candidate extends Omit<Wingman, 'hull' | 'xp' | 'kills' | 'level' | 'order' | 'hiredDay'> { fee: number; hullMax: number }

export const NAMES = ['Ines', 'Tobias', 'Kaito', 'Marisol', 'Dagny', 'Oren', 'Sunniva', 'Bashir', 'Leocadia', 'Teodor', 'Anouk', 'Rafferty', 'Imara', 'Joss', 'Valdis', 'Perrin', 'Nkechi', 'Halloran', 'Yuki', 'Cormac', 'Zelda', 'Matthias', 'Odalys', 'Fenn'];
export const SURNAMES = ['Vance', 'Okoro', 'Lindqvist', 'Marek', 'Ashdown', 'Rios', 'Tanaka', 'Hale', 'Brandt', 'Quill', 'Sorensen', 'Adeyemi', 'Kovac', 'Mercer', 'Ibarra', 'Strand'];
const LINES: Record<string, string[]> = {
  low: ['"I fly where it pays and I do not ask why."', '"Never lost a ship. Lost a few friends\' ships."', '"I can follow orders. Mostly."', '"Cheap rates, honest effort."'],
  mid: ['"Point me at them and keep the credits coming."', '"I read a sensor plume like other people read a menu."', '"Twelve years in the patrol. Not a scratch I did not earn."', '"Fly steady and I will cover your six."'],
  high: ['"They call me lucky. I call it arithmetic."', '"I have flown cover for convoys that never made the news."', '"Say the word. The rest is my job."', '"I do not miss, and I do not leave."'],
};

/** Wingman slots from the kill record alone: the fleet's own base, before the Command perks. */
export const killSlots = (kills: number): number => (kills >= 80 ? 4 : kills >= 35 ? 3 : kills >= 10 ? 2 : 1);
/** Wingman slots the player may use: the kill record's base plus Command II and V (progression.wingmanCap, 9.1). */
export function fleetCap(kills: number = P.kills): number { return wingmanCap(P, killSlots(kills)); }
export const maxFleetNow = (): number => clamp(fleetCap(), 1, Math.min(MAX_FLEET, escortCeiling(P)));

/** Credits per day (a sink, 10.1): grows with skill and with the size of the hull they fly. */
export const wageFor = (skill: number, def: ShipDef): number => Math.round(12 + skill * 9 + def.size * def.size * 8);
/** One-off signing fee. */
export const feeFor = (skill: number, def: ShipDef): number => Math.round(150 + skill * skill * 30 + def.size * 250);

/** Hulls a pilot of this site might arrive with: war hulls of the site's faction (or unaligned), small unless the site is advanced. */
export function wingmanHulls(faction: string, tech: number): ShipDef[] {
  const maxSize = tech >= 4 ? 2 : 1;
  const pool = SHIPS.filter(s => s.role === 'war' && s.size <= maxSize && s.tech <= tech + 1 && !FACTION[s.faction ?? '']?.pirate && (!s.faction || s.faction === faction));
  const own = pool.filter(s => s.faction === faction);
  return (own.length ? own.concat(pool) : pool).sort((a, b) => a.id < b.id ? -1 : 1);
}

/** Candidates at a site for the current 3-day epoch: same site and epoch always give the same people. */
export function candidates(site: { id: string; faction: string; tech: number }, day: number = gameDay(), count = 3): Candidate[] {
  const epoch = Math.floor(day / EPOCH_DAYS), r = new RNG(`${site.id}|wing|${epoch}`);
  const hulls = wingmanHulls(site.faction, site.tech);
  const out: Candidate[] = [];
  for (let i = 0; i < count && hulls.length; i++) {
    const def = r.pick(hulls);
    const skill = clamp(Math.round(r.range(1, 5) + site.tech * 0.7 + (def.size - 1) * 1.5), MIN_SKILL, MAX_SKILL);
    const mods = autoFit(def, Math.max(1, site.tech), r.int(1, 1e9));
    const name = `${r.pick(NAMES)} ${r.pick(SURNAMES)}`;
    const tier = skill <= 3 ? LINES.low : skill <= 7 ? LINES.mid : LINES.high;
    const id = `w${epoch}-${hashStr(site.id).toString(36)}-${i}`;
    out.push({ id, name, portrait: r.int(0, PORTRAITS - 1), skill, wage: wageFor(skill, def), line: r.pick(tier), faction: site.faction, ship: def.id, mods, fee: feeFor(skill, def), hullMax: computeStats(def, mods).hullMax });
  }
  return out;
}
/** Number of procedural portraits (ui/portraits.ts draws index % PORTRAITS). */
export const PORTRAITS = 12;

const addNews = (text: string): void => {
  P.news.unshift({ day: gameDay(), kind: 'player', text });
  if (P.news.length > NEWS_CAP) P.news.length = NEWS_CAP;
};

export const findWing = (id: string): Wingman | undefined => P.fleet.find(w => w.id === id);

/** Why `c` cannot be hired right now, or ''. */
export function hireBlock(c: Candidate): string {
  if (P.fleet.some(w => w.id === c.id)) return 'Already on your crew';
  if (P.fleet.length >= escortCeiling(P)) return `Fleet full (${P.fleet.length}/${escortCeiling(P)})`;
  const full = wingmanBlock(P, P.fleet.length, killSlots(P.kills)); if (full) return full;
  if (P.credits < c.fee) return 'Cannot afford the signing fee';
  return '';
}

export function hire(c: Candidate): { ok: boolean; msg: string } {
  const why = hireBlock(c); if (why) return { ok: false, msg: why };
  addCredits(-c.fee);
  P.fleet.push({ id: c.id, name: c.name, portrait: c.portrait, skill: c.skill, wage: c.wage, line: c.line, faction: c.faction, ship: c.ship, mods: c.mods.slice(),
    hull: c.hullMax, xp: 0, kills: 0, level: 1, order: 'defend', hiredDay: gameDay() });
  logLine(`Hired ${c.name} (${SHIP[c.ship].name})`);
  // Command XP once per pilot: dismissing and re-signing the same candidate is not a way to farm it.
  const key = 'hire|' + c.id; if (!P.taken[key]) { P.taken[key] = 1; wingmanHired(P); }
  return { ok: true, msg: `${c.name} signs on, flying a ${SHIP[c.ship].name}. Wage ${c.wage} cr/day.` };
}

export function dismiss(id: string): { ok: boolean; msg: string } {
  const i = P.fleet.findIndex(w => w.id === id); if (i < 0) return { ok: false, msg: 'No such wingman' };
  const [w] = P.fleet.splice(i, 1);
  logLine(`Dismissed ${w.name}`);
  return { ok: true, msg: `${w.name} takes their ship and leaves.` };
}

export function setOrder(id: string, order: WingOrder): boolean {
  const w = findWing(id); if (!w || !WING_ORDERS.includes(order)) return false;
  w.order = order; return true;
}

export const hullMaxOf = (w: Wingman): number => computeStats(SHIP[w.ship], w.mods).hullMax;
/** Cost to bring a wingman's hull back to full (docks only). */
export const repairCost = (w: Wingman): number => Math.ceil(Math.max(0, hullMaxOf(w) - w.hull) * 3);
export function repairWingman(id: string): { ok: boolean; msg: string } {
  const w = findWing(id); if (!w) return { ok: false, msg: 'No such wingman' };
  const cost = repairCost(w); if (cost <= 0) return { ok: false, msg: `${w.name}'s ship is undamaged` };
  if (P.credits < cost) return { ok: false, msg: 'Cannot afford the repairs' };
  addCredits(-cost); w.hull = hullMaxOf(w);
  return { ok: true, msg: `${w.name}'s ship is repaired for ${cost.toLocaleString()} cr.` };
}

/** XP needed to leave level `n`. */
export const xpForLevel = (n: number): number => 25 * n;

/** Add XP; each level adds a point of skill (and wage). Returns the levels gained. */
export function addXp(w: Wingman, xp: number): number {
  w.xp += xp; let gained = 0;
  while (w.level < MAX_LEVEL && w.xp >= xpForLevel(w.level)) {
    w.xp -= xpForLevel(w.level); w.level++; gained++;
    if (w.skill < MAX_SKILL) { w.skill++; w.wage = wageFor(w.skill, SHIP[w.ship]); }
  }
  return gained;
}
/** A kill by a wingman (`size` is the victim's hull size 1..3): the pilot's XP, and Command XP for the player. Returns whether the pilot levelled. */
export function creditKill(id: string, size: number): boolean {
  const w = findWing(id); if (!w) return false;
  w.kills++; wingmanKill(P); return addXp(w, 8 + size * 6) > 0;
}
/** Survival: a safe arrival in a new system. */
export function awardSurvival(): void { for (const w of P.fleet) addXp(w, 3); }

/** Permadeath: a wingman whose ship is lost leaves the fleet for good. Returns the lost pilot. */
export function loseWingman(id: string, where = ''): Wingman | null {
  const i = P.fleet.findIndex(w => w.id === id); if (i < 0) return null;
  const [w] = P.fleet.splice(i, 1);
  addNews(`${w.name} was lost in their ${SHIP[w.ship].name}${where ? ` at ${where}` : ''}`);
  logLine(`${w.name} was lost in action`);
  return w;
}

/** Skill 1..10 -> multiplier used by the arena. */
export const aimFactor = (skill: number): number => 0.55 + 0.05 * clamp(skill, 1, 10) * 1.8;       // 0.64 .. 1.45 (>1 = steadier aim)
export const reactionTime = (skill: number): number => 0.95 - 0.08 * clamp(skill, 1, 10);           // seconds between decisions
export const evadeHorizon = (skill: number): number => 1.5 + 0.45 * clamp(skill, 1, 10);            // seconds of warning that triggers a dodge
