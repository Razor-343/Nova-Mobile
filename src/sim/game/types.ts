// Engine-agnostic shapes shared by the in-system game logic. No rendering types here:
// render/scene.ts extends these with meshes.
import type { ShipDef } from '../../content/tables';
import type { Stats } from './state';
import type { Body } from './galaxy';

export type AIRole = 'trader' | 'patrol' | 'pirate' | 'miner';
export interface AI { role: AIRole; state: 'travel' | 'attack' | 'flee' | 'leave'; tgt: Combatant | null; dest: Body | null; think: number; leaveA: number; }

/** Everything the rules need to know about a ship. */
export interface Combatant {
  id: number; def: ShipDef; st: Stats;
  x: number; z: number; vx: number; vz: number; rot: number;
  hull: number; shield: number; energy: number; faction: string; isPlayer: boolean;
  ai: AI | null; radius: number; dead: boolean; angry: boolean; bounty: number; missionId?: string; cruiseF: number;
  /** A hired wingman: never hostile to the player or other allies, hostile to whoever the player's enemies are. */
  ally?: boolean;
}
