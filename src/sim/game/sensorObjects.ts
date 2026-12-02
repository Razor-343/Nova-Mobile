// ISL-62 (addendum C1): every physical thing in a system as a SpaceObject, from one place: system bodies (stations,
// asteroid fields, galaxy derelicts), ISL-60 contacts (anomalies, drifting derelicts, scan sites) at seeded positions,
// ships, combat wrecks and the sites the player's missions need. The sensors (sensors.ts) never look anywhere else.
import { FACTION } from '../../content/tables';
import { SIGS, type SigDef } from '../../content/data/sensors';
import { RNG } from '../../core/util';
import { GALAXY_SEED, findSite, type SysDetail, type Body } from './galaxy';
import { contactsIn, type Contact } from './exploration';
import { P } from './state';
import type { SpaceObject, ObjKind } from './sensors';
import type { Arena, SimShip } from './arena';

const sig = (k: string, over: Partial<SigDef> = {}): SigDef => ({ ...SIGS[k], ...over });

// ---------------------------------------------------------------- mission sites

/** A place a mission needs the player to go. Providers return these for a system; ISL-61's guaranteed sites plug in here. */
export interface MissionSite { id: string; name: string; x?: number; z?: number; bodyIdx?: number; }
export type MissionSiteProvider = (sysId: number, det: SysDetail) => MissionSite[];
const providers: MissionSiteProvider[] = [];
/** Adds a mission-site provider (campaign flow registers its wreck and objective sites). Returns the remove function. */
export function registerMissionSites(fn: MissionSiteProvider): () => void { providers.push(fn); return () => { const i = providers.indexOf(fn); if (i >= 0) providers.splice(i, 1); }; }

/** Built-in providers: contract missions and campaign objectives that point at a body in this system. */
const builtinSites: MissionSiteProvider = (sysId, det) => {
  const out: MissionSite[] = [];
  const bodyOf = (siteId: string | undefined) => { const b = siteId ? det.bodies.find(x => x.sites.some(s => s.id === siteId)) : undefined; return b; };
  for (const m of P.missions) {
    if (m.done || m.destSys !== sysId) continue;
    if ((m.type === 'survey' || m.type === 'gen') && m.bodyId) { const b = det.bodies.find(x => x.id === m.bodyId); if (b) out.push({ id: `m:${m.id}`, name: m.type === 'gen' ? `${m.title}` : `Survey: ${b.name}`, bodyIdx: b.idx }); }
    else if (m.destSite) { const b = bodyOf(m.destSite); if (b) out.push({ id: `m:${m.id}`, name: `${m.title}`, bodyIdx: b.idx }); }
  }
  for (const [mid, pr] of Object.entries(P.story?.obj ?? {})) {
    if (!pr || pr.met || pr.sys !== sysId || P.story.missions[mid] !== 'active') continue;
    const s = pr.site ? findSite(pr.site)?.site : undefined;
    if (s) out.push({ id: `m:${mid}`, name: 'Mission objective', bodyIdx: s.bodyIdx });
  }
  return out;
};

export function missionSites(sysId: number, det: SysDetail): MissionSite[] {
  const out = builtinSites(sysId, det);
  for (const p of providers) out.push(...p(sysId, det));
  return out;
}

// ---------------------------------------------------------------- positions of ISL-60 contacts

const sitePos = new Map<string, { x: number; z: number }>();
/** Where an ISL-60 contact sits, from the star: seeded by the galaxy and the contact id, between the inner and outer system.
 *  Never moves relative to the star (the real layout's arena puts the star wherever its co-moving frame does, ISL-63). */
export function contactPos(c: Contact, det: SysDetail): { x: number; z: number } {
  const key = `${c.id}|${det.extent}`, hit = sitePos.get(key); if (hit) return hit;
  const r = new RNG(`xpos|${GALAXY_SEED}|${c.id}`);
  const a = r.range(0, Math.PI * 2), d = det.extent * (0.12 + 0.78 * Math.sqrt(r.next()));
  const p = { x: Math.cos(a) * d, z: Math.sin(a) * d }; sitePos.set(key, p); return p;
}
export const resetSensorSites = () => sitePos.clear();

// ---------------------------------------------------------------- object builders

const bodyKind = (b: Body): ObjKind | null => b.kind === 'station' ? 'station' : b.kind === 'field' ? 'field' : b.kind === 'derelict' ? 'derelict' : null;
function bodyObject(b: Body): SpaceObject | null {
  const kind = bodyKind(b); if (!kind) return null;
  const s = kind === 'station' ? sig('station') : kind === 'field' ? sig('field') : sig('derelict_' + (SIGS['derelict_' + b.sub] ? b.sub : 'freighter'));
  return { id: `b:${b.id}`, kind, name: b.holding !== undefined ? `${b.name} (yours)` : b.name, x: b.x, z: b.z, radius: b.radius, sig: s, bodyIdx: b.idx, faction: b.faction };
}

const KIND_OF_CONTACT: Record<string, ObjKind> = { anomaly: 'anomaly', derelict: 'derelict', scansite: 'scansite' };
function contactObject(c: Contact, det: SysDetail): SpaceObject {
  const p = contactPos(c, det), st = det.bodies[0];
  const base = c.def.kind === 'derelict' ? sig('contact_derelict') : sig(c.def.kind);
  return { id: `x:${c.id}`, kind: KIND_OF_CONTACT[c.def.kind], name: c.def.name, x: st.x + p.x, z: st.z + p.z, radius: 60, sig: base, hard: c.def.scan, contactId: c.id };
}

const lawful = (faction: string) => !FACTION[faction]?.pirate && faction !== 'redwake';
function shipObject(a: Arena, s: SimShip): SpaceObject {
  const k = s.contact; const transponder = lawful(s.faction) || s.ally;
  // The ship's own heat and cross-section (drive plume included), as the combat sensors see it. A cold hull still shows a little.
  const pinging = s.isPlayer ? a.sensors.sigBoost() : 1;
  return {
    id: `s:${s.id}`, kind: 'ship', name: s.name, x: s.x, z: s.z, radius: Math.max(20, s.radius),
    sig: { heat: Math.max(0.2, k.ir) * pinging, radar: k.radar * pinging, emission: (transponder ? 3 : 0.5) + (s.isPlayer ? a.sensors.emission() : 0), metal: 1 + s.def.size, rad: 0.4, transponder },
    moving: true, hostile: !s.isPlayer && a.hostile(a.player, s), faction: s.faction, shipId: s.id, mission: !!s.missionId || !!s.story?.mission,
  };
}

/** Every object in the system as the sensors should see it right now. Cheap enough to call a few times a second. */
export function gatherObjects(a: Arena): SpaceObject[] {
  const det = a.det, out: SpaceObject[] = [];
  for (const b of det.bodies) { const o = bodyObject(b); if (o) out.push(o); }
  for (const c of contactsIn(det.sys.id)) out.push(contactObject(c, det));
  for (const w of a.wrecks) out.push(w);
  for (const s of a.ships) if (!s.isPlayer && !s.dead) out.push(shipObject(a, s));
  const have = new Map(out.map(o => [o.id, o]));
  for (const m of missionSites(det.sys.id, det)) {
    const b = m.bodyIdx !== undefined ? det.bodies[m.bodyIdx] : undefined;
    const x = m.x ?? b?.x, z = m.z ?? b?.z; if (x === undefined || z === undefined) continue;
    const bo = b ? have.get(`b:${b.id}`) : undefined;
    if (bo) { bo.mission = true; continue; } // the site is already a station or derelict: just mark it
    out.push({ id: m.id, kind: 'mission', name: m.name, x, z, radius: b ? Math.max(40, b.radius) : 60, sig: sig('mission'), mission: true, bodyIdx: m.bodyIdx });
  }
  return out;
}

/** A wreck left by a destroyed ship: cold, fixed, found with a ping (or a magnetometer). */
export function wreckObject(sysId: number, n: number, s: { name: string; x: number; z: number; size: number }): SpaceObject {
  const scale = 1 + s.size * 0.6;
  return { id: `w:${sysId}:${n}`, kind: 'wreck', name: `Wreck of ${s.name}`, x: s.x, z: s.z, radius: 30 * scale, sig: sig('wreck', { radar: SIGS.wreck.radar * scale, metal: SIGS.wreck.metal * scale }) };
}

/** Live position of a moving object (a ship, by shipId) for the per-frame HUD. No allocation; undefined when it is gone. */
export const livePos = (a: Arena) => (o: SpaceObject): { x: number; z: number } | undefined => {
  if (o.shipId === undefined) return undefined;
  for (const s of a.ships) if (s.id === o.shipId) return s.dead ? undefined : s;
  return undefined;
};
