// Procedural contracts in the game (ISL-144, Addendum E5). The content layer (src/content/gen/missions.ts) is pure; this file is
// the sim side: it builds the world view from the real galaxy, turns generated missions into `Mission` records, feeds player
// events (dock, scan, kill) to the objective checker, applies twists and rewards, and keeps arc state in the save.
// Rules live here and in content/, never in the UI (Addendum D).
import { makeName, RNG } from '../../core/util';
import { COMMODITY, FACTION, SHIPS, SHIP } from '../../content/tables';
import { bus } from '../../core/events';
import { addXp, perkFx } from '../progression';
import { XP } from '../../content/data/progression';
import { ARC_LIMITS, REWARD_CEILING } from '../../content/data/missionGen';
import {
  ArcState, GenBody, GenMission, GenSite, GenStep, GenSystem, GenWorld, StepEvent, arcTheme, archetype, boardEpoch, complication, generateArcStep, generateBoard, stepSatisfied, twistOf, twistText,
} from '../../content/gen/missions';
import { GenCache } from '../../content/gen/cache';
import { Site, galaxy, allSites, systemDetail, GALAXY_SEED } from './galaxy';
import { galaxySize, onGalaxyReset } from './galaxyScale';
import { systemOwner } from './war';
import { GenInfo, Mission, P, addCredits, adjustRep, cargoFree, logLine, paxUsed, removeCargo, stats } from './state';
import { gameDay } from '../clock';

/** Systems within `maxJumps` lane jumps of `from`, excluding it (breadth first). */
export function nearbySystems(from: number, maxJumps: number): { id: number; jumps: number }[] {
  const g = galaxy(); const seen = new Map<number, number>([[from, 0]]); const q = [from];
  while (q.length) { const c = q.shift()!; const d = seen.get(c)!; if (d >= maxJumps) continue; for (const l of g[c].links) if (!seen.has(l)) { seen.set(l, d + 1); q.push(l); } }
  return [...seen].filter(([id]) => id !== from).map(([id, jumps]) => ({ id, jumps }));
}

// ---------------------------------------------------------------- the world view

const GEN_REACH = 4;
const asSite = (s: Site): GenSite => ({ id: s.id, name: s.name, kind: s.kind, econ: s.econ, services: s.services, tech: s.tech, faction: s.faction, sysId: s.sysId });
// Compact per-system memo: only the fields the generator reads, so a board that looks at a dozen systems does not churn the 48-entry detail cache.
const compact = new GenCache<{ sites: GenSite[]; bodies: GenBody[] }>(4096);
const compactOf = (sysId: number) => compact.get(`${sysId}|${systemOwner(sysId)}|${galaxySize()}`, () => {
  const det = systemDetail(sysId);
  return { sites: det.bodies.flatMap(b => b.sites).map(asSite), bodies: det.bodies.filter(b => b.kind === 'planet' || b.kind === 'moon').map(b => ({ id: b.id, name: b.name, sysId })) };
});
onGalaxyReset(() => compact.clear());

const hullOf = (s: typeof SHIPS[number]) => ({ id: s.id, name: s.name, cls: s.cls, cost: s.cost, size: s.size, sizeClass: s.sizeClass });
const isPirateHull = (s: typeof SHIPS[number]) => s.faction === 'redwake' || (!s.faction && s.role === 'war');

/** The generator's view of `site` and its surroundings. Detail of other systems is read only when the generator chooses them. */
export function worldFor(site: GenSite): GenWorld {
  const g = galaxy();
  const sysOf = (id: number, jumps: number): GenSystem => ({ id, name: g[id].name, faction: systemOwner(id), danger: g[id].danger, tech: g[id].tech, dark: !!g[id].dark, jumps });
  return {
    seed: GALAXY_SEED, site, system: sysOf(site.sysId, 0), near: nearbySystems(site.sysId, GEN_REACH).map(n => sysOf(n.id, n.jumps)),
    sitesOf: id => compactOf(id).sites, bodiesOf: id => compactOf(id).bodies,
    faction: id => FACTION[id], good: id => COMMODITY[id],
    hulls: (max, pirate) => SHIPS.filter(s => s.role === 'war' && !s.variantOf && s.size <= max && (pirate ? isPirateHull(s) : true)).map(hullOf),
    hull: id => { const s = SHIP[id]; return s ? hullOf(s) : undefined; },
    person: r => makeName(r as RNG),
  };
}

// ---------------------------------------------------------------- boards

const boards = new GenCache<GenMission[]>(64);
const arcSteps = new GenCache<GenMission | null>(32);
onGalaxyReset(() => { boards.clear(); arcSteps.clear(); });

/** Fills the top-level fields of `m` that mirror step `i` (the board, the sensor markers and the arena read these). */
export function setStep(m: Mission, i: number): void {
  const gi = m.gen!; const st = gi.steps[i]; gi.at = i;
  m.destSys = st.sys; m.destName = st.k === 'kill' ? st.sysName : `${st.place}, ${st.sysName}`;
  delete m.destSite; delete m.cargo; delete m.pax; delete m.bodyId; delete m.targetName; delete m.targetShip;
  if (st.k === 'dock' || st.k === 'carry' || st.k === 'pax' || st.k === 'bring') m.destSite = st.site;
  if (st.k === 'carry') m.cargo = { ...st.cargo! };
  if (st.k === 'pax') m.pax = st.pax;
  if (st.k === 'scan') m.bodyId = st.body;
  if (st.k === 'kill') { m.targetName = st.target; m.targetShip = st.ship; }
}

export function toMission(g: GenMission, day: number): Mission {
  const info: GenInfo = { a: g.arch, c: g.comps, tw: g.twist, at: 0, steps: g.steps.map(s => ({ ...s })), patron: g.patron, role: g.role, trk: g.track, fx: g.fx, ...(g.arc ? { arc: { ...g.arc } } : {}) };
  const m: Mission = { id: g.id, type: 'gen', title: g.title, desc: g.desc, faction: g.faction, reward: g.reward, deadline: day + g.days, destSys: g.steps[0].sys, destName: '', gen: info };
  if (g.minRank > 1) m.minRank = g.minRank;
  setStep(m, 0);
  return m;
}

/** The generated contracts `site` posts today. Cached per board period; deterministic from the galaxy seed, the site and the period. */
export function genBoard(site: Site): Mission[] {
  if (!site.services.includes('missions') || !FACTION[site.faction]) return [];
  const epoch = boardEpoch(gameDay());
  const list = boards.get(`${site.id}|${epoch}|${site.faction}|${galaxySize()}`, () => generateBoard(worldFor(asSite(site)), epoch));
  const day = gameDay();
  return list.map(g => toMission(g, day)).filter(m => !P.taken[m.id]);
}

/** The next contract of every arc waiting at `site` (the station where the previous step ended). */
export function genFollowUps(site: Site): Mission[] {
  if (!site.services.includes('missions')) return [];
  const out: Mission[] = []; const day = gameDay();
  for (const arc of P.arcs) {
    if (arc.site !== site.id || day - arc.d > ARC_LIMITS.lapseDays) continue;
    const g = arcSteps.get(`${arc.id}|${arc.n}|${galaxySize()}`, () => generateArcStep(worldFor(asSite(site)), arc) ?? null);
    if (g && !P.taken[g.id] && !P.missions.some(m => m.id === g.id)) out.push(toMission(g, day));
  }
  return out;
}

// ---------------------------------------------------------------- accepting

/** True when finishing the contract needs a survey scanner. */
export const needsScanner = (m: Mission): boolean => !!m.gen?.steps.some(s => s.k === 'scan');

// ---------------------------------------------------------------- progress

export const currentStep = (m: Mission): GenStep | undefined => m.gen?.steps[m.gen.at];

/** Why step `st` cannot be loaded now ('' if it can). `m` is excluded from the totals, since its own current step is being replaced. */
export function stepBlock(m: Mission, st: GenStep): string {
  if (st.k === 'carry' && st.cargo) {
    const own = m.cargo?.qty ?? 0;
    if (st.cargo.qty > cargoFree() + own) return `Not enough cargo space for ${st.cargo.qty} t`;
  }
  if (st.k === 'pax' && st.pax) {
    const own = m.pax ?? 0;
    if (st.pax > stats().cabins - paxUsed() + own) return `Not enough cabins for ${st.pax} passengers`;
  }
  return '';
}

/** Why a generated contract cannot be accepted: the tightest step anywhere in it must fit (a later step cannot be left unloadable). */
export function genAcceptBlock(m: Mission): string {
  for (const st of m.gen?.steps ?? []) { const b = stepBlock({ ...m, cargo: undefined, pax: undefined }, st); if (b) return b; }
  return '';
}

/** Advances `m` one step; the last step finishes it. Returns the messages. */
function advance(m: Mission): string[] {
  const gi = m.gen!; const st = gi.steps[gi.at];
  if (gi.at + 1 >= gi.steps.length) {
    if (st.k === 'bring') removeCargo(st.cargo!.id, st.cargo!.qty);
    return [finishGen(m)];
  }
  const blocked = stepBlock(m, gi.steps[gi.at + 1]);
  if (blocked) return [`${m.title}: ${blocked}. Make room and dock again to continue.`];
  if (st.k === 'bring') removeCargo(st.cargo!.id, st.cargo!.qty);
  setStep(m, gi.at + 1);
  bus.emit('missionUpdated', { id: m.id, state: 'accepted' });
  return [`${m.title}: step ${gi.at} of ${gi.steps.length} done. Next: ${gi.steps[gi.at].txt}`];
}

/** Feeds a player event to every active generated contract. Returns messages for the player. */
export function genEvent(ev: StepEvent): string[] {
  const msgs: string[] = [];
  for (const m of P.missions.slice()) {
    if (m.type !== 'gen' || !m.gen || m.done || m.deadline < gameDay()) continue;
    const st = m.gen.steps[m.gen.at]; if (!st || !stepSatisfied(st, ev)) continue;
    msgs.push(...advance(m));
  }
  return msgs;
}
export const genDock = (site: Site): string[] => genEvent({ e: 'dock', site: site.id, cargo: P.cargo });
export const genScan = (bodyId: string): string[] => genEvent({ e: 'scan', body: bodyId });
/** The arena destroyed the ship of mission `m`'s kill step. */
export function genKilled(m: Mission): string {
  const st = currentStep(m); if (!m.gen || !st || st.k !== 'kill') return '';
  return advance(m).join(' ');
}
/** True when a scan of `bodyId` would advance a contract the body panel can offer to log (the body is already surveyed). */
export const wantsScan = (bodyId: string): boolean => P.missions.some(m => m.type === 'gen' && !m.done && currentStep(m)?.k === 'scan' && currentStep(m)!.body === bodyId);

// ---------------------------------------------------------------- completion

/** What the player is paid for `m` before the twist: the stored reward times the perk for its kind of work. */
export const genBasePay = (m: Mission): number => Math.round(m.reward * (perkFx(P)[m.gen!.fx] as number));

/** What a generated contract credits on completion: reward x perk x twist, clamped to REWARD_CEILING (ISL-199). */
export const genPay = (m: Mission): number => Math.min(REWARD_CEILING, Math.round(genBasePay(m) * (twistOf(m.gen!.tw)?.pay ?? 1)));

export function finishGen(m: Mission): string {
  const gi = m.gen!; const f = FACTION[m.faction]; const tw = twistOf(gi.tw);
  const pay = genPay(m);
  addCredits(pay); adjustRep(m.faction, ((gi.fx === 'bounty' ? 4 : 2) + (tw?.rep ?? 0)) * perkFx(P).repGain);
  P.missions = P.missions.filter(x => x.id !== m.id);
  bus.emit('missionUpdated', { id: m.id, state: 'complete' });
  addXp(P, gi.trk, XP.mission + m.reward * XP.missionPerCredit);
  logLine(`Completed "${m.title}" for ${pay.toLocaleString()} cr`);
  const lines = [`Mission complete: ${m.title} (+${pay.toLocaleString()} cr)`];
  const t = twistText(gi.tw, gi.patron, f?.short ?? ''); if (t) lines.push(t);
  if (gi.arc) lines.push(arcProgress(m));
  return lines.join(' ');
}

/** Records arc progress after a step completes: the next step waits at the station where this one ended. */
function arcProgress(m: Mission): string {
  const a = m.gen!.arc!; const last = m.gen!.steps[m.gen!.steps.length - 1];
  P.arcs = P.arcs.filter(x => x.id !== a.id);
  const th = arcTheme(a.th);
  if (a.n >= a.of) return `${th?.name ?? 'The thread'} is complete.`;
  const arc: ArcState = { id: a.id, th: a.th, n: a.n, of: a.of, sys: last.sys, site: last.site ?? '', f: m.faction, d: gameDay() };
  if (!arc.site) return '';
  P.arcs.push(arc);
  if (P.arcs.length > ARC_LIMITS.maxActive) P.arcs.sort((x, y) => y.d - x.d).length = ARC_LIMITS.maxActive;
  return `${m.gen!.patron} has more work at ${last.place} (${a.n}/${a.of} of ${th?.name ?? 'the thread'}).`;
}

/** Drops arcs nobody picked up in time. Cheap; the world tick may call it. */
export function lapseArcs(): void { const day = gameDay(); P.arcs = P.arcs.filter(a => day - a.d <= ARC_LIMITS.lapseDays); }

export const complicationNames = (m: Mission): string[] => (m.gen?.c ?? []).map(id => complication(id)?.id ?? id);
export const archetypeGoal = (m: Mission): string => archetype(m.gen?.a ?? '')?.goal ?? '';
