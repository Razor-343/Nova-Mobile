// ISL-60 (design 9.3): the endgame after the campaign. Ashen Court strongholds on a weekly seeded rotation (hard
// combat zones with a unique capital-ship boss and unique loot) and collection goals (codex, hulls flown, systems
// visited). No DOM, no three.js. State lives in P.looted under the `xp:` prefix, like exploration.ts:
//   xp:sh:<week>:<sys>  1 once that week's stronghold at <sys> is cleared   xp:trophy:<id>  day the trophy was first won
//   xp:flown:<hull>     1 once the hull has been flown                      xp:goal:<id>    day the goal was claimed
import { RNG, TAU } from '../../core/util';
import { bus } from '../../core/events';
import { SHIP } from '../../content/tables';
import { SHIPS } from '../../content/data/hulls';
import { STRONGHOLDS, STRONGHOLDS_PER_WEEK, CODEX_ROUTE_ONLY, STRONGHOLD_REPEAT_PAY, GOALS, VOID_STORM, type StrongholdDef, type GoalDef } from '../../content/data/exploration';
import { rankOf, addXp } from '../progression';
import { galaxy, GALAXY_SEED } from './galaxy';
import { galaxySize } from './galaxyScale';
import { P, addCredits, addCargo, logLine } from './state';
import { gateRegion } from './storyPlaces';
import { codexView, noteFind } from './codex';
import { voidStorm, stormDrain } from './exploration';
import type { Arena, SimShip } from './arena';
import { gameDay } from '../clock';

// ---------------------------------------------------------------- unlock

/** The endgame opens once the campaign has an ending on record (design 9.3: "after the campaign"). */
export const endgameUnlocked = (): boolean => !!P.story && P.story.ending !== null;

// ---------------------------------------------------------------- strongholds

export const DAYS_PER_WEEK = 7;
/** Week number of a calendar day (day 1 starts week 0). */
export const weekOf = (day: number): number => Math.floor((Math.max(1, day) - 1) / DAYS_PER_WEEK);
/** Days until the rotation changes. */
export const daysToRotation = (day: number): number => DAYS_PER_WEEK - ((Math.max(1, day) - 1) % DAYS_PER_WEEK);

export interface StrongholdSite { def: StrongholdDef; sys: number; week: number; }

/** Systems a stronghold can sit in: dead ones, meaning seeded to the Ashen Court or unclaimed, and never a capital. Seeded ownership only, so war changes cannot move the board. */
function deadSystems(): number[] {
  const g = galaxy();
  const dead = g.filter(s => !s.capital && (s.faction === 'ashen' || s.faction === 'none')).map(s => s.id);
  return dead.length >= STRONGHOLDS_PER_WEEK ? dead : g.filter(s => !s.capital).map(s => s.id);
}

const boards = new Map<number, StrongholdSite[]>();
export const resetEndgame = () => boards.clear();

/**
 * The week's strongholds: STRONGHOLDS_PER_WEEK distinct stronghold types, each in its own dead system, picked from the
 * galaxy seed and the week alone, so every player sees the same board and no server is needed.
 */
export function strongholdsOfWeek(week: number): StrongholdSite[] {
  const hit = boards.get(week); if (hit) return hit;
  const r = new RNG(`strongholds|${GALAXY_SEED}|${week}`);
  const defs = r.shuffle(STRONGHOLDS).slice(0, STRONGHOLDS_PER_WEEK);
  const pool = r.shuffle(deadSystems());
  const out = defs.map((def, i) => ({ def, sys: pool[i], week }));
  boards.set(week, out); return out;
}

const shKey = (week: number, sys: number) => `xp:sh:${week}:${sys}`;
export const strongholdCleared = (s: StrongholdSite): boolean => !!P.looted[shKey(s.week, s.sys)];

/** The live stronghold in `sysId` today, or null: the endgame must be open, the rank met and this week's one not cleared. */
export function activeStronghold(sysId: number, day = gameDay()): StrongholdSite | null {
  if (!endgameUnlocked()) return null;
  const s = strongholdsOfWeek(weekOf(day)).find(x => x.sys === sysId);
  return s && !strongholdCleared(s) && rankOf(P) >= s.def.rank ? s : null;
}

export interface BoardRow { site: StrongholdSite; name: string; sysName: string; rankOk: boolean; cleared: boolean; trophy: boolean; }
/** This week's board for the UI. Empty while the endgame is locked. */
export function strongholdBoard(day = gameDay()): BoardRow[] {
  if (!endgameUnlocked()) return [];
  return strongholdsOfWeek(weekOf(day)).map(site => ({ site, name: site.def.name, sysName: galaxy()[site.sys].name, rankOk: rankOf(P) >= site.def.rank, cleared: strongholdCleared(site), trophy: !!P.looted['xp:trophy:' + site.def.id] }));
}

export interface StrongholdReward { credits: number; relics: number; xp: number; trophy: string | null; }
/** Marks the stronghold cleared and pays out. The trophy and full credits come the first time; repeats pay STRONGHOLD_REPEAT_PAY of the credits. */
export function claimStronghold(s: StrongholdSite): StrongholdReward | null {
  if (strongholdCleared(s)) return null;
  P.looted[shKey(s.week, s.sys)] = 1;
  const first = !P.looted['xp:trophy:' + s.def.id]; const r = s.def.reward;
  const credits = Math.round(r.credits * (first ? 1 : STRONGHOLD_REPEAT_PAY));
  addCredits(credits);
  const relics = addCargo('relics', r.relics);
  if (first) P.looted['xp:trophy:' + s.def.id] = gameDay();
  addXp(P, 'combat', r.xp);
  logLine(`Cleared ${s.def.name}${first ? `, won the ${r.trophy}` : ''}.`);
  return { credits, relics, xp: r.xp, trophy: first ? r.trophy : null };
}

/** Trophies won, in content order. */
export const trophies = (): string[] => STRONGHOLDS.filter(d => P.looted['xp:trophy:' + d.id]).map(d => d.reward.trophy);

// ---- arena hooks (called from arenaStory.ts; the arena itself is not touched)

const live = new WeakMap<Arena, { site: StrongholdSite; boss: SimShip | null }>();
const hunt = (a: Arena, s: SimShip) => { s.angry = true; s.hunt = true; if (s.ai) { s.ai.tgt = a.player; s.ai.state = 'attack'; } };

/** Arena.load hook: puts the boss and its escorts in the system if a stronghold is live here. */
export function spawnStronghold(a: Arena): void {
  live.delete(a);
  if (!P.story) return;
  const site = activeStronghold(a.det.sys.id); if (!site) return;
  const d = site.def; const boss = SHIP[d.boss]; if (!boss) return;
  const room = () => a.ships.length < a.budgets.maxShips;
  const at = (dist: number): [number, number] => { const ang = a.rng.range(0, TAU); return [a.player.x + Math.cos(ang) * dist, a.player.z + Math.sin(ang) * dist]; };
  let bossShip: SimShip | null = null;
  if (room()) {
    const [x, z] = at(3200); bossShip = a.spawn('pirate', 'ashen', x, z, boss);
    bossShip.name = d.bossName; bossShip.bounty = 0; bossShip.story = { mission: null, role: 'raider' }; hunt(a, bossShip);
  }
  const esc = SHIP[d.escorts];
  for (let i = 0; i < d.escortCount && esc && room(); i++) {
    const [x, z] = at(2400 + i * 150); const s = a.spawn('pirate', 'ashen', x, z, esc);
    s.name = `${d.name} guard ${i + 1}`; s.bounty = 0; s.story = { mission: null, role: 'raider' }; hunt(a, s);
  }
  live.set(a, { site, boss: bossShip });
  a.on.toast(`${d.name}: the Ashen Court is here.`);
}

/** Arena death hook: the boss going down clears the stronghold and pays out. */
export function strongholdShipDestroyed(a: Arena, s: SimShip): void {
  const l = live.get(a); if (!l || l.boss !== s) return;
  const r = claimStronghold(l.site); live.delete(a); if (!r) return;
  a.on.toast(`${l.site.def.name} cleared: +${r.credits.toLocaleString('en')} cr${r.relics ? `, ${r.relics} t relics` : ''}${r.trophy ? `. Trophy: ${r.trophy}` : ''}`);
}

/** Arena step hook (twice a second): void storms drain the player's shields in the gate region. `dt` is seconds per call. */
export function voidStormStep(a: Arena, dt: number): void {
  if (!P.story || !gateRegion().includes(a.det.sys.id)) return;
  const k = voidStorm(a.det.sys.id, gameDay()); if (k <= 0) return;
  if (!P.story.codex.includes('fd_void_storm')) noteFind('void-storm'); // codex entry for flying into a storm (ISL-27)
  const p = a.player; if (p.st.shieldMax <= 0 || p.dead) return;
  p.shield = Math.max(VOID_STORM.minShield, p.shield - stormDrain(k, p.st.shieldMax, dt));
}

// ---------------------------------------------------------------- collection goals

const FLOWN = 'xp:flown:';
const hullIds = SHIPS.map(h => h.id);
/** Records the ship the player is flying now (every hull in the pack counts once). */
export function noteFlown(): void { if (P && hullIds.includes(P.ship)) P.looted[FLOWN + P.ship] = 1; }
export const hullsFlown = (): number => hullIds.filter(id => P.looted[FLOWN + id]).length;

/** The codex entries the goals count: every entry except those only one patron route or ending can grant, so every path can finish it. */
export const collectibleCodex = () => codexView().filter(c => !CODEX_ROUTE_ONLY.includes(c.id));

export interface GoalView { def: GoalDef; have: number; need: number; met: boolean; claimed: boolean; }
function counts(g: GoalDef): { have: number; need: number } {
  if (g.kind === 'hulls') return { have: hullsFlown(), need: Math.min(g.need, hullIds.length) };
  const set = g.kind === 'codex' ? collectibleCodex() : [];
  const total = g.kind === 'codex' ? set.length : galaxySize();   // the nominal system count (a real-shaped galaxy's ids are sparse, so its array length is larger)
  const have = g.kind === 'codex' ? set.filter(c => c.unlocked).length : new Set(P.visited).size;
  return { have, need: Math.max(1, Math.ceil(total * g.need)) };
}
/** Progress on every collection goal. Goals can be worked toward before the endgame opens; only the claim waits for it. */
export function goalViews(): GoalView[] {
  noteFlown();
  return GOALS.map(def => { const c = counts(def); return { def, have: c.have, need: c.need, met: c.have >= c.need, claimed: !!P.looted['xp:goal:' + def.id] }; });
}
/** Claims a met goal's reward once. Returns the message, or null if it cannot be claimed. */
export function claimGoal(id: string): string | null {
  if (!endgameUnlocked()) return null;
  const v = goalViews().find(x => x.def.id === id); if (!v || !v.met || v.claimed) return null;
  P.looted['xp:goal:' + id] = gameDay(); addCredits(v.def.credits);
  logLine(`Collection goal complete: ${v.def.title}.`);
  return `${v.def.title}: +${v.def.credits.toLocaleString('en')} cr.`;
}
/** The title of the last claimed goal in content order (the pilot's endgame title), or null. */
export const pilotTitle = (): string | null => { const c = GOALS.filter(g => P.looted['xp:goal:' + g.id]); return c.length ? c[c.length - 1].title_ : null; };

/** Bus hooks: the hull in use at every arrival and docking counts as flown. Returns the unsubscribe function. */
export function registerEndgameHandlers(): () => void {
  const offs = [bus.on('jumpArrived', () => noteFlown()), bus.on('docked', () => noteFlown())];
  return () => { for (const o of offs) o(); };
}
