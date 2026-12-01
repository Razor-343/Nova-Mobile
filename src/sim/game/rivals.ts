// ISL-50 (addendum A1): named rival pilots with memory. A RivalDef is a template; the instance (ship fit, skill, home
// system) comes from the galaxy seed + id, so only the memory is saved (P.story.rivals). Memory moves on RivalEvents
// and the grudge (-100..100) shapes what they say and how they fight. Killed rivals stay dead. Pure and deterministic:
// the same seed, day and history give the same encounter, line and behaviour.
import { FACTION, GALAXY_SEED, SHIP, MODULE, autoFit } from '../../content/tables';
import type { RivalDef, RivalEvent, RivalMemory } from '../../content/schema';
import { clamp, hashStr } from '../../core/util';
import { galaxy } from './galaxy';
import { galaxySize, isScaled, storyPool } from './galaxyScale';
import { P, rep } from './state';
import { emptyRivalMemory } from './storyState';
import { story, rivalDef } from './storyContent';
import { systemOwner } from './war';
import { gameDay } from '../clock';

export interface RivalInstance {
  id: string; def: RivalDef; seed: number;
  ship: string; mods: string[];
  /** 1..10, as wingmen: scales accuracy and reaction in the arena. */
  skill: number;
  /** A system in their patrol space (nearest the start of the seeded order); where news and bounty boards place them. */
  home: number;
}

const seedOf = (id: string) => hashStr(`rival|${GALAXY_SEED}|${id}`);

/** The seeded instance of rival `id`, or null when no such rival exists. */
export function rivalInstance(id: string): RivalInstance | null {
  const def = rivalDef(id); if (!def) return null;
  const seed = seedOf(id); const hull = SHIP[def.ship];
  const mods = def.mods?.filter(m => MODULE[m]).length ? def.mods.filter(m => MODULE[m]) : hull ? autoFit(hull, Math.max(2, hull.tech), seed) : [];
  const g = galaxy(); const space = (isScaled(galaxySize()) ? storyPool() : g).filter(s => def.patrols.includes(s.faction));
  return { id, def, seed, ship: def.ship, mods, skill: 4 + (seed % 5), home: space.length ? space[seed % space.length].id : seed % g.length };
}

/** Saved memory of `id` (a fresh, unsaved record when they have never been met). */
export const rivalMemory = (id: string): RivalMemory => P.story.rivals[id] ?? emptyRivalMemory();
export const rivalAlive = (id: string): boolean => !!rivalDef(id) && !rivalMemory(id).killed;

/** Grudge shift per event, from the rival's side: being spared or helped softens them, robbery and insults harden them. */
export const GRUDGE: Record<RivalEvent, number> = { met: 0, spared: -20, killed: 0, fled: 10, robbed: 30, helped: -30, insulted: 15 };

/** Records `ev` against rival `id` in `sysId` today. Ignored for unknown rivals and for anything after their death. */
export function noteRivalEvent(id: string, ev: RivalEvent, sysId: number = P.sys): RivalMemory | null {
  if (!rivalDef(id)) return null;
  const m = { ...rivalMemory(id) };
  if (m.killed) return m;
  if (ev === 'killed') m.killed = true; else m[ev] += 1;
  m.grudge = clamp(m.grudge + GRUDGE[ev], -100, 100);
  m.lastSys = sysId; m.lastDay = gameDay();
  P.story.rivals[id] = m;
  return m;
}
/** The player lets a beaten rival go (hail panel). */
export const spareRival = (id: string) => noteRivalEvent(id, 'spared');

export type LineBucket = keyof RivalDef['lines'];
/**
 * Which list a hail comes from, checked in order:
 *   first meeting -> first; their faction hostile to you (<= -30) and the list exists -> killedAlly;
 *   grudge >= 40 after a robbery -> robbed; grudge <= -30 after help -> helped; spared before -> spared;
 *   fled before -> fled; otherwise -> first (rotated, so a repeat meeting still reads differently).
 */
export function lineBucket(def: RivalDef, m: RivalMemory): LineBucket {
  if (m.met === 0) return 'first';
  if (def.lines.killedAlly?.length && rep(def.faction) <= -30) return 'killedAlly';
  if (m.robbed > 0 && m.grudge >= 40) return 'robbed';
  if (m.helped > 0 && m.grudge <= -30) return 'helped';
  if (m.spared > 0) return 'spared';
  if (m.fled > 0) return 'fled';
  return 'first';
}
const pickLine = (id: string, def: RivalDef, bucket: LineBucket, n: number): string => {
  const list = def.lines[bucket]?.length ? def.lines[bucket]! : def.lines.first;
  return list.length ? list[hashStr(`${seedOf(id)}|${bucket}|${n}`) % list.length] : '';
};

export interface RivalBehaviour {
  /** Opens fire on sight. A rival the player has helped enough just hails. */
  hostile: boolean;
  /** 0..1: how hard they press (hunt at any range above 0.6). */
  aggression: number;
  /** Hull fraction at which they break off and run. A deep grudge fights almost to the end. */
  fleeAt: number;
  bucket: LineBucket; line: string;
}
export function rivalBehaviour(id: string): RivalBehaviour | null {
  const def = rivalDef(id); if (!def) return null;
  const m = rivalMemory(id); const bucket = lineBucket(def, m);
  return {
    hostile: m.grudge > -40, aggression: clamp(0.5 + m.grudge / 200, 0, 1), fleeAt: clamp(0.3 - m.grudge / 500, 0.1, 0.5),
    bucket, line: pickLine(id, def, bucket, m.met),
  };
}
/** What they say when they break off beaten. */
export function beatenLine(id: string): string {
  const def = rivalDef(id); return def ? pickLine(id, def, 'beaten', rivalMemory(id).fled) : '';
}

/** Chance per arrival (percent) that a rival patrolling this space turns up, and the days between their appearances. */
export const RIVAL_CHANCE = 30;
export const RIVAL_COOLDOWN = 3;

/**
 * The rival who turns up when the player arrives in `sysId` on `day`, or null. Candidates are living rivals whose
 * `patrols` include the faction holding the system now and who were not seen in the last RIVAL_COOLDOWN days.
 */
export function rivalEncounter(sysId: number, day: number): string | null {
  const owner = systemOwner(sysId); if (!FACTION[owner] && owner !== 'none') return null;
  const roll = (id: string) => hashStr(`rivalmeet|${GALAXY_SEED}|${id}|${sysId}|${day}`);
  const cands = story().rivals.filter(r => {
    const m = rivalMemory(r.id);
    return !m.killed && r.patrols.includes(owner) && !!SHIP[r.ship] && (m.met === 0 || day - m.lastDay >= RIVAL_COOLDOWN);
  }).sort((a, b) => roll(a.id) - roll(b.id) || (a.id < b.id ? -1 : 1));
  const hit = cands.find(r => roll(r.id) % 100 < RIVAL_CHANCE);
  return hit ? hit.id : null;
}
