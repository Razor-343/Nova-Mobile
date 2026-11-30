// Pilot rank, skill-track perks and faction reputation tiers (design 9.1, 9.2). Pure rules over a Player plus bus events;
// the numbers live in content/data/progression.ts. UI subscribes to rankUp / perkUnlocked / repTierChanged / xpGained.
import {
  SkillTrack, SKILL_TRACKS, MAX_RANK, RANK_XP, PERK_XP, PERKS, PerkDef, PerkFx, BASE_FX, BASE_WINGMEN, BASE_ESCORTS,
  HULL_RANK_BY_CLASS, HULL_RANK_OVERRIDE, MISSION_RANK, BOUNTY_RANK_BY_CLASS, RepTier, REP_TIERS, REP_HOSTILE_MAX, REP_TIER_MIN, REP_UNLOCKS, RepUnlocks,
  FACTION_TITLES, REP_TIER_NAME, TRACK_NAME, XP,
} from '../content/data/progression';
import { FACTION, SHIP } from '../content/tables';
import type { ShipDef, ModuleDef } from '../content/tables';
import { bus, GameEvents } from '../core/events';
import type { Player, Mission } from './game/state';

export type { SkillTrack, PerkDef, PerkFx, RepTier, RepUnlocks };
export { SKILL_TRACKS, MAX_RANK, PERKS, REP_TIERS, REP_TIER_NAME, TRACK_NAME };

/** Bus payloads this module emits (also declared in core/events.ts GameEvents). */
export type RankUpEvent = GameEvents['rankUp'];
export type PerkUnlockedEvent = GameEvents['perkUnlocked'];
export type RepTierChangedEvent = GameEvents['repTierChanged'];
export type XpGainedEvent = GameEvents['xpGained'];

/** The progression fields on Player. */
export interface ProgressState { xp: Record<SkillTrack, number>; }
export const emptyXp = (): Record<SkillTrack, number> => ({ combat: 0, trade: 0, mining: 0, exploration: 0, command: 0 });

type HasXp = Pick<Player, 'xp'>;
export function totalXp(p: HasXp): number { let n = 0; for (const t of SKILL_TRACKS) n += p.xp[t] || 0; return n; }

/** Pilot rank 1..20 from total XP (a Player, or a raw XP total). */
export function rankOf(p: HasXp | number): number {
  const xp = typeof p === 'number' ? p : totalXp(p);
  let r = 1; while (r < MAX_RANK && xp >= RANK_XP[r]) r++;
  return r;
}
/** XP to reach `rank` (1..20). */
export const xpForRank = (rank: number): number => RANK_XP[Math.max(1, Math.min(MAX_RANK, rank)) - 1];
/** Rank, total XP and the XP span of the current rank (next = Infinity at rank 20), for a progress bar. */
export function rankProgress(p: HasXp): { rank: number; xp: number; floor: number; next: number } {
  const xp = totalXp(p), rank = rankOf(xp);
  return { rank, xp, floor: xpForRank(rank), next: rank < MAX_RANK ? xpForRank(rank + 1) : Infinity };
}

/** Perk tier 0..5 reached in `track`. */
export function trackTier(p: HasXp, track: SkillTrack): number {
  const x = p.xp[track] || 0; let t = 0; while (t < PERK_XP.length && x >= PERK_XP[t]) t++;
  return t;
}
/** Every perk the player has earned. */
export function perksOf(p: HasXp): PerkDef[] { return PERKS.filter(k => trackTier(p, k.track) >= k.tier); }
export function hasPerk(p: HasXp, id: string): boolean {
  const k = PERKS.find(x => x.id === id); return !!k && trackTier(p, k.track) >= k.tier;
}
/** Combined effect of the player's perks. Multipliers multiply, flags OR, counts add. */
export function perkFx(p: HasXp): PerkFx {
  const fx: PerkFx = { ...BASE_FX };
  for (const k of perksOf(p)) for (const key in k.fx) {
    const K = key as keyof PerkFx, v = k.fx[K]!;
    if (typeof v === 'boolean') (fx[K] as boolean) = (fx[K] as boolean) || v;
    else if (K === 'wingmen') fx.wingmen += v as number;
    else (fx[K] as number) *= v as number;
  }
  return fx;
}
/** Wingman slots: the fleet's own base (default BASE_WINGMEN) plus Command perks. The fleet's slot rule (M4 fleetCap) passes its base. */
export const wingmanCap = (p: HasXp, base: number = BASE_WINGMEN): number => base + perkFx(p).wingmen + commandRankSlots(p);
/** Extra wingman slots earned by Command rank itself: one each at tiers III and IV (tiers II and V add theirs through perks). */
export const commandRankSlots = (p: HasXp): number => { const t = trackTier(p, 'command'); return (t >= 3 ? 1 : 0) + (t >= 4 ? 1 : 0); };
/** Hard ceiling on escorts: BASE_ESCORTS, plus one per Command tier above I, so 8 at tier V. Save validation uses it too. */
export const escortCeiling = (p: HasXp): number => BASE_ESCORTS + Math.min(4, Math.max(0, trackTier(p, 'command') - 1));
/** Why the player cannot sign another wingman with `fleetSize` already hired, or ''. */
export function wingmanBlock(p: HasXp, fleetSize: number, base: number = BASE_WINGMEN): string {
  const cap = wingmanCap(p, base);
  return fleetSize >= cap ? `Fleet full (${fleetSize}/${cap}). Train Command for another slot` : '';
}
/** Command XP for signing a wingman (call from the fleet's hire). */
export const wingmanHired = (p: HasXp) => addXp(p, 'command', XP.wingmanHired);
/** Command XP for a kill made by one of the player's wingmen (call from the fleet's kill credit). */
export const wingmanKill = (p: HasXp) => addXp(p, 'command', XP.wingmanKill);

/**
 * Awards XP in `track` and announces what it unlocked: xpGained always, perkUnlocked per new perk, rankUp per new rank.
 * Ignores non-positive or non-finite amounts. Returns the new rank and perks.
 */
export function addXp(p: HasXp, track: SkillTrack, amount: number): { rank: number; perks: PerkDef[]; rankUp: boolean } {
  if (!(amount > 0) || !Number.isFinite(amount) || !SKILL_TRACKS.includes(track)) return { rank: rankOf(p), perks: [], rankUp: false };
  const rank0 = rankOf(p), tier0 = trackTier(p, track);
  p.xp[track] = (p.xp[track] || 0) + amount;
  const rank = rankOf(p), tier = trackTier(p, track);
  const perks = PERKS.filter(k => k.track === track && k.tier > tier0 && k.tier <= tier);
  bus.emit('xpGained', { track, amount, total: totalXp(p), rank });
  for (const k of perks) bus.emit('perkUnlocked', { perkId: k.id, track, tier: k.tier, name: k.name });
  for (let r = rank0 + 1; r <= rank; r++) bus.emit('rankUp', { rank: r });
  return { rank, perks, rankUp: rank > rank0 };
}

// ---------------------------------------------------------------- rank gates

export function hullRank(d: ShipDef): number {
  const base = d.variantOf ?? d.id;
  return HULL_RANK_OVERRIDE[d.id] ?? HULL_RANK_OVERRIDE[base] ?? HULL_RANK_BY_CLASS[d.sizeClass] ?? 1;
}
/** Rank a mission needs: its type's gate, a bounty target's size class, and any contract-specific minimum. */
export function missionRank(m: Pick<Mission, 'type' | 'minRank' | 'targetShip'>): number {
  const target = m.type === 'bounty' && m.targetShip ? SHIP[m.targetShip] : undefined;
  return Math.max(MISSION_RANK[m.type] ?? 1, m.minRank ?? 1, target ? BOUNTY_RANK_BY_CLASS[target.sizeClass] ?? 1 : 1);
}
const rankMsg = (need: number) => `Requires pilot rank ${need}`;

// ---------------------------------------------------------------- reputation tiers

/** Tier of a numeric reputation (-100..100). */
export function repTier(value: number): RepTier {
  if (value <= REP_HOSTILE_MAX) return 'hostile';
  if (value < REP_TIER_MIN.neutral) return 'wary';
  if (value < REP_TIER_MIN.trusted) return 'neutral';
  if (value < REP_TIER_MIN.honoured) return 'trusted';
  return 'honoured';
}
/** What a tier (or a numeric reputation) grants. */
export function repUnlocks(t: RepTier | number): Readonly<RepUnlocks> { return REP_UNLOCKS[typeof t === 'number' ? repTier(t) : t]; }
export const tierIndex = (t: RepTier): number => REP_TIERS.indexOf(t);
export const factionTier = (p: Pick<Player, 'rep'>, faction: string): RepTier => repTier(p.rep[faction] ?? 0);

/** Announces a tier change between two reputation values of `faction`, if there is one. */
export function noteRepChange(faction: string, before: number, after: number): void {
  const from = repTier(before), to = repTier(after);
  if (from !== to) bus.emit('repTierChanged', { faction, from, to });
}

/** Title the player holds with a faction at Honoured, or ''. */
export function factionTitle(faction: string): string {
  const f = FACTION[faction]; if (!f) return '';
  return FACTION_TITLES[faction] ?? `${f.short} Honoured`;
}
/** Every title the player holds (one per Honoured faction). */
export function playerTitles(p: Pick<Player, 'rep'>): string[] {
  const out: string[] = [];
  for (const id in p.rep) if (FACTION[id] && repUnlocks(p.rep[id]).title) out.push(factionTitle(id));
  return out;
}

/** Returns '' if the player may buy hull `d`, otherwise the reason: pilot rank, then the hull faction's tier. */
export function hullAccess(p: Pick<Player, 'xp' | 'rep'>, d: ShipDef): string {
  const need = hullRank(d); if (rankOf(p) < need) return rankMsg(need);
  if (d.faction && FACTION[d.faction]) {
    const u = repUnlocks(p.rep[d.faction] ?? 0);
    if (d.sizeClass > u.factionHullClass) return `Requires ${u.factionHullClass ? 'Honoured' : 'Trusted'} standing with ${FACTION[d.faction].short}`;
  }
  return '';
}
/** Returns '' if the player may buy module `m`, otherwise the reason (faction modules need Trusted). */
export function moduleAccess(p: Pick<Player, 'rep'>, m: ModuleDef): string {
  if (m.faction && FACTION[m.faction] && !repUnlocks(p.rep[m.faction] ?? 0).factionModules) return `Requires Trusted standing with ${FACTION[m.faction].short}`;
  return '';
}
/** Returns '' if the player's rank and standing allow mission `m`. */
export function missionAccess(p: Pick<Player, 'xp' | 'rep'>, m: Pick<Mission, 'type' | 'minRank' | 'targetShip' | 'faction' | 'exclusive'>): string {
  const need = missionRank(m); if (rankOf(p) < need) return rankMsg(need);
  if (m.exclusive && tierIndex(factionTier(p, m.faction)) < tierIndex(m.exclusive)) return `Requires ${REP_TIER_NAME[m.exclusive]} standing with ${FACTION[m.faction]?.short ?? m.faction}`;
  return '';
}

// ---------------------------------------------------------------- old saves

/**
 * Estimated XP for a save made before progression existed, from what it records: kills, systems visited, bodies surveyed,
 * asteroid fields worked, rescues and wealth. Keeps veterans from restarting at rank 1 without inventing perks they never earned.
 */
/** Most XP an old save is credited per track: rank 13 at most, so nobody is promoted past what the record shows. */
const ESTIMATE_CAP = 2500;
export function estimateXp(o: { kills?: unknown; visited?: unknown; scanned?: unknown; depleted?: unknown; credits?: unknown }): Record<SkillTrack, number> {
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  const count = (v: unknown) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0);
  const sum = (v: unknown) => { let s = 0; if (v && typeof v === 'object' && !Array.isArray(v)) for (const k in v as object) s += n((v as any)[k]); return s; };
  const xp = emptyXp();
  xp.combat = Math.min(ESTIMATE_CAP, n(o.kills) * 30);
  xp.exploration = Math.min(ESTIMATE_CAP, Math.max(0, count(o.visited) - 1) * 15 + count(o.scanned) * 25);
  xp.mining = Math.min(ESTIMATE_CAP, sum(o.depleted) * 12);
  xp.trade = Math.min(ESTIMATE_CAP, Math.max(0, n(o.credits) - 6000) / 200);
  for (const t of SKILL_TRACKS) xp[t] = Math.floor(xp[t]);
  return xp;
}
