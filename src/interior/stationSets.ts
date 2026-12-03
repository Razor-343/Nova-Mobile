// Room sets of stations, bases and shipyards (ISL-186, Addendum E8). Pure data, checked by validateInteriorData() (tests/content/interior.test.ts).
// An NPC station is a spine with `bow` and `stern` caps and `sides` hanging off it, picked by the station type (galaxy.ts STATION_TYPES) and the services it
// offers. A player station is built from its modules (PLAYER_MODULE_ROOM). Interactive points come from the rooms (rooms.ts), not from here.
import { BASE_MODULES } from '../content/data/bases';
import { GATE_SIZES } from '../content/data/gateways';
import { SITE_SERVICES, STATION_TYPES } from '../sim/game/galaxy';
import { PANEL_TABS, ROOMS, type RoomType } from './rooms';
import { siteTabs } from '../ui/siteTabs';

export interface SideSpec {
  room: RoomType;
  /** The room exists only when the station offers one of these services (always, when absent). */
  svc?: readonly string[];
  /** Standing needed with the station's faction to go in; below it the door stays shut. */
  minRep?: number;
  /** The room is built only at this station upgrade level (ISL-195 profile, 0..3) or higher; always when absent or when the station has no profile. */
  minUpgrade?: number;
}
export interface StationSet {
  /** Size class 1..6: how big the rooms are drawn. */
  cls: number;
  /** Type colour blended with the faction colour for walls and trim. */
  tint: number;
  bow: RoomType; stern: RoomType;
  sides: SideSpec[];
  /** Standing needed for the bow cap (a restricted dock gallery). */
  bowMinRep?: number;
}

export const STATION_SETS: Record<string, StationSet> = {
  tradehub:     { cls: 3, tint: 0x4f8cc8, bow: 'concourse', stern: 'dockbay', sides: [{ room: 'market', svc: ['market'] }, { room: 'missions', svc: ['missions'] }, { room: 'cantina', svc: ['bar'] }, { room: 'outfitter', minUpgrade: 1, svc: ['outfit'] }, { room: 'servicedeck', svc: ['repair', 'fuel'] }] },
  shipyard:     { cls: 3, tint: 0x8fa8c8, bow: 'drydock', bowMinRep: 10, stern: 'dockbay', sides: [{ room: 'gallery', minUpgrade: 2, svc: ['shipyard'] }, { room: 'outfitter', minUpgrade: 1, svc: ['outfit'] }, { room: 'missions', svc: ['missions'] }, { room: 'market', svc: ['market'] }, { room: 'servicedeck', svc: ['repair', 'fuel'] }] },
  refinery:     { cls: 2, tint: 0xc8702a, bow: 'processing', stern: 'dockbay', sides: [{ room: 'market', svc: ['market'] }, { room: 'servicedeck', svc: ['repair', 'fuel'] }, { room: 'concourse' }] },
  research:     { cls: 2, tint: 0x7de0c0, bow: 'concourse', stern: 'dockbay', sides: [{ room: 'market', svc: ['market'] }, { room: 'missions', svc: ['missions'] }, { room: 'outfitter', minUpgrade: 1, svc: ['outfit'] }, { room: 'servicedeck', svc: ['fuel'] }, { room: 'park', minUpgrade: 2 }] },
  military:     { cls: 3, tint: 0x6a7a58, bow: 'hangar', stern: 'dockbay', sides: [{ room: 'briefing', svc: ['missions'], minRep: 25 }, { room: 'armoury', minUpgrade: 1, svc: ['outfit'], minRep: 25 }, { room: 'market', svc: ['market'] }, { room: 'gallery', minUpgrade: 2, svc: ['shipyard'], minRep: 40 }, { room: 'servicedeck', svc: ['repair', 'fuel'] }] },
  fueldepot:    { cls: 2, tint: 0xb6a040, bow: 'processing', stern: 'dockbay', sides: [{ room: 'market', svc: ['market'] }, { room: 'servicedeck', svc: ['repair', 'fuel'] }, { room: 'cantina' }] },
  habitat:      { cls: 3, tint: 0x5fd47a, bow: 'park', stern: 'dockbay', sides: [{ room: 'market', svc: ['market'] }, { room: 'missions', svc: ['missions'] }, { room: 'cantina', svc: ['bar'] }, { room: 'servicedeck', svc: ['repair', 'fuel'] }, { room: 'habring' }] },
  miningstation: { cls: 2, tint: 0x9a7a50, bow: 'processing', stern: 'dockbay', sides: [{ room: 'market', svc: ['market'] }, { room: 'missions', svc: ['missions'] }, { room: 'servicedeck', svc: ['repair', 'fuel'] }, { room: 'habring' }] },
  pirate:       { cls: 2, tint: 0xb04a4a, bow: 'cantina', stern: 'dockbay', sides: [{ room: 'market', svc: ['market', 'black'] }, { room: 'gallery', minUpgrade: 2, svc: ['shipyard'] }, { room: 'outfitter', minUpgrade: 1, svc: ['outfit'] }, { room: 'missions', svc: ['missions'] }, { room: 'servicedeck', svc: ['repair', 'fuel'] }] },
};

/** Which room a player-station module builds. Gateways (ISL-67) share the gate hall. */
export const PLAYER_MODULE_ROOM: Record<string, RoomType> = {
  core: 'core', reactor: 'engineering', dock: 'dockbay', habitat: 'habring', storage: 'storage', factory: 'factory', shipyard: 'gallery', turret: 'gunnery', sensor: 'lab', market: 'market',
  refinery: 'processing', rig: 'processing', depot: 'storage', hab: 'habring',
};
export const playerRoomOf = (moduleId: string): RoomType => PLAYER_MODULE_ROOM[moduleId] ?? 'gatehall';
/** Player stations are drawn at this size class. */
export const PLAYER_CLASS = 2;

/** Content check, in the style of validateBases(): returns problems (empty = valid). */
export function validateInteriorData(): string[] {
  const e: string[] = [];
  for (const [id, r] of Object.entries(ROOMS)) {
    if (r.type !== id) e.push(`room[${id}]: type must equal its key`);
    if (!r.name) e.push(`room[${id}]: needs a name`);
    if (!(r.w >= 3 && r.h >= 3)) e.push(`room[${id}]: at least 3x3 cells so an avatar fits through`);
    for (const p of r.points ?? []) {
      if (!PANEL_TABS.includes(p.tab)) e.push(`room[${id}]: point '${p.label}' opens unknown tab '${p.tab}'`);
      if (!p.label) e.push(`room[${id}]: a point needs a label`);
    }
  }
  const services = new Set([...Object.values(STATION_TYPES).flatMap(t => t.services), ...Object.values(SITE_SERVICES).flat()]);
  for (const [type, st] of Object.entries(STATION_SETS)) {
    const p = `stationSet[${type}]`;
    if (!STATION_TYPES[type]) e.push(`${p}: not a station type`);
    for (const t of [st.bow, st.stern, ...st.sides.map(x => x.room)]) if (!ROOMS[t]) e.push(`${p}: unknown room '${t}'`);
    for (const s of st.sides) for (const v of s.svc ?? []) if (!services.has(v)) e.push(`${p}: ${s.room} needs unknown service '${v}'`);
    if (!(st.cls >= 1 && st.cls <= 6)) e.push(`${p}: size class 1..6`);
  }
  for (const type of Object.keys(STATION_TYPES)) if (!STATION_SETS[type]) e.push(`station type '${type}' has no room set`);
  for (const [m, room] of Object.entries(PLAYER_MODULE_ROOM)) {
    if (!ROOMS[room]) e.push(`module '${m}' builds unknown room '${room}'`);
    if (!BASE_MODULES.some(x => x.id === m)) e.push(`module '${m}' is not a base module`);
  }
  for (const m of BASE_MODULES) if (!PLAYER_MODULE_ROOM[m.id] && !GATE_SIZES.some(g => g.id === m.id)) e.push(`module '${m.id}' has no room`);
  // Every panel point a room can offer must be reachable from some site: the tab appears for at least one service set.
  const everything = [...services];
  const reachable = new Set<string>([...siteTabs(everything, 'station'), ...siteTabs(everything, null)]);
  for (const r of Object.values(ROOMS)) for (const p of r.points ?? []) if (!reachable.has(p.tab)) e.push(`room[${r.type}]: tab '${p.tab}' is never offered`);
  return e;
}
