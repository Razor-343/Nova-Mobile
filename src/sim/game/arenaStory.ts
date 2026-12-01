// ISL-50: campaign and rival ships in the live arena. campaign.storySpawns() says what an objective needs in this
// system; this file puts those ships in with the existing Arena.spawn API, watches them, and reports back through
// campaign.storyEvent() and rivals.noteRivalEvent(). The arena calls three hooks: load, every STORY_TICKS steps, death.
import { FACTION, SHIP } from '../../content/tables';
import type { AIRole } from './types';
import type { Arena, SimShip } from './arena';
import { TAU } from '../../core/util';
import { SIM_DT } from '../units';
import { P } from './state';
import { storyEvent, storySpawns, StoryRole, StorySpawn } from './campaign';
import { beatenLine, noteRivalEvent, rivalBehaviour, rivalEncounter } from './rivals';
import { rivalDef } from './storyContent';
import { spawnStronghold, strongholdShipDestroyed, voidStormStep } from './endgame';
import { gameDay } from '../clock';

/** What a story ship is for. Set on SimShip.story. */
export interface StoryTag { mission: string | null; role: StoryRole | 'rival'; rival?: string; wave?: number; fleeAt?: number; fled?: boolean; done?: boolean; }

/** Steps between story checks (twice a second). */
export const STORY_TICKS = 30;
/** How close (gu) the player must come to a disabled prize to board it. */
export const BOARD_RANGE = 400;

const AI_ROLE: Record<StoryRole, AIRole> = { target: 'pirate', board: 'pirate', raider: 'pirate', wave: 'pirate', blockade: 'patrol', escort: 'trader' };
const hostileRole = (r: StoryRole) => r !== 'escort';

function around(a: Arena, d: number): [number, number] {
  const p = a.player, ang = a.rng.range(0, TAU);
  return [p.x + Math.cos(ang) * d, p.z + Math.sin(ang) * d];
}
const room = (a: Arena) => a.ships.length < a.budgets.maxShips;
/** Story ships per arena, kept here because the arena drops dead ships from `ships` every step. Reset on load. */
const registry = new WeakMap<Arena, SimShip[]>();
const track = (a: Arena, s: SimShip) => { const l = registry.get(a); if (l) l.push(s); else registry.set(a, [s]); return s; };
/** The story ships of this system visit, dead ones included. */
export const storyShips = (a: Arena): readonly SimShip[] => registry.get(a) ?? [];

function attack(s: SimShip, tgt: SimShip, hunt: boolean): void {
  s.angry = true; s.hunt = hunt;
  if (s.ai) { s.ai.tgt = tgt; s.ai.state = 'attack'; }
}

/** Spawns one StorySpawn group. Returns the ships made. */
export function spawnGroup(a: Arena, sp: StorySpawn, have = 0): SimShip[] {
  if (sp.rival) { if (have) return []; const s = spawnRival(a, sp.rival, sp.mission); return s ? [s] : []; }
  if (!FACTION[sp.faction]) return [];
  const out: SimShip[] = [];
  const hull = sp.ship ? SHIP[sp.ship] : undefined;
  const convoy = sp.role === 'raider' ? storyShips(a).filter(s => !s.dead && s.story?.mission === sp.mission && s.story.role === 'escort') : [];
  for (let i = have; i < sp.count && room(a); i++) {
    const [x, z] = around(a, sp.role === 'escort' ? 300 + i * 120 : sp.role === 'blockade' ? 1400 : 2200);
    const s = a.spawn(AI_ROLE[sp.role], sp.faction, x, z, hull);
    s.story = { mission: sp.mission, role: sp.role, wave: sp.wave }; s.bounty = 0;
    if (sp.name) s.name = sp.count > 1 ? `${sp.name} ${i + 1}` : sp.name;
    if (sp.role === 'escort') s.ai = null; // the convoy holds station while the raiders come to it
    else if (sp.role === 'raider' && convoy.length) attack(s, convoy[i % convoy.length], true);
    else if (hostileRole(sp.role)) attack(s, a.player, sp.role !== 'blockade');
    out.push(track(a, s));
  }
  return out;
}

/** Brings rival `id` into the system (a bounty target when `mission` is set). Hails with the line their memory picks. */
export function spawnRival(a: Arena, id: string, mission: string | null): SimShip | null {
  const def = rivalDef(id); const beh = rivalBehaviour(id); const hull = def && SHIP[def.ship];
  if (!def || !beh || !hull || !FACTION[def.faction] || !room(a)) return null;
  const [x, z] = around(a, 2000);
  const s = a.spawn('pirate', def.faction, x, z, hull);
  s.name = def.callsign ? `${def.name} "${def.callsign}"` : def.name; s.bounty = 0;
  s.story = { mission, role: mission ? 'target' : 'rival', rival: id, fleeAt: beh.fleeAt };
  if (beh.hostile || mission) attack(s, a.player, beh.aggression > 0.6);
  noteRivalEvent(id, 'met', a.det.sys.id);
  if (beh.line) a.on.toast(`${def.name}: "${beh.line}"`);
  return track(a, s);
}

/** Arena.load hook: objective ships for this system, then perhaps a rival on patrol. */
export function spawnStory(a: Arena): void {
  registry.set(a, []);
  if (!P.story) return;
  const sys = a.det.sys.id;
  for (const sp of storySpawns(sys)) spawnGroup(a, sp);
  const here = new Set(storyShips(a).map(s => s.story?.rival).filter(Boolean));
  // No ambient rival while the player is still in the opening: a hail pauses the game, which would ambush a new pilot.
  const id = P.story.act >= 2 || P.story.flags.includes('a1_01_dead_letter_done') ? rivalEncounter(sys, gameDay()) : null;
  if (id && !here.has(id)) spawnRival(a, id, null);
  spawnStronghold(a); // ISL-60: a live Ashen Court stronghold in this system (endgame.ts)
}

/** Ships already made (dead ones included) for a group, so a group is never spawned twice. */
const made = (a: Arena, sp: StorySpawn) => storyShips(a).filter(s => s.story?.mission === sp.mission && (sp.rival ? s.story.rival === sp.rival : s.story.role === sp.role && s.story.wave === sp.wave)).length;
/** Completes any required group the ship budget left short (a convoy before its raiders), once room frees up. */
function topUp(a: Arena): void {
  if (!room(a)) return;
  for (const sp of storySpawns(a.det.sys.id)) {
    const have = made(a, sp);
    if (have < (sp.rival ? 1 : sp.count)) { spawnGroup(a, sp, have); if (!room(a)) return; }
  }
}

const toast = (a: Arena, msgs: string[]) => { for (const m of msgs) a.on.toast(m); };

/** Arena step hook (every STORY_TICKS): rivals breaking off, prizes boarded, convoys through, battle waves. */
export function storyStep(a: Arena): void {
  if (!P.story) return;
  voidStormStep(a, STORY_TICKS * SIM_DT); // ISL-60: void storms in the gate region (endgame.ts)
  const p = a.player;
  const groups = new Map<string, SimShip[]>();
  for (const s of storyShips(a)) {
    const t = s.story; if (!t) continue;
    if (t.mission) { const g = groups.get(t.mission) ?? []; g.push(s); groups.set(t.mission, g); }
    if (s.dead) continue;
    if (t.rival && !t.fled && t.fleeAt !== undefined && (s.hull / s.st.hullMax < t.fleeAt || s.ai?.state === 'flee')) {
      t.fled = true; s.angry = false; s.hunt = false;
      if (s.ai) { s.ai.state = 'flee'; s.ai.tgt = null; }
      noteRivalEvent(t.rival, 'fled', a.det.sys.id);
      const line = beatenLine(t.rival); if (line) a.on.toast(`${rivalDef(t.rival)?.name}: "${line}"`);
    }
    if (t.role === 'board' && !t.done && s.crippled && (s.x - p.x) ** 2 + (s.z - p.z) ** 2 < BOARD_RANGE * BOARD_RANGE) {
      t.done = true; toast(a, storyEvent(t.mission!, 'boarded'));
    }
  }
  for (const [mission, ships] of groups) {
    const alive = (r: StoryRole) => ships.filter(s => !s.dead && s.story!.role === r);
    const has = (r: StoryRole) => ships.some(s => s.story!.role === r);
    if (has('raider') && !alive('raider').length && alive('escort').length && !ships.some(s => s.story!.done)) {
      for (const s of ships) s.story!.done = true;
      toast(a, storyEvent(mission, 'escortDone'));
    }
    const waves = ships.filter(s => s.story!.role === 'wave' && !s.story!.done);
    const wsp = storySpawns(a.det.sys.id).find(x => x.mission === mission && x.role === 'wave');
    if (waves.length && waves.every(s => s.dead) && (!wsp || waves.length >= wsp.count)) { // a wave short of its ships is not cleared
      for (const s of waves) s.story!.done = true;
      toast(a, storyEvent(mission, 'waveCleared'));
    }
  }
  topUp(a);
}

/** Arena death hook for a ship with a story tag. */
export function storyShipDestroyed(a: Arena, s: SimShip, by: SimShip | null): void {
  strongholdShipDestroyed(a, s);
  const t = s.story; if (!t) return;
  if (t.rival) noteRivalEvent(t.rival, 'killed', a.det.sys.id);
  if (!t.mission) return;
  if (t.role === 'target') toast(a, storyEvent(t.mission, 'targetDown'));
  else if (t.role === 'escort') toast(a, storyEvent(t.mission, 'convoyLost'));
  void by;
}
