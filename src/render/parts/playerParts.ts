// Which parts a player station shows, from the modules its holding has (ISL-120). Pure data, no three.js: the renderer turns
// the list into geometry (playerStation.ts) and the unit tests read it directly. Deterministic in the module list and the day.
//
// Growth: a claim with no core is a marker beacon in an orbital slot; an ordered core is a skeleton in scaffolding; a built
// core is the hub. Every further module adds its own part (BASE_MODULE id -> MODULE_PART), in scaffolding while it is
// being built, unlit while a raid has it offline, and bigger with each upgrade level. Gateways (ISL-67) or anything else
// that docks onto a player station later adds a PartKind and a placement; nothing here is keyed by position in the list.
import type { BaseModuleId } from '../../content/data/bases';

export type PartKind =
  | 'beacon' | 'hub' | 'reactor' | 'dockArms' | 'habRing' | 'tanks' | 'factory' | 'yardFrame' | 'turret' | 'dish' | 'marketSpire'
  | 'rigBoom' | 'smelter' | 'containers' | 'habPods' | 'gateRing';

/** The part each module adds. A Record over every id, so a new module id does not compile until it has a part. */
export const MODULE_PART: Record<BaseModuleId, PartKind> = {
  core: 'hub', reactor: 'reactor', dock: 'dockArms', habitat: 'habRing', storage: 'tanks', factory: 'factory', shipyard: 'yardFrame',
  turret: 'turret', sensor: 'dish', market: 'marketSpire', rig: 'rigBoom', refinery: 'smelter', depot: 'containers', hab: 'habPods',
  gate_s: 'gateRing', gate_m: 'gateRing', gate_l: 'gateRing', // ISL-67: one gate per station, sized by its module id
};

/** Where a part goes: the hub's axis (centre, top, below), the equator, a stacked ring, one of the radial slots on a truss, or
 *  stood off to one side on a boom (a gateway ring). */
export type Placement = 'centre' | 'top' | 'below' | 'equator' | 'ring' | 'radial' | 'aside';
export const PART_PLACEMENT: Record<PartKind, Placement> = {
  beacon: 'centre', hub: 'centre', marketSpire: 'top', yardFrame: 'below', dockArms: 'equator', habRing: 'ring', gateRing: 'aside',
  reactor: 'radial', tanks: 'radial', factory: 'radial', turret: 'radial', dish: 'radial', rigBoom: 'radial', smelter: 'radial', containers: 'radial', habPods: 'radial',
};
/** Radial slots around the hub: twelve, enough for every module a station can hold (BASE_LIMITS.stationModules). */
export const RADIAL_SLOTS = 12;

export interface ModuleLike { id: BaseModuleId; level: number; state: 'building' | 'built'; downUntil: number }
export interface PlayerPart {
  kind: PartKind; module: BaseModuleId | null; level: number;
  /** Under construction: a dark skeleton in scaffolding. */
  building: boolean;
  /** Knocked offline by a raid: lights out. */
  damaged: boolean;
  /** Index among parts of the same placement: the radial slot, or which stacked ring. */
  slot: number;
}

/** The parts of a station with `modules`, on game day `day` (for raid damage). */
export function playerStationParts(modules: readonly ModuleLike[], day: number): PlayerPart[] {
  const out: PlayerPart[] = [];
  if (!modules.some(m => m.id === 'core')) out.push({ kind: 'beacon', module: null, level: 1, building: false, damaged: false, slot: 0 });
  const used: Partial<Record<Placement, number>> = {};
  // The core first wherever it sits in the order list, so its hub is always the part everything else hangs from.
  const ordered = [...modules.filter(m => m.id === 'core'), ...modules.filter(m => m.id !== 'core')];
  for (const m of ordered) {
    const kind = MODULE_PART[m.id]; if (!kind) continue;
    const at = PART_PLACEMENT[kind], slot = used[at] ?? 0; used[at] = slot + 1;
    if (at === 'radial' && slot >= RADIAL_SLOTS) continue;
    out.push({ kind, module: m.id, level: Math.max(1, m.level | 0), building: m.state !== 'built', damaged: m.state === 'built' && m.downUntil > day, slot });
  }
  return out;
}

/** A short signature of a part list: the renderer rebuilds a station's model only when this changes. */
export const partsKey = (parts: readonly PlayerPart[]): string =>
  parts.map(p => `${p.kind}${p.slot}.${p.level}${p.building ? 'b' : ''}${p.damaged ? 'd' : ''}`).join(',');
