// Dynamic faction war (design 8.4). Control 0..100 per faction per contested system, stored in P.diff (3.5): owner
// overrides in diff.owner, control in diff.strength under controlKey(). Only a bounded set of border systems is
// contested, so the daily tick stays cheap. Every change is deterministic from the galaxy seed, the day and the diff.
import { FACTION, GALAXY_SEED } from '../../content/tables';
import { WAR } from '../../content/data/world';
import { RNG, clamp, hashStr } from '../../core/util';
import { galaxy, refreshOwnership, type Sys } from './galaxy';
import { activeSectors, farFront, galaxySize, isScaled, onGalaxyReset, sectorMood, sectorOf, sectorSystems } from './galaxyScale';
import { controlKey } from './living';
import { P } from './state';
import { pushNews } from './news';
import { addEvent } from './worldEvents';
import { gameDay } from '../clock';

const isPirate = (f: string) => !!FACTION[f]?.pirate;
/** Enemy lists are one-directional in the data, so either side naming the other counts as war. */
export const atWar = (a: string, b: string) => a !== b && !!FACTION[a] && !!FACTION[b] && (FACTION[a].enemies.includes(b) || FACTION[b].enemies.includes(a));
const short = (f: string) => FACTION[f]?.short ?? f;

let contested: Map<number, string[]> | null = null;
/** Contested systems per sector (scaled galaxies, Addendum B4): a sector's set depends only on the seed, never on where the player is. */
const sectorContested = new Map<number, Map<number, string[]>>();
let windowKey = '';
let windowSectors: number[] | null = null;
/** Border systems a sector can have in dispute at once; the 180 galaxy keeps its own galaxy-wide cap (WAR.maxContested). */
const SECTOR_CONTESTED = 20;
onGalaxyReset(() => { contested = null; sectorContested.clear(); windowKey = ''; windowSectors = null; });

/** War rows for `list`: systems on a front between powers at war, scored lawful wars first. */
function warRows(list: Iterable<Sys>): { id: number; score: number; claim: string[] }[] {
  const g = galaxy(); const rows: { id: number; score: number; claim: string[] }[] = [];
  for (const s of list) {
    if (!FACTION[s.faction]) continue;
    const borders = new Map<string, number>();
    for (const l of s.links) {
      const o = g[l].faction;
      if (!atWar(s.faction, o)) continue;
      if (s.capital && isPirate(o)) continue; // pirates never take a capital, so they do not contest one
      borders.set(o, (borders.get(o) ?? 0) + 1);
    }
    if (!borders.size) continue;
    const ch = [...borders].sort((a, b) => (Number(isPirate(a[0])) - Number(isPirate(b[0]))) || b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, WAR.maxClaimants - 1).map(x => x[0]);
    const lawfulWar = !isPirate(s.faction) && ch.some(c => !isPirate(c));
    rows.push({ id: s.id, score: (lawfulWar ? 100 : 0) + [...borders.values()].reduce((a, b) => a + b, 0), claim: [s.faction, ...ch] });
  }
  return rows.sort((a, b) => b.score - a.score || a.id - b.id);
}

function sectorWar(si: number): Map<number, string[]> {
  let m = sectorContested.get(si);
  if (!m) { m = new Map(warRows(sectorSystems(si)).slice(0, SECTOR_CONTESTED).sort((a, b) => a.id - b.id).map(r => [r.id, r.claim])); sectorContested.set(si, m); }
  return m;
}

/**
 * Contested systems and their claimants (seeded owner first, then up to two bordering enemies), from the seeded map.
 * Wars between lawful powers rank before pirate borders; ties break on more bordering links, then system id.
 * In a scaled galaxy only the sectors near the player are fought system by system (the rest run as sector summaries, galaxyScale.ts).
 */
export function contestedSystems(): Map<number, string[]> {
  if (isScaled(galaxySize())) {
    const secs = activeSectors(P?.sys ?? 0); const key = secs.join(',');
    if (contested && key === windowKey) return contested;
    windowKey = key; contested = new Map();
    for (const si of secs) for (const [id, cl] of sectorWar(si)) contested.set(id, cl);
    // sectors the player is just arriving at catch up with the summary war they missed (the first window after a load or new game is taken as is)
    const prev = windowSectors; windowSectors = secs;
    if (prev && P) for (const si of secs) if (!prev.includes(si)) reconcileSector(si, gameDay());
    return contested;
  }
  if (contested) return contested;
  const rows = warRows(galaxy());
  contested = new Map(rows.slice(0, WAR.maxContested).sort((a, b) => a.id - b.id).map(r => [r.id, r.claim]));
  return contested;
}
/** Claimants of `sysId` (seeded owner first), or null when the system is not contested. */
export const claimants = (sysId: number): string[] | null =>
  (isScaled(galaxySize()) ? (sysId >= 0 && sysId < galaxy().length ? sectorWar(sectorOf(sysId)).get(sysId) : undefined) : contestedSystems().get(sysId)) ?? null;

/** Faction that holds `sysId` now: the seeded owner unless the galaxy diff overrides it. */
export function systemOwner(sysId: number): string {
  return P?.diff?.owner[String(sysId)] ?? galaxy()[sysId]?.faction ?? 'none';
}
/** Faction whose ships fly the lanes of `sysId` (traders, patrols). The arena's populate() should use this, not Sys.faction. */
export function trafficFaction(sysId: number): string { return systemOwner(sysId); }

const capOf = (f: string) => (isPirate(f) ? WAR.pirateCap : 100);

/** Control a sector's slow front pressure adds to its challengers' resting level (scaled galaxies only; the 180 galaxy has no sector mood). */
const FRONT_SWING = 5;
export const frontBias = (sysId: number, day: number): number => isScaled(galaxySize()) ? FRONT_SWING * sectorMood(sectorOf(sysId), day).front : 0;

/** Control of `faction` in `sysId`, 0..100. Untouched systems read their seeded values. */
export function controlOf(sysId: number, faction: string): number {
  const v = P?.diff?.strength[controlKey(sysId, faction)];
  if (v !== undefined) return v;
  const cl = claimants(sysId);
  if (!cl) return galaxy()[sysId]?.faction === faction ? 100 : 0;
  const i = cl.indexOf(faction);
  return i < 0 ? 0 : i === 0 ? Math.min(capOf(faction), WAR.ownerBase) : WAR.challengerBase + frontBias(sysId, gameDay());
}
function setControl(sysId: number, faction: string, v: number): void {
  P.diff.strength[controlKey(sysId, faction)] = Math.round(clamp(v, 0, capOf(faction)) * 100) / 100;
}

/** Challengers of the current owner in `sysId`, strongest first, with their control. */
export function challengers(sysId: number): { faction: string; control: number }[] {
  const cl = claimants(sysId); if (!cl) return [];
  const owner = systemOwner(sysId);
  return cl.filter(f => f !== owner).map(f => ({ faction: f, control: controlOf(sysId, f) })).sort((a, b) => b.control - a.control);
}

/** The faction on the offensive in `sysId` during the window containing `day`, if any, and the day its window began. */
export function offensive(sysId: number, day: number): { faction: string; since: number } | null {
  const cl = claimants(sysId); if (!cl) return null;
  const w = Math.floor(day / WAR.offensiveWindow); const h = hashStr(`off|${GALAXY_SEED}|${sysId}|${w}`);
  if ((h % 1000) / 1000 >= WAR.offensiveChance) return null;
  const owner = systemOwner(sysId); const att = cl.filter(f => f !== owner);
  return att.length ? { faction: att[(h >>> 10) % att.length], since: w * WAR.offensiveWindow } : null;
}

/** Takes `sysId` for the strongest challenger if it now leads the owner by the flip margin. Returns true on a flip. */
function checkFlip(sysId: number, day: number, byPlayer: boolean): boolean {
  const owner = systemOwner(sysId); const top = challengers(sysId)[0];
  if (!top || top.control <= controlOf(sysId, owner) + WAR.flipMargin) return false;
  const sys = galaxy()[sysId];
  if (sys.capital && isPirate(top.faction) && sys.faction !== top.faction) return false;
  const f = top.faction;
  if (f === sys.faction) delete P.diff.owner[String(sysId)]; else P.diff.owner[String(sysId)] = f;
  const off = offensive(sysId, day);
  const siege = off && off.faction === f ? day - off.since + 1 : 0;
  const h = hashStr(`${sysId}|${day}|${f}`);
  const text = f === sys.faction ? `${short(f)} forces retake ${sys.name}${siege > 1 ? ` after a ${numWord(siege)}-day counter-offensive` : ''}; ${short(owner)} units fall back.`
    : isPirate(f) ? `${short(f)} raiders seize ${sys.name}. ${short(owner)} patrols withdraw and the yards close.`
      : siege > 1 ? `${short(f)} forces take ${sys.name} after a ${numWord(siege)}-day siege.`
        : [`${short(f)} forces take ${sys.name} after weeks of border fighting.`, `${sys.name} falls to the ${short(f)}; ${short(owner)} garrisons surrender.`][h % 2];
  pushNews({ day, kind: 'war', sys: sysId, text: byPlayer ? `${text} Independent pilots tipped the balance.` : text });
  addEvent('war', sysId, day, WAR.flipEventDays);
  return true;
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen'];
const numWord = (n: number) => WORDS[n] ?? String(n);

/** One day of war in every contested system. Called by the world tick only. */
export function warDay(day: number): void {
  const g = galaxy();
  for (const [sysId, cl] of contestedSystems()) {
    const r = new RNG(`war|${GALAXY_SEED}|${day}|${sysId}`);
    const owner = systemOwner(sysId); const off = offensive(sysId, day);
    for (const f of cl) {
      let c = controlOf(sysId, f);
      if (f === owner) {
        c += (Math.min(capOf(f), WAR.ownerBase) - c) * WAR.ownerRegen;
        if (off) c -= WAR.offensivePush * 0.6 * r.range(0.4, 1.4);
      } else {
        const borders = g[sysId].links.filter(l => systemOwner(l) === f).length;
        c += (WAR.challengerBase + frontBias(sysId, day) - c) * WAR.challengerDecay + r.range(-1, 1) * WAR.drift * Math.max(0.5, borders);
        if (off?.faction === f) c += WAR.offensivePush * r.range(0.3, 1.5);
      }
      setControl(sysId, f, c);
    }
    checkFlip(sysId, day, false);
    refreshOwnership(sysId);
  }
  if (isScaled(galaxySize())) farWarDay(day);
}

/**
 * Summary-level war for sectors outside the detailed window (Addendum B4). Far sectors are not fought system by system, but whatever
 * the player left in the galaxy diff there does not freeze: each day every stored control value relaxes toward its resting level
 * (the same pull the detailed tick applies, minus the random walk, so entering the window continues the same curve), and a front
 * that has swung back retakes the system. Cost is the number of stored control values, never the size of the galaxy.
 */
export function farWarDay(day: number): void {
  const near = new Set(activeSectors(P?.sys ?? 0)); const touched = new Set<number>();
  for (const k of Object.keys(P.diff.strength)) {
    const sysId = parseInt(k, 10); const faction = k.slice(k.indexOf('|') + 1);
    if (!Number.isInteger(sysId) || sysId < 0 || sysId >= galaxy().length || near.has(sectorOf(sysId))) continue;
    const cl = claimants(sysId); const i = cl ? cl.indexOf(faction) : -1; if (i < 0) continue;
    const owner = systemOwner(sysId); const c = controlOf(sysId, faction);
    const rest = faction === owner ? Math.min(capOf(faction), WAR.ownerBase) : WAR.challengerBase + frontBias(sysId, day);
    setControl(sysId, faction, c + (rest - c) * (faction === owner ? WAR.ownerRegen : WAR.challengerDecay));
    touched.add(sysId);
  }
  for (const sysId of [...touched].sort((a, b) => a - b)) { checkFlip(sysId, day, false); refreshOwnership(sysId); }
}

/**
 * Entry reconciliation (Addendum B4): the sector map showed the free-running summary war (`farFront`) while the player was away; when
 * a sector enters the detailed window the systems it had changed hands become real. Systems the player already left a trace on
 * (owner override or stored control) are theirs and are skipped. Contested systems get control values that put the new holder
 * ahead, so the detailed tick continues from the same picture instead of snapping the front back.
 */
export function reconcileSector(si: number, day: number): void {
  const ff = farFront(si, day); const war = sectorWar(si);
  for (const [id, summaryRival] of [...ff.flips].sort((a, b) => a[0] - b[0])) {
    const key = String(id); if (P.diff.owner[key] !== undefined) continue;
    const cl = war.get(id);
    if (cl && cl.some(f => controlKey(id, f) in P.diff.strength)) continue;
    const seeded = galaxy()[id].faction;
    // a contested system can only be taken by one of its claimants (the map's rival may not border it by lane): the strongest stands in
    const rival = cl && !cl.includes(summaryRival) ? cl[1] : summaryRival;
    if (!rival || rival === seeded) continue;
    P.diff.owner[key] = rival;
    if (cl) for (const f of cl) setControl(id, f, f === rival ? WAR.ownerBase : f === seeded ? WAR.challengerBase + WAR.flipMargin : 0);
    refreshOwnership(id);
  }
}

/** Weekly front-line bulletin: the closest fight in the galaxy, if any challenger is near parity. */
export function warBulletin(day: number): void {
  let best: { sys: number; gap: number; f: string; c: number } | null = null;
  for (const sysId of contestedSystems().keys()) {
    const top = challengers(sysId)[0]; if (!top || top.control < 35) continue;
    const gap = controlOf(sysId, systemOwner(sysId)) - top.control;
    if (!best || gap < best.gap) best = { sys: sysId, gap, f: top.faction, c: top.control };
  }
  if (!best) return;
  const o = systemOwner(best.sys); const name = galaxy()[best.sys].name;
  pushNews({ day, kind: 'war', sys: best.sys, text: `Front line, ${name}: ${short(o)} control at ${Math.round(controlOf(best.sys, o))}%, ${short(best.f)} at ${Math.round(best.c)}%.` });
}

/** Moves control of `faction` in `sys` by `amount` (war contracts, player kills). Ignored outside contested systems. */
export function applyWarEffort(sys: number, faction: string, amount: number): void {
  if (!P || !Number.isInteger(sys) || !Number.isFinite(amount) || !FACTION[faction]) return;
  const cl = claimants(sys); if (!cl || !cl.includes(faction)) return;
  setControl(sys, faction, controlOf(sys, faction) + clamp(amount, -30, 30));
  checkFlip(sys, gameDay(), true);
  refreshOwnership(sys);
}

/**
 * Hands `systems` to `faction` for good (campaign endings, design 7.2 / 8.4): owner override in the diff, full control,
 * every other claimant's control zeroed, and one news item. A seeded owner getting its system back clears the override.
 */
export function claimSystems(systems: readonly number[], faction: string, text: string): void {
  if (!P || !FACTION[faction]) return;
  const g = galaxy(); let first = -1;
  for (const sys of systems) {
    if (!Number.isInteger(sys) || !g[sys]) continue;
    if (first < 0) first = sys;
    if (g[sys].faction === faction) delete P.diff.owner[String(sys)]; else P.diff.owner[String(sys)] = faction;
    for (const c of claimants(sys) ?? []) if (c !== faction) P.diff.strength[controlKey(sys, c)] = 0;
    P.diff.strength[controlKey(sys, faction)] = capOf(faction);
    refreshOwnership(sys);
  }
  if (first >= 0) pushNews({ day: gameDay(), kind: 'war', sys: first, text });
}
