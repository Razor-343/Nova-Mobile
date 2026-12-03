// Deterministic station generator (ISL-186, Addendum E8): a player station from its modules, or an NPC station / military base / shipyard from its type, faction
// and services -> the same spine layout the ships use (generate.ts layoutSpine), plus interactive points, ambient figures and closed doors.
// Pure: no DOM, no three.js, no player state. `stationInputOf` (dock.ts) reads the game; `applyLocks` takes standing as a function.
import { Rng } from '../core/rng';
import { BASE_MODULES } from '../content/data/bases';
import { FACTION } from '../content/data/factions';
import { t } from '../core/i18n';
import { siteTabs } from '../ui/siteTabs';
import { hash32, layoutSpine, walkIx, clampClass, type InteriorLayout, type InteractivePoint, type Npc, type PlacedRoom, type RoomLock } from './generate';
import { ROOMS, type RoomType } from './rooms';
import { PLAYER_CLASS, STATION_SETS, playerRoomOf } from './stationSets';

/** The part of a station profile (ISL-195 StationProfile, which is assignable to this) the layout reads: `upgrade` gates rooms (SideSpec.minUpgrade), `condition` and `wealth` dress the scene. */
export interface StationLook { upgrade: number; wealth: number; condition: 'patched' | 'worn' | 'clean' }
export type StationInput =
  | { kind: 'player'; id: string; modules: readonly { id: string; state: 'building' | 'built' }[]; services: readonly string[]; profile?: StationLook }
  | { kind: 'npc'; id: string; /** A STATION_TYPES id. */ type: string; faction: string; services: readonly string[]; profile?: StationLook };

export const PLAYER_ACCENT = 0x6fe08a;
const NPC_TINTS = [0xd8b080, 0x80b0d8, 0xb0d880, 0xd880a8, 0xe8e0a0, 0xa0a0e8];
const MAX_NPCS = 28;

interface RoomPlan { type: RoomType; status?: 'building'; access?: { faction: string; minRep: number } }
interface Plan { seed: string; cls: number; accent: number; bow: RoomPlan; stern: RoomPlan; sides: RoomPlan[]; mine: 'station' | null }

const blend = (a: number, b: number, k: number): number => {
  const ch = (s: number) => ((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k;
  return (Math.round(ch(16)) << 16) | (Math.round(ch(8)) << 8) | Math.round(ch(0));
};

function playerPlan(i: Extract<StationInput, { kind: 'player' }>): Plan {
  // Module order must not matter: sort by the content table's order, then state.
  const order = (id: string) => { const k = BASE_MODULES.findIndex(m => m.id === id); return k < 0 ? 999 : k; };
  const mods = [...i.modules].sort((a, b) => order(a.id) - order(b.id) || a.id.localeCompare(b.id) || a.state.localeCompare(b.state));
  const plan = (m: { id: string; state: string }): RoomPlan => ({ type: playerRoomOf(m.id), ...(m.state === 'building' ? { status: 'building' as const } : {}) });
  const core = mods.find(m => m.id === 'core'), dock = mods.find(m => m.id === 'dock');
  const rest = mods.filter(m => m !== core && m !== dock).slice(0, 10);
  return {
    seed: `player|${[...i.modules].map(m => m.id).sort().join(',')}`, cls: PLAYER_CLASS, accent: PLAYER_ACCENT, mine: 'station',
    bow: core ? plan(core) : { type: 'core' }, stern: dock ? plan(dock) : { type: 'dockbay' }, sides: rest.map(plan),
  };
}

function npcPlan(i: Extract<StationInput, { kind: 'npc' }>): Plan {
  const set = STATION_SETS[i.type] ?? STATION_SETS.tradehub, f = FACTION[i.faction];
  const gate = (minRep?: number) => (f && minRep ? { access: { faction: i.faction, minRep } } : {});
  const upgrade = i.profile?.upgrade ?? Infinity; // no profile: the full set
  const sides: RoomPlan[] = set.sides.filter(s => (!s.svc || s.svc.some(v => i.services.includes(v))) && upgrade >= (s.minUpgrade ?? 0)).map(s => ({ type: s.room, ...gate(s.minRep) }));
  return { seed: `npc|${i.id}|${i.type}|u${i.profile ? Math.min(3, Math.max(0, Math.floor(i.profile.upgrade))) : 'x'}`, cls: set.cls, accent: blend(f?.color ?? 0x8090a8, set.tint, 0.35), mine: null, bow: { type: set.bow, ...gate(set.bowMinRep) }, stern: { type: set.stern }, sides };
}

export function generateStation(i: StationInput): InteriorLayout {
  const plan = i.kind === 'player' ? playerPlan(i) : npcPlan(i);
  const cls = clampClass(plan.cls), rng = new Rng(hash32(plan.seed));
  const sp = layoutSpine(plan.seed, cls, rng, plan.bow.type, plan.stern.type, plan.sides.map(s => s.type));
  const plans = [plan.bow, plan.stern, ...plan.sides];
  sp.rooms.forEach((r, k) => { if (plans[k].status) r.status = plans[k].status; if (plans[k].access) r.access = plans[k].access; });
  const tabs = siteTabs(i.services, plan.mine);
  const points: InteractivePoint[] = [], npcs: Npc[] = [];
  for (const r of sp.rooms) {
    const def = ROOMS[r.type], fy = r.door.y < r.y ? r.y + r.h - 1 : r.y; // the wall away from the spine
    const offered = (def.points ?? []).filter(p => tabs.includes(p.tab));
    offered.forEach((p, k) => points.push({ id: `${r.id}:${p.tab}`, roomId: r.id, tab: p.tab, label: p.label, colour: p.colour, x: r.x + Math.floor((r.w * (k + 1)) / (offered.length + 1)), y: fy }));
    if (r.status === 'building' || !def.crowd) continue;
    const n = Math.min(def.crowd, Math.round(def.crowd * (0.5 + rng.next() * 0.5)));
    const cap = r.door.y === sp.spine.y; // caps have their door in a side wall: keep that row clear
    for (let k = 0; k < n && npcs.length < MAX_NPCS; k++) {
      const cx = r.x + Math.floor(rng.next() * r.w), cy = r.y + Math.floor(rng.next() * r.h);
      if (cy === fy || (cap ? cy === r.door.y : cx === r.door.x)) continue;
      npcs.push({ id: `${r.id}#${k}`, roomId: r.id, x: cx + 0.25 + rng.next() * 0.5, y: cy + 0.25 + rng.next() * 0.5, tint: NPC_TINTS[Math.floor(rng.next() * NPC_TINTS.length)], phase: rng.next() * 6.28 });
    }
  }
  // You arrive from the docking bay at the far end of the spine.
  return { ...sp, kind: 'station', points, npcs, accent: plan.accent, hostOf: [], ...(i.profile ? { look: { wealth: i.profile.wealth, condition: i.profile.condition } } : {}), spawn: { x: sp.spine.x1, y: sp.spine.y, deck: 0 } };
}

/** Closes the doors of rooms still being built and of restricted rooms the player has too little standing for. Returns a new layout; `l` is not changed.
 *  Points inside closed rooms are dropped. `standing(faction)` is the player's reputation with that faction. */
export function applyLocks(l: InteriorLayout, standing: (faction: string) => number): InteriorLayout {
  const walk = l.walk.slice(), locks: RoomLock[] = [], shut = new Set<string>();
  const lock = (r: PlacedRoom, kind: RoomLock['kind'], reason: string) => { walk[walkIx(l, r.door.x, r.door.y, r.deck)] = 0; shut.add(r.id); locks.push({ roomId: r.id, kind, reason, door: { ...r.door } }); };
  for (const r of l.rooms) {
    const name = ROOMS[r.type].name;
    if (r.status === 'building') lock(r, 'building', t('interior.sealed', { room: name }));
    else if (r.access && standing(r.access.faction) < r.access.minRep) {
      lock(r, 'restricted', t('interior.restricted', { room: name, faction: FACTION[r.access.faction]?.short ?? r.access.faction, need: r.access.minRep, have: Math.round(standing(r.access.faction)) }));
    }
  }
  return { ...l, walk, locks, points: l.points.filter(p => !shut.has(p.roomId)) };
}
