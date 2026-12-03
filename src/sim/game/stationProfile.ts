// Living stations (ISL-195): a deterministic profile of every station, base and settlement: how many people live and work there
// (population), how well built it is (upgrade level), how rich and how well kept it is (wealth, condition), and who runs it.
// Derived, never saved: an NPC station's profile is a pure function of its type, galaxy location, owning faction and the system's
// security status, so it is the same in every session and old saves regenerate it; a player holding's comes from its built modules.
// `deriveProfile` is pure (tests); `siteProfile` reads the game. Tuning is data (content/data/stationProfiles.ts).
import { FACTION } from '../../content/tables';
import { BASE_MODULES } from '../../content/data/bases';
import {
  CONDITION_WEAR, DEFAULT_TRAIT, FACTION_TRAITS, PIRATE_TRAIT, PLAYER_MODULES_PER_UPGRADE, PLAYER_POP, PLAYER_WEALTH, POP_BANDS, POP_SCALE, PROFILE_TYPES,
  PROFILE_WEIGHTS as W, SHIFTS, UPGRADE_MAX, UPGRADE_NAMES, type FactionTrait, type PopBandId,
} from '../../content/data/stationProfiles';
import { RNG, clamp } from '../../core/util';
import { galaxy, type Body, type Site } from './galaxy';
import { galaxySize, isScaled, mapExtent } from './galaxyScale';
import { bandOf, securityOf, type SecBand } from './security';
import { holdingOfSite, staffOf } from './bases';

/** The shared contract (Interiors v2, ISL-198 thread): interiors read `population`, `upgrade`, `security`, `wealth`, `faction` and `condition`;
 *  the rest is for the station screen and tests. */
export interface StationProfile {
  /** 0 = a skeleton crew .. 1 = a teeming city (log scale of `headcount`, POP_SCALE). */
  population: number;
  /** 0 (patched prefab) .. UPGRADE_MAX = 3 (flagship). */
  upgrade: number;
  /** 0 = null-sec .. 1 = the safest high-sec (the system's security status, -1..1, mapped). */
  security: number;
  /** 0 = poor .. 1 = rich. */
  wealth: number;
  /** Owning faction id ('player' for the player's holdings). */
  faction: string;
  condition: 'patched' | 'worn' | 'clean';
  /** The site id it describes. */
  id: string;
  owner: 'npc' | 'player';
  secBand: SecBand;
  /** 0 = the galaxy's rim, 1 = its centre. */
  core: number;
  /** Residents, crews and visitors on an ordinary day. */
  headcount: number;
  band: PopBandId; bandIndex: number;
  /** Service ids the site offers (the site's own list: the profile never adds or removes a counter). */
  services: readonly string[];
  /** The owner's colour. */
  accent: number;
}

export type ProfileInput =
  | { kind: 'npc'; id: string; /** STATION_TYPES id or `site:<kind>`. */ type: string; faction: string; services: readonly string[]; security: number; core: number; tech: number; capital: boolean }
  | { kind: 'player'; id: string; services: readonly string[]; security: number; core: number; modules: readonly { id: string; state: 'building' | 'built'; level: number }[]; staff: number };

export const PLAYER_ACCENT = 0x6fe08a;
const NEUTRAL = 0x8090a8;
const r2 = (v: number) => Math.round(v * 100) / 100;

export function traitOf(faction: string): FactionTrait {
  return FACTION_TRAITS[faction] ?? (FACTION[faction]?.pirate ? PIRATE_TRAIT : DEFAULT_TRAIT);
}
export function bandIndexOf(headcount: number): number {
  let k = 0; for (let i = 0; i < POP_BANDS.length; i++) if (headcount >= POP_BANDS[i].min) k = i; return k;
}
export const bandName = (p: Pick<StationProfile, 'bandIndex'>): string => POP_BANDS[p.bandIndex].name;
export const upgradeName = (p: Pick<StationProfile, 'upgrade'>): string => UPGRADE_NAMES[p.upgrade];
export const conditionOf = (wear: number): StationProfile['condition'] => wear < CONDITION_WEAR.clean ? 'clean' : wear < CONDITION_WEAR.worn ? 'worn' : 'patched';
/** Population 0..1 back to the band it falls in (interiors that only see the contract fields). */
export const bandOfPopulation = (population: number): number => bandIndexOf(10 ** (POP_SCALE.lo + clamp(population, 0, 1) * (POP_SCALE.hi - POP_SCALE.lo)));
/** Share of a station's walkers on their feet at galaxy-clock hour `hour` (0..24): all of them on the day shift, fewer at night. */
export const shiftShare = (hour: number): number => { const h = ((hour % 24) + 24) % 24; return h >= SHIFTS.dayFrom && h < SHIFTS.dayTo ? 1 : SHIFTS.nightWalkers; };

/** The profile of one site. Same input, same profile. */
export function deriveProfile(i: ProfileInput): StationProfile {
  const sec = clamp(i.security, -1, 1), core = clamp(i.core, 0, 1);
  let headcount: number, upgrade: number, wealth: number, faction: string, accent: number, wearAdj = 0;
  if (i.kind === 'player') {
    faction = 'player'; accent = PLAYER_ACCENT;
    const built = i.modules.filter(m => m.state === 'built');
    headcount = i.staff + built.reduce((n, m) => n + (PLAYER_POP[m.id] ?? PLAYER_POP.other) * Math.max(1, m.level), 0);
    upgrade = Math.floor((built.length + built.reduce((n, m) => n + Math.max(0, m.level - 1), 0)) / PLAYER_MODULES_PER_UPGRADE);
    wealth = PLAYER_WEALTH.base + PLAYER_WEALTH.perUpgrade * Math.min(UPGRADE_MAX, upgrade) + PLAYER_WEALTH.perStaff * i.staff;
  } else {
    faction = i.faction; accent = FACTION[i.faction]?.color ?? NEUTRAL;
    const base = PROFILE_TYPES[i.type] ?? PROFILE_TYPES.tradehub, tr = traitOf(i.faction), r = new RNG(`profile|${i.id}|${i.type}`);
    const tech = clamp(i.tech, 1, 5) - 3, cap = i.capital ? 1 : 0;
    const logPop = base.pop + W.popPerSec * sec + W.popPerCore * core + W.popPerTech * tech + W.capitalPop * cap + tr.pop + W.popJitter * (r.next() * 2 - 1);
    headcount = Math.round(10 ** logPop);
    upgrade = base.upgrade + W.upgradePerSec * sec + W.upgradePerCore * (core - 0.5) + W.upgradePerTech * tech + W.capitalUpgrade * cap + tr.upgrade + W.upgradeJitter * (r.next() * 2 - 1);
    wealth = base.wealth + W.wealthPerSec * sec + W.wealthPerCore * (core - 0.5) + W.wealthPerTech * tech + W.capitalWealth * cap + tr.wealth + W.wealthJitter * (r.next() * 2 - 1);
    wearAdj = tr.wear;
  }
  upgrade = clamp(Math.round(upgrade), 0, UPGRADE_MAX);
  const bandIndex = bandIndexOf(headcount);
  const wear = clamp(W.wearBase + W.wearPerSec * sec + W.wearPerUpgrade * (upgrade - 1.5) + wearAdj, 0, 1);
  return {
    population: r2(clamp((Math.log10(Math.max(1, headcount)) - POP_SCALE.lo) / (POP_SCALE.hi - POP_SCALE.lo), 0, 1)), upgrade,
    security: r2((sec + 1) / 2), wealth: r2(clamp(wealth, 0, 1)), faction, condition: conditionOf(wear),
    id: i.id, owner: i.kind, secBand: bandOf(sec), core, headcount, band: POP_BANDS[bandIndex].id, bandIndex, services: i.services.slice(), accent,
  };
}

/** Radius of the galaxy disc in map units (centre at 0, 0). */
const galaxyRadius = (): number => isScaled(galaxySize()) ? Math.max(1, mapExtent()) : 1150;
/** 0 at the rim, 1 at the centre. */
export function coreOf(sysId: number): number {
  const s = galaxy()[sysId]; if (!s) return 0;
  return clamp(1 - Math.hypot(s.x, s.y) / galaxyRadius(), 0, 1);
}

/** What the profile of a site is made of, read from the game. Null for a site nobody lives at (ruins, wild ground). */
export function profileInputOf(s: Site, b: Pick<Body, 'kind' | 'sub'>): ProfileInput | null {
  const security = securityOf(s.sysId), core = coreOf(s.sysId), h = holdingOfSite(s.id);
  if (h) return { kind: 'player', id: s.id, services: s.services, security, core, modules: h.modules.map(m => ({ id: m.id, state: m.state, level: m.level })), staff: staffOf(h).crew.length };
  const type = b.kind === 'station' ? b.sub : `site:${s.kind}`;
  if (!PROFILE_TYPES[type]) return null;
  const sys = galaxy()[s.sysId];
  return { kind: 'npc', id: s.id, type, faction: s.faction, services: s.services, security, core, tech: s.tech, capital: !!sys?.capital };
}

/** The profile of a site in the running game, or null where nobody lives. */
export function siteProfile(s: Site, b: Pick<Body, 'kind' | 'sub'>): StationProfile | null {
  const i = profileInputOf(s, b); return i ? deriveProfile(i) : null;
}

/** Content check, in the style of validateBases(): returns problems (empty = valid). */
export function validateStationProfiles(stationTypes: readonly string[], siteKinds: readonly string[]): string[] {
  const e: string[] = [];
  for (let i = 0; i < POP_BANDS.length; i++) {
    const b = POP_BANDS[i];
    if (i === 0 ? b.min !== 0 : !(b.min > POP_BANDS[i - 1].min)) e.push(`popBand[${b.id}]: min must start at 0 and rise`);
    if (!(b.crowd > 0 && b.crowd <= 3)) e.push(`popBand[${b.id}]: crowd 0..3`);
    if (!(b.walkers >= 0 && b.walkers <= 1)) e.push(`popBand[${b.id}]: walkers 0..1`);
    if (i > 0 && b.crowd < POP_BANDS[i - 1].crowd) e.push(`popBand[${b.id}]: a busier band never has a smaller crowd`);
  }
  if (UPGRADE_NAMES.length !== UPGRADE_MAX + 1) e.push('one upgrade name per level');
  for (const t of stationTypes) if (!PROFILE_TYPES[t]) e.push(`station type '${t}' has no profile baseline`);
  for (const k of siteKinds) if (!PROFILE_TYPES[`site:${k}`]) e.push(`settlement kind '${k}' has no profile baseline`);
  for (const [t, v] of Object.entries(PROFILE_TYPES)) {
    if (!(v.pop >= 1 && v.pop <= 7)) e.push(`profileType[${t}]: pop is log10 of a headcount, 1..7`);
    if (!(v.upgrade >= 0 && v.upgrade <= UPGRADE_MAX)) e.push(`profileType[${t}]: upgrade 0..${UPGRADE_MAX}`);
    if (!(v.wealth >= 0 && v.wealth <= 1)) e.push(`profileType[${t}]: wealth 0..1`);
    const k = t.startsWith('site:') ? t.slice(5) : t;
    if (!(t.startsWith('site:') ? siteKinds : stationTypes).includes(k)) e.push(`profileType[${t}]: unknown type`);
  }
  for (const [f, tr] of Object.entries(FACTION_TRAITS)) {
    if (!FACTION[f]) e.push(`factionTrait[${f}]: unknown faction`);
    if (Math.abs(tr.pop) > 1 || Math.abs(tr.upgrade) > 1 || Math.abs(tr.wealth) > 0.3 || Math.abs(tr.wear) > 0.5) e.push(`factionTrait[${f}]: out of range`);
  }
  for (const k of Object.keys(PLAYER_POP)) if (k !== 'other' && !BASE_MODULES.some(m => m.id === k)) e.push(`playerPop[${k}]: not a base module`);
  for (const [k, v] of Object.entries(PLAYER_POP)) if (!(v >= 0)) e.push(`playerPop[${k}]: must be >= 0`);
  if (!(PLAYER_MODULES_PER_UPGRADE > 0)) e.push('playerModulesPerUpgrade must be > 0');
  if (!(POP_SCALE.hi > POP_SCALE.lo)) e.push('popScale: hi above lo');
  if (!(CONDITION_WEAR.clean < CONDITION_WEAR.worn)) e.push('conditionWear: clean below worn');
  if (!(SHIFTS.dayFrom >= 0 && SHIFTS.dayFrom < SHIFTS.dayTo && SHIFTS.dayTo <= 24 && SHIFTS.nightWalkers >= 0 && SHIFTS.nightWalkers <= 1)) e.push('shifts: 0 <= dayFrom < dayTo <= 24, nightWalkers 0..1');
  return e;
}
