// Data-driven room definitions for interiors (Addendum E8). Pure data: stations, warehouses and gates add entries here and reuse the generator.
import type { ModuleDef } from '../content/schema';

export type RoomType = 'bridge' | 'engineering' | 'quarters' | 'cargo' | 'gunnery' | 'systems' | 'lab' | 'workshop' | 'galley';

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
  prop: 'console' | 'bunk' | 'crate' | 'reactor' | 'rack' | 'bench' | 'table';
}

export const CELL_M = 2;

export const ROOMS: Record<RoomType, RoomDef> = {
  bridge:      { type: 'bridge',      name: 'Bridge',        w: 3, h: 3, grow: 0.4, priority: 0, colour: 0x4fb8ff, prop: 'console' },
  engineering: { type: 'engineering', name: 'Engineering',   w: 3, h: 3, grow: 0.5, priority: 1, colour: 0xff9a4a, prop: 'reactor' },
  quarters:    { type: 'quarters',    name: 'Crew quarters', w: 3, h: 3, grow: 0.5, priority: 2, colour: 0xc09aff, prop: 'bunk' },
  cargo:       { type: 'cargo',       name: 'Cargo bay',     w: 3, h: 4, grow: 0.8, priority: 3, colour: 0xe0c060, prop: 'crate' },
  gunnery:     { type: 'gunnery',     name: 'Weapons bay',   w: 3, h: 3, grow: 0.4, priority: 4, colour: 0xff5a5a, prop: 'rack' },
  lab:         { type: 'lab',         name: 'Sensor lab',    w: 3, h: 3, grow: 0.4, priority: 5, colour: 0x7de0c0, prop: 'console' },
  workshop:    { type: 'workshop',    name: 'Workshop',      w: 3, h: 3, grow: 0.5, priority: 6, colour: 0xb6f04a, prop: 'bench' },
  systems:     { type: 'systems',     name: 'Systems bay',   w: 3, h: 3, grow: 0.4, priority: 7, colour: 0x8fa8c8, prop: 'rack' },
  galley:      { type: 'galley',      name: 'Mess',          w: 3, h: 3, grow: 0.4, priority: 8, colour: 0xf0a8c0, prop: 'table' },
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
