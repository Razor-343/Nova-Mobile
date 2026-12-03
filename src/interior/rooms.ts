// Data-driven room definitions for interiors (Addendum E8). Pure data: stations, warehouses and gates add entries here and reuse the generator.
import type { ModuleDef } from '../content/schema';

export type ShipRoomType = 'bridge' | 'cockpit' | 'engineering' | 'quarters' | 'cargo' | 'gunnery' | 'systems' | 'lab' | 'workshop' | 'galley';
/** Rooms of stations, bases and shipyards (ISL-186). */
export type StationRoomType = 'concourse' | 'dockbay' | 'market' | 'missions' | 'cantina' | 'outfitter' | 'servicedeck' | 'gallery' | 'drydock' | 'hangar' | 'briefing' | 'armoury' | 'core' | 'habring' | 'storage' | 'processing' | 'factory' | 'park' | 'gatehall';
export type RoomType = ShipRoomType | StationRoomType;

/** A tab of the existing station screen (ui/panels.ts siteScreen): an interactive point opens one of these without leaving the interior. */
export type PanelTab = 'overview' | 'services' | 'market' | 'outfit' | 'shipyard' | 'missions' | 'bar' | 'explore' | 'storage' | 'crew' | 'base';
export const PANEL_TABS: readonly PanelTab[] = ['overview', 'services', 'market', 'outfit', 'shipyard', 'missions', 'bar', 'explore', 'storage', 'crew', 'base'];
/** A counter, board or terminal in a room. It exists only when the site offers the tab (ui/siteTabs.ts). */
export interface PointDef { tab: PanelTab; label: string; colour: number }

export interface RoomDef {
  type: RoomType; name: string;
  /** Floor size in cells (1 cell = CELL_M metres) at size class 1; grows with the hull's size class. */
  w: number; h: number;
  /** Cells added to each side per size class above 1 (rounded down). */
  grow: number;
  /** Lower number = placed first, kept when the hull has too few room slots. */
  priority: number;
  colour: number;
  /** Decorative props the view builds for this room (box primitives: crates, bunks, consoles). */
  prop: 'console' | 'bunk' | 'crate' | 'reactor' | 'rack' | 'bench' | 'table' | 'stall' | 'board' | 'bar' | 'pad' | 'frame' | 'tank' | 'planter';
  /** Interactive points (stations only). */
  points?: PointDef[];
  /** Ambient figures standing about at most (stations only). */
  crowd?: number;
}

export const CELL_M = 2;

export const ROOMS: Record<RoomType, RoomDef> = {
  cockpit:     { type: 'cockpit',     name: 'Cockpit',       w: 3, h: 3, grow: 0.4, priority: 0, colour: 0x4fb8ff, prop: 'console' },
  bridge:      { type: 'bridge',      name: 'Bridge',        w: 3, h: 3, grow: 0.4, priority: 0, colour: 0x4fb8ff, prop: 'console' },
  engineering: { type: 'engineering', name: 'Engineering',   w: 3, h: 3, grow: 0.5, priority: 1, colour: 0xff9a4a, prop: 'reactor' },
  quarters:    { type: 'quarters',    name: 'Crew quarters', w: 3, h: 3, grow: 0.5, priority: 2, colour: 0xc09aff, prop: 'bunk' },
  cargo:       { type: 'cargo',       name: 'Cargo bay',     w: 3, h: 4, grow: 0.8, priority: 3, colour: 0xe0c060, prop: 'crate' },
  gunnery:     { type: 'gunnery',     name: 'Weapons bay',   w: 3, h: 3, grow: 0.4, priority: 4, colour: 0xff5a5a, prop: 'rack' },
  lab:         { type: 'lab',         name: 'Sensor lab',    w: 3, h: 3, grow: 0.4, priority: 5, colour: 0x7de0c0, prop: 'console' },
  workshop:    { type: 'workshop',    name: 'Workshop',      w: 3, h: 3, grow: 0.5, priority: 6, colour: 0xb6f04a, prop: 'bench' },
  systems:     { type: 'systems',     name: 'Systems bay',   w: 3, h: 3, grow: 0.4, priority: 7, colour: 0x8fa8c8, prop: 'rack' },
  galley:      { type: 'galley',      name: 'Mess',          w: 3, h: 3, grow: 0.4, priority: 8, colour: 0xf0a8c0, prop: 'table' },
  // ---- stations, bases and shipyards (ISL-186). Priority only orders rooms of one station; the sets are in stationSets.ts.
  concourse:   { type: 'concourse',   name: 'Concourse',       w: 4, h: 4, grow: 0.5, priority: 0,  colour: 0x6fa8e8, prop: 'planter', crowd: 5 },
  dockbay:     { type: 'dockbay',     name: 'Docking bay',     w: 3, h: 3, grow: 0.4, priority: 1,  colour: 0xe8b04a, prop: 'pad', crowd: 1, points: [{ tab: 'services', label: 'Service desk', colour: 0xffc860 }] },
  market:      { type: 'market',      name: 'Market hall',     w: 4, h: 3, grow: 0.5, priority: 2,  colour: 0xe0c060, prop: 'stall', crowd: 4, points: [{ tab: 'market', label: 'Market', colour: 0xffe070 }] },
  missions:    { type: 'missions',    name: 'Mission board',   w: 3, h: 3, grow: 0.4, priority: 3,  colour: 0x7de0c0, prop: 'board', crowd: 2, points: [{ tab: 'missions', label: 'Mission board', colour: 0x60ffd0 }] },
  cantina:     { type: 'cantina',     name: 'Cantina',         w: 4, h: 3, grow: 0.5, priority: 4,  colour: 0xf0a8c0, prop: 'bar', crowd: 5, points: [{ tab: 'bar', label: 'Bar', colour: 0xff90b0 }, { tab: 'crew', label: 'Crew hire', colour: 0xffb0d0 }] },
  outfitter:   { type: 'outfitter',   name: 'Outfitters',      w: 3, h: 3, grow: 0.4, priority: 5,  colour: 0xff9a4a, prop: 'rack', crowd: 1, points: [{ tab: 'outfit', label: 'Outfitter', colour: 0xffa860 }] },
  servicedeck: { type: 'servicedeck', name: 'Service deck',    w: 3, h: 3, grow: 0.4, priority: 6,  colour: 0xb6f04a, prop: 'bench', crowd: 1, points: [{ tab: 'services', label: 'Repairs and fuel', colour: 0xc8ff60 }] },
  gallery:     { type: 'gallery',     name: 'Shipyard gallery', w: 4, h: 3, grow: 0.5, priority: 7, colour: 0x4fb8ff, prop: 'frame', crowd: 2, points: [{ tab: 'shipyard', label: 'Shipyard', colour: 0x60c8ff }] },
  drydock:     { type: 'drydock',     name: 'Dry dock gallery', w: 4, h: 4, grow: 0.5, priority: 0, colour: 0x8fa8c8, prop: 'frame', crowd: 2 },
  hangar:      { type: 'hangar',      name: 'Hangar and berths', w: 4, h: 4, grow: 0.5, priority: 0, colour: 0x8aa070, prop: 'pad', crowd: 3 },
  briefing:    { type: 'briefing',    name: 'Briefing room',   w: 3, h: 3, grow: 0.4, priority: 3,  colour: 0x7a9ad0, prop: 'board', crowd: 2, points: [{ tab: 'missions', label: 'Briefing board', colour: 0x80c0ff }] },
  armoury:     { type: 'armoury',     name: 'Armoury',         w: 3, h: 3, grow: 0.4, priority: 5,  colour: 0xff5a5a, prop: 'rack', crowd: 1, points: [{ tab: 'outfit', label: 'Quartermaster', colour: 0xff7a70 }] },
  core:        { type: 'core',        name: 'Station core',    w: 3, h: 3, grow: 0.4, priority: 0,  colour: 0x6fe08a, prop: 'reactor', crowd: 1, points: [{ tab: 'base', label: 'Station control', colour: 0x70ff9a }, { tab: 'missions', label: 'Contract board', colour: 0x60ffd0 }] },
  habring:     { type: 'habring',     name: 'Habitat ring',    w: 4, h: 3, grow: 0.5, priority: 4,  colour: 0xc09aff, prop: 'bunk', crowd: 3, points: [{ tab: 'bar', label: 'Cantina', colour: 0xff90b0 }, { tab: 'crew', label: 'Crew hire', colour: 0xffb0d0 }] },
  storage:     { type: 'storage',     name: 'Storage hold',    w: 3, h: 4, grow: 0.6, priority: 6,  colour: 0xe0c060, prop: 'crate', points: [{ tab: 'storage', label: 'Storage', colour: 0xffe070 }] },
  processing:  { type: 'processing',  name: 'Processing hall', w: 3, h: 3, grow: 0.5, priority: 6,  colour: 0xc8702a, prop: 'tank', crowd: 1 },
  factory:     { type: 'factory',     name: 'Factory floor',   w: 3, h: 3, grow: 0.5, priority: 6,  colour: 0xb6f04a, prop: 'bench', crowd: 1 },
  gatehall:    { type: 'gatehall',    name: 'Gate hall',       w: 4, h: 4, grow: 0.5, priority: 7,  colour: 0x9cc4ff, prop: 'frame', crowd: 1 },
  park:        { type: 'park',        name: 'Garden deck',     w: 4, h: 4, grow: 0.5, priority: 0,  colour: 0x5fd47a, prop: 'planter', crowd: 4 },
};

/** Which room hosts a module family. Anything not listed falls back on its slot (see roomForModule), so a new module always has a room. */
const FAMILY_ROOM: Record<string, RoomType> = {
  cargo: 'cargo', smuggler: 'cargo', compartment: 'cargo', tractor: 'cargo', salvage: 'cargo',
  cabins: 'quarters',
  scanner: 'lab', probes: 'lab', scoop: 'lab', thermal: 'systems',
  refinery: 'workshop', drones: 'workshop', drill: 'workshop',
  reactor: 'engineering', capacitor: 'engineering', thruster: 'engineering', gyro: 'engineering', overdrive: 'engineering', tank: 'engineering', cruise: 'engineering', jumptuner: 'engineering',
  shield: 'systems', recharger: 'systems', pd: 'systems', armor: 'systems', reactive: 'systems',
};
const SLOT_ROOM: Record<ModuleDef['slot'], RoomType> = { W: 'gunnery', T: 'gunnery', D: 'systems', C: 'engineering', U: 'systems' };

export function roomForModule(m: Pick<ModuleDef, 'fam' | 'slot'>): RoomType { return FAMILY_ROOM[m.fam] ?? SLOT_ROOM[m.slot] ?? 'systems'; }

/** Functional zones, in the order they run along a spine from bow to stern (ISL-194): command forward, engineering aft, docks and hull bays at the ends. */
export type Zone = 'command' | 'public' | 'weapons' | 'habitat' | 'ops' | 'cargo' | 'engineering' | 'dock';
export const ZONE_ORDER: readonly Zone[] = ['command', 'public', 'weapons', 'habitat', 'ops', 'cargo', 'engineering', 'dock'];
/** Signage and trim colour of each zone: a corridor and its doors read as the function they lead to. */
export const ZONE_COLOUR: Record<Zone, number> = { command: 0x4fb8ff, public: 0xe0c060, weapons: 0xff5a5a, habitat: 0xc09aff, ops: 0x8fa8c8, cargo: 0xd89a40, engineering: 0xff9a4a, dock: 0x6fe08a };
const ZONE_OF: Record<RoomType, Zone> = {
  bridge: 'command', cockpit: 'command', lab: 'command', core: 'command', briefing: 'command',
  quarters: 'habitat', galley: 'habitat', habring: 'habitat',
  gunnery: 'weapons', armoury: 'weapons',
  systems: 'ops', workshop: 'ops', servicedeck: 'ops', processing: 'ops', factory: 'ops', outfitter: 'ops',
  cargo: 'cargo', storage: 'cargo',
  engineering: 'engineering',
  concourse: 'public', market: 'public', missions: 'public', cantina: 'public', gallery: 'public', park: 'public', gatehall: 'public',
  dockbay: 'dock', hangar: 'dock', drydock: 'dock',
};
export const zoneOf = (t: RoomType): Zone => ZONE_OF[t];
/** Bays: big open rooms that touch the hull and open to space (or the dock) through a hull door. */
const BAYS: ReadonlySet<RoomType> = new Set<RoomType>(['cargo', 'storage', 'dockbay', 'hangar', 'drydock']);
export const isBay = (t: RoomType): boolean => BAYS.has(t);
