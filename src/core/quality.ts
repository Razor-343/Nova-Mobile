// Quality tiers (design 11.1, 4.7 and combat addendum A2). Pure: browser facts and storage are passed in.

export type Quality = 'low' | 'medium' | 'high';
export const QUALITIES: readonly Quality[] = ['low', 'medium', 'high'];

export interface QualityProfile {
  /** Upper bound for renderer.setPixelRatio. */
  pixelRatioCap: number;
  /** Simulation and draw budgets. Low halves Medium (addendum A2); High doubles it (provisional, to be tuned on devices). */
  maxProjectiles: number; maxMissiles: number; maxShips: number;
  /** Particle and debris budgets, halved on Low like the rest. */
  maxParticles: number; maxDebris: number;
  /** Merge PDC bursts into packets and thin fire-control streams (Low only). */
  mergeBursts: boolean;
}

export const PROFILES: Readonly<Record<Quality, QualityProfile>> = {
  low:    { pixelRatioCap: 1,   maxProjectiles: 750,  maxMissiles: 30,  maxShips: 20, maxParticles: 150, maxDebris: 40,  mergeBursts: true },
  medium: { pixelRatioCap: 1.5, maxProjectiles: 1500, maxMissiles: 60,  maxShips: 40, maxParticles: 300, maxDebris: 80,  mergeBursts: false },
  high:   { pixelRatioCap: 2,   maxProjectiles: 3000, maxMissiles: 120, maxShips: 80, maxParticles: 600, maxDebris: 160, mergeBursts: false },
};

export const profileOf = (q: Quality): QualityProfile => PROFILES[q];
/** The pixel ratio to render at: the device's, limited by the tier (and never below 1). */
export const effectivePixelRatio = (q: Quality, devicePixelRatio: number): number => Math.max(1, Math.min(devicePixelRatio || 1, PROFILES[q].pixelRatioCap));
export const isQuality = (v: unknown): v is Quality => v === 'low' || v === 'medium' || v === 'high';

export interface DeviceHints { cores?: number; memoryGB?: number; devicePixelRatio?: number; mobile?: boolean; }

/** Suggests a tier from coarse device facts. Only a hint: the player's stored choice always wins. */
export function detectQuality(h: DeviceHints): Quality {
  const cores = h.cores ?? 4, mem = h.memoryGB ?? 4;
  if (cores <= 2 || mem <= 2) return 'low';
  if (h.mobile) return cores >= 8 && mem >= 6 ? 'high' : cores >= 6 ? 'medium' : 'low';
  return cores >= 8 && mem >= 8 ? 'high' : 'medium';
}

export const QUALITY_KEY = 'driftline.settings.quality';
export interface SettingsStore { getItem(k: string): string | null; setItem(k: string, v: string): void; }

/** Stored choice if valid, else the detected hint. Never throws on broken storage. */
export function resolveQuality(store: SettingsStore | null, hints: DeviceHints): { quality: Quality; stored: boolean } {
  try { const v = store?.getItem(QUALITY_KEY); if (isQuality(v)) return { quality: v, stored: true }; } catch { /* unavailable */ }
  return { quality: detectQuality(hints), stored: false };
}
export function persistQuality(store: SettingsStore | null, q: Quality): boolean {
  try { store?.setItem(QUALITY_KEY, q); return !!store; } catch { return false; }
}

// ---- current setting, shared by renderer and simulation

type Listener = (q: Quality) => void;
let current: Quality = 'medium';
const listeners = new Set<Listener>();
export const getQuality = (): Quality => current;
/** Changes the tier, persists it when a store is given, and notifies listeners. */
export function setQuality(q: Quality, store: SettingsStore | null = null): void {
  if (!isQuality(q)) return;
  persistQuality(store, q);
  if (q === current) return;
  current = q; for (const f of [...listeners]) f(q);
}
export function onQualityChange(f: Listener): () => void { listeners.add(f); return () => { listeners.delete(f); }; }
/** Boot-time init: picks stored-or-detected tier without persisting a detected one (so the hint can improve later). */
export function initQuality(store: SettingsStore | null, hints: DeviceHints): Quality {
  const r = resolveQuality(store, hints); current = r.quality; return current;
}
