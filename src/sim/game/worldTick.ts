// The world tick (ISL-25 M4). The living galaxy changes only here, one game day at a time: faction war, market events,
// the weekly bulletin, wingman wages, bounty decay and market-depth recovery. syncWorld() catches up from P.lastTick to
// gameDay() (at most TICK.catchUpCap days) and is idempotent, so every code path that moves gameDay() just calls it.
import { FACTION } from '../../content/tables';
import { TICK, WAGES, WAR } from '../../content/data/world';
import { cr } from '../../core/util';
import { awayCharges, gameDay, isAwayDay, pulse } from '../clock';
import { bus } from '../../core/events';
import { galaxy } from './galaxy';
import { P, addCredits, logLine } from './state';
import { pushNews } from './news';
import { crewDay, jobsDay, storageDay } from './assets';
import { basesDay } from './bases';
import { gatesDay } from './gateways';
import { settleJobs } from './jobs';
import { warDay, warBulletin, applyWarEffort, claimants, contestedSystems, controlOf, systemOwner } from './war';
import { patrolDay, onShipLost } from './patrol';
import { eventsDay } from './worldEvents';
import { pruneDepth } from './market';
import { commitCrime, decayBounties, legalStatus, valueOfSize } from './law';
import { registerCodexHandlers } from './codex';
import { registerEndgameHandlers } from './endgame';
import { registerExplorationHandlers } from './exploration';
import { registerCrewHooks } from './crewHooks';


let ticking = false;
/** What the last catch-up did: days advanced, days actually simulated, and how many of them were an absence. For the welcome-back note and perf checks. */
export const lastCatchUp = { days: 0, ticked: 0, away: 0, ms: 0 };

/** Processes every day from P.lastTick+1 to the galaxy day. Idempotent; call whenever the world should be current. */
export function syncWorld(): void {
  if (!P || ticking) return;
  pulse(); // finds an absence (app closed, tab suspended) before the days are ticked
  settleJobs(); // industry jobs run on the wall clock, not on day ticks (ISL-66)
  const day = gameDay();
  if (!(day > P.lastTick)) return;
  ticking = true;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  try {
    const from = Math.max(P.lastTick + 1, day - TICK.catchUpCap + 1);
    const skipped = from - P.lastTick - 1;
    if (skipped > 0) summarySkip(P.lastTick + 1, from - 1);
    let away = 0;
    for (let d = from; d <= day; d++) { if (isAwayDay(d)) away++; tickDay(d); }
    lastCatchUp.days = day - P.lastTick; lastCatchUp.ticked = day - from + 1; lastCatchUp.away = away;
    lastCatchUp.ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
    P.lastTick = day;
    if (skipped >= 30) pushNews({ day, kind: 'player', text: `The galaxy moved on without you: ${(skipped / 365.25).toFixed(1)} years of wars, markets and news passed.` });
  } finally { ticking = false; }
}

/**
 * Skims the days a long absence would otherwise drop (a multi-year sub-light trip, ISL-64): the faction war runs at an even stride of at most
 * TICK.summarySteps ticks (control relaxes to its resting level and fronts flip as they would), market depth recovers, and syncWorld
 * reports how long the galaxy moved on. Deterministic in the day numbers, bounded in cost whatever the length.
 */
export function summarySkip(first: number, last: number): void {
  const n = last - first + 1; if (n < 1) return;
  const stride = Math.max(1, Math.ceil(n / TICK.summarySteps));
  for (let d = first + stride - 1; d <= last; d += stride) warDay(d);
  warDay(last);
  pruneDepth(last);
  // Stations and outposts keep running through the skipped span: the last TICK.catchUpCap chargeable days settle (away days count only where the
  // offline rules charge them), so upkeep and production accrue at a bounded cost however long the haul.
  const days: number[] = [];
  for (let d = last; d >= first && days.length < TICK.catchUpCap; d--) if (!isAwayDay(d) || awayCharges(d)) days.push(d);
  for (const d of days.reverse()) { basesDay(d); gatesDay(d); }
}

function tickDay(day: number): void {
  warDay(day);
  eventsDay(day);
  patrolDay(day, contestedSystems().keys(), id => controlOf(id, systemOwner(id)));
  if (day % 7 === 0) warBulletin(day);
  payWages(day);
  crewDay(day);
  storageDay(day);
  jobsDay(day);
  basesDay(day);
  gatesDay(day);
  decayBounties();
  pruneDepth(day);
}

const unpaidKey = (id: string) => `unpaid|${id}`;
/** Unpaid days owed to a wingman (kept in P.looted: the Wingman record has no field for it). */
export const unpaidDays = (id: string) => P.looted[unpaidKey(id)] ?? 0;

/** Pays each wingman's daily wage in fleet order. Credits never go below 0; three unpaid days and the pilot walks. */
export function payWages(day: number): void {
  const away = isAwayDay(day);
  if (away && !awayCharges(day)) return; // on leave: no wage accrues beyond the cap
  for (const w of P.fleet.slice()) {
    if (w.wage <= 0) continue;
    if (away) { if (P.credits >= w.wage) addCredits(-w.wage); continue; } // on leave: pay what you can, nobody walks
    if (P.credits >= w.wage) { addCredits(-w.wage); delete P.looted[unpaidKey(w.id)]; continue; }
    const n = unpaidDays(w.id) + 1;
    if (n < WAGES.dismissAfter) { P.looted[unpaidKey(w.id)] = n; continue; }
    P.fleet = P.fleet.filter(x => x !== w); delete P.looted[unpaidKey(w.id)];
    logLine(`${w.name} left the wing after ${n} unpaid days`);
    pushNews({ day, kind: 'player', text: `${w.name} quits ${P.name}'s wing after ${n} days without pay (${cr(w.wage)} a day owed).` });
  }
}

/** A player kill: the victim's faction loses control in the current system, and a lawful victim is a crime. */
export function onPlayerKill(faction: string, size: number): void {
  if (!P || !FACTION[faction]) return;
  if (claimants(P.sys)?.includes(faction)) applyWarEffort(P.sys, faction, -WAR.killShift * Math.max(1, size));
  if (!FACTION[faction].pirate) commitCrime('murder', faction, P.sys, valueOfSize(size));
}

/** Arrival in a system: catch the world up, and entering a capital while wanted there is trespass. */
function onArrive(sysId: number): void {
  syncWorld();
  const s = galaxy()[sysId]; const f = s && FACTION[s.faction];
  if (s?.capital && f && !f.pirate && legalStatus(s.faction) === 'wanted') commitCrime('trespass', s.faction, sysId);
}

/** Subscribes the world's bus handlers (player kills -> war and law, arrivals -> tick, docking and arrival -> codex). Returns the unsubscribe function. */
export function registerWorldHandlers(): () => void {
  const offs = [
    bus.on('shipDestroyed', e => { if (e.byPlayer) onPlayerKill(e.faction, e.size); if (P) onShipLost(P.sys, e.faction); }),
    bus.on('jumpArrived', e => onArrive(e.systemId)),
    registerCodexHandlers(),
    registerEndgameHandlers(), // ISL-60: hulls flown
    registerExplorationHandlers(), // ISL-60: scan on arrival
    registerCrewHooks(), // ISL-27: marines feed boarding strength, scientists scan strength
  ];
  return () => { for (const o of offs) o(); };
}
