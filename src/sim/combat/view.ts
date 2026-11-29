// Read-only combat view-model for the HUD (addendum A5: threat rings, ordnance trajectories, fire-control presets).
// The arena builds one with `Arena.combatView()`; the HUD only reads it and never writes back. Plain data, no three.js
// or DOM. World coordinates are the arena's (x, z) plane. Building a view allocates, so call it at HUD rate, not per step.
import type { Facing } from './armour';

/** One-tap fire-control presets (A5). The same presets drive player and AI ships. */
export type FirePreset = 'defensive' | 'balanced' | 'alpha';
export const FIRE_PRESETS: readonly FirePreset[] = ['defensive', 'balanced', 'alpha'];

export interface PresetInfo { id: FirePreset; label: string; desc: string }
/** Labels are i18n keys' English defaults; the HUD may translate them. */
export const PRESET_INFO: Readonly<Record<FirePreset, PresetInfo>> = {
  defensive: { id: 'defensive', label: 'Defensive', desc: 'Point defence on incoming ordnance only, early countermeasures, radiators in, launchers hold.' },
  balanced: { id: 'balanced', label: 'Balanced', desc: 'Point defence first, then close-in ships; guns on the locked target; radiators as needed.' },
  alpha: { id: 'alpha', label: 'Alpha strike', desc: 'Everything at the target: PDCs join anti-ship fire, launchers ripple, radiators out.' },
};

/** Ordnance kinds shown on the threat display. */
export type OrdnanceKind = 'missile' | 'torpedo' | 'rocket' | 'slug';

export interface OrdnanceView {
  id: number; kind: OrdnanceKind;
  x: number; z: number; vx: number; vz: number;
  /** Fired by a ship hostile to the player. */
  hostile: boolean;
  /** Seeker is locked on the player (missiles and torpedoes). */
  lockedOnPlayer: boolean;
  /** Seconds until it reaches the player at current velocities, Infinity if it will miss. */
  timeToImpact: number;
  /** Predicted path, flat [x0, z0, x1, z1, ...] over the next `TRAJECTORY_SECONDS` (or until impact). */
  path: number[];
}

export type RingKind = 'pd' | 'gun' | 'missile' | 'threat';
/** A range ring: the player's own envelopes and every hostile ship's longest weapon reach. */
export interface RingView { x: number; z: number; r: number; kind: RingKind; shipId: number }

export interface ContactView { id: number; x: number; z: number; ir: boolean; radar: boolean; hostile: boolean }

export interface MountView {
  name: string; family: string; ammoId: string; ammoName: string;
  rounds: number; maxRounds: number;
  /** 0..1+ heat load of the weapon; >= 1 is overheating. */
  heat: number;
  /** Fire-control solution and hardpoint working. */
  ready: boolean;
  role: 'gun' | 'pd' | 'missile' | 'beam';
}

export interface ShipStatusView {
  id: number;
  /** Armour left per facing, 0..1, indexed by Facing (fore, port, aft, starboard). */
  armour: [number, number, number, number];
  /** Facing the player presents to (own view) or that faces the player (target view). */
  facingTo: Facing;
  structure: number;
  heatLoad: number; radiatorsExtended: boolean;
  fatigue: number; blackout: boolean;
  crippled: boolean; mobilityKill: boolean; firepowerKill: boolean;
  components: { zone: string; efficiency: number }[];
}

export interface CombatView {
  tick: number;
  preset: FirePreset;
  presets: readonly PresetInfo[];
  self: ShipStatusView & { mounts: MountView[]; countermeasures: { chaff: number; flare: number; decoy: number } };
  target: ShipStatusView | null;
  ordnance: OrdnanceView[];
  rings: RingView[];
  contacts: ContactView[];
  debris: number;
}

/** Seconds of predicted path drawn for each piece of ordnance. */
export const TRAJECTORY_SECONDS = 4;
export const TRAJECTORY_POINTS = 12;

/** Straight-line path prediction (ordnance between seeker updates flies ballistically), flat x/z pairs. */
export function predictPath(x: number, z: number, vx: number, vz: number, seconds = TRAJECTORY_SECONDS, points = TRAJECTORY_POINTS): number[] {
  const out: number[] = [];
  const dt = seconds / Math.max(1, points - 1);
  for (let i = 0; i < points; i++) out.push(x + vx * dt * i, z + vz * dt * i);
  return out;
}
