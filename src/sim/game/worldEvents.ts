// Dynamic market events (design 10.2): famine, war, plague and booms change local demand for a few days and show
// in the news. Spawned and expired on day ticks only, from a day-seeded RNG; prices read eventPriceFactor().
import { FACTION, GALAXY_SEED } from '../../content/tables';
import { EVENTS } from '../../content/data/world';
import { RNG } from '../../core/util';
import { galaxy } from './galaxy';
import { activeSystems, galaxySize, isScaled, onGalaxyReset } from './galaxyScale';
import { WorldEvent, WorldEventKind } from './living';
import { P } from './state';
import { pushNews } from './news';
import { gameDay } from '../clock';

let inhabited: number[] | null = null;
onGalaxyReset(() => { inhabited = null; });
// Scaled galaxies roll events only near the player; the rest of the galaxy is summarised per sector (galaxyScale.ts).
const inhabitedSystems = () => isScaled(galaxySize()) ? activeSystems(P?.sys ?? 0).filter(s => FACTION[s.faction] && !FACTION[s.faction].pirate).map(s => s.id)
  : inhabited ??= galaxy().filter(s => FACTION[s.faction] && !FACTION[s.faction].pirate).map(s => s.id);

const active = (e: WorldEvent, day: number) => e.start <= day && e.until >= day;

/** Events active in `sysId` on `day` (today by default). */
export function eventsIn(sysId: number, day = gameDay()): WorldEvent[] {
  return P ? P.worldEvents.filter(e => e.sys === sysId && active(e, day)) : [];
}

/** Price multiplier the active events in `sysId` put on `cid`. */
export function eventPriceFactor(sysId: number, cid: string, day: number): number {
  if (!P?.worldEvents?.length) return 1;
  let f = 1;
  for (const e of P.worldEvents) if (e.sys === sysId && active(e, day)) f *= EVENTS.kinds[e.kind].price[cid] ?? 1;
  return f;
}

const TEXT: Record<WorldEventKind, (name: string) => string> = {
  famine: n => `Crop failures on ${n}: food prices soar as rationing begins.`,
  plague: n => `Quarantine declared in ${n} after an outbreak. Medicine is in short supply.`,
  boom: n => `Mining boom in ${n}: refineries pay top credit for ore and machinery.`,
  war: n => `Fighting near ${n} drives up demand for arms, alloys and medicine.`,
};

/** Starts an event (no-op if one of the same kind is already running there). */
export function addEvent(kind: WorldEventKind, sysId: number, start: number, days: number): void {
  if (!P || P.worldEvents.some(e => e.sys === sysId && e.kind === kind && e.until >= start)) return;
  P.worldEvents.push({ id: `${kind}|${sysId}|${start}`, kind, sys: sysId, start, until: start + days - 1 });
  if (P.worldEvents.length > 40) P.worldEvents.splice(0, P.worldEvents.length - 40);
  pushNews({ day: start, kind: 'event', sys: sysId, text: TEXT[kind](galaxy()[sysId].name) });
}

/** One day: expire finished events, maybe start a new one. */
export function eventsDay(day: number): void {
  P.worldEvents = P.worldEvents.filter(e => e.until >= day);
  const r = new RNG(`evt|${GALAXY_SEED}|${day}`);
  if (!r.chance(EVENTS.chance) || P.worldEvents.filter(e => active(e, day)).length >= EVENTS.maxActive) return;
  const sys = r.pick(inhabitedSystems());
  if (P.worldEvents.some(e => e.sys === sys)) return;
  const kinds = Object.keys(EVENTS.kinds) as WorldEventKind[];
  let x = r.next() * kinds.reduce((n, k) => n + EVENTS.kinds[k].w, 0), kind = kinds[0];
  for (const k of kinds) { x -= EVENTS.kinds[k].w; if (x <= 0) { kind = k; break; } }
  const [lo, hi] = EVENTS.kinds[kind].days;
  addEvent(kind, sys, day, r.int(lo, hi));
}
