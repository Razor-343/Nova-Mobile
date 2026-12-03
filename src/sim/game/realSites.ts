// Settlements, stations and derelicts on the real layout (ISL-63 switch-over, AC2 and AC8). realDetail.ts turns a real
// system into natural game bodies; this lays the inhabited galaxy on top with the same rules as the legacy generator
// (galaxy.ts generateDetail), so everything the campaign, missions, the tutorial and ISL-61's expedition places rely on
// holds on both layouts: inhabited systems get their main-world cities and stations by tech level, every landable body
// has wild ground or ruins to mount an expedition at, danger brings derelicts, minor groups hold small settlements.
// What changes is where things are. Stations orbit their planet between low orbit and geostationary altitude, or ride a
// planet's L4 / L5 point when they orbit the star; wrecks drift on free orbits or collect at Lagrange points.
//
// Ids are structural (`<sys>:p2st0`, `<sys>:w1`), never running counters, so they survive changes elsewhere (D5).
// Generation draws from its own stream, so nothing here moves a natural body.
import { RNG, TAU, hashStr, makeName } from '../../core/util';
import { FACTION } from '../../content/tables';
import { ASTRO, PHYS } from '../../content/data/astro';
import { STATION_TYPES, SITE_SERVICES, Site, Sys } from './galaxy';
import { periodS } from './astro';
import { RealDetail, RealGameBody, realDetail, updateRealOrbits } from './realDetail';
import { SlotFrame, allocSlot, slotFrame, takeSlot } from './orbitSlots';
import type { Orbit } from './systemGen';
import { kmToGu } from './scale';

const STATION_COLOR = 0xaaaaaa, DERELICT_COLOR = 0x666b74;
const logUniform = (r: RNG, [a, b]: readonly number[]) => Math.exp(r.range(Math.log(a), Math.log(b)));
const between = (r: RNG, [a, b]: readonly number[]) => r.range(a, b);
const LIVING = ['terran', 'ocean', 'jungle'];

/** The full real-layout detail of a galaxy system: natural bodies plus sites, stations and derelicts. Pure in the system. */
export function realSystemDetail(sys: Sys): RealDetail {
  const det = realDetail(sys);
  const r = new RNG(hashStr(`isl63-sites:${sys.seed}`));
  const { bodies } = det;
  const inhabited = sys.faction !== 'none';
  const pirate = !!FACTION[sys.faction]?.pirate;
  const star = bodies[0];
  const site = (body: RealGameBody, kind: string, name: string, econ: string, services: string[], desc: string, faction = sys.faction): Site => {
    const s: Site = { id: `${body.id}/${body.sites.length}`, name, kind, econ, services: services.slice(), tech: Math.max(1, sys.tech), faction, desc,
      bodyIdx: body.idx, sysId: sys.id, fee: 0, minRep: -30 };
    body.sites.push(s); return s;
  };
  const addBody = (b: Omit<RealGameBody, 'idx' | 'sysId' | 'x' | 'z' | 'sites' | 'seed' | 'realId'>): RealGameBody => {
    const body: RealGameBody = { ...b, realId: b.id, idx: bodies.length, sysId: sys.id, x: 0, z: 0, sites: [], seed: hashStr(b.id) };
    bodies.push(body); return body;
  };

  const giant = (b: RealGameBody) => b.sub === 'gas' || b.sub === 'icegiant';
  const landable = (b: RealGameBody) => (b.kind === 'planet' || b.kind === 'moon') && !giant(b);
  const planets = bodies.filter(b => b.kind === 'planet' && b.realKind === 'planet');
  const hz = det.real.hzAU;
  const aOf = (b: RealGameBody) => b.orbit?.aAU ?? 0;
  const inHz = (b: RealGameBody) => aOf(b) >= hz[0] && aOf(b) <= hz[1];
  // The main world: a living world in the habitable zone, else any living world, else the first landable world that is
  // not molten or toxic, else anything landable. Systems with no landable body have no main world (stations only).
  // Sub-moons (ISL-147) are left out here and get their wild ground from their own stream below, so no older draw moves.
  const worlds = bodies.filter(b => landable(b) && !b.subMoon);
  const mainWorld = worlds.find(b => b.kind === 'planet' && LIVING.includes(b.sub) && inHz(b)) ?? worlds.find(b => b.kind === 'planet' && LIVING.includes(b.sub))
    ?? worlds.find(b => b.kind === 'planet' && !b.hot) ?? worlds.find(b => !b.hot) ?? worlds[0] ?? null;

  // ---- settlements (same rules as the legacy layout)
  if (inhabited && !pirate) {
    const econs = sys.tech >= 4 ? ['hightech', 'trade', 'industrial'] : sys.tech >= 2 ? ['industrial', 'agri', 'trade', 'tourism'] : ['agri', 'colony', 'mining'];
    if (mainWorld) {
      const nCities = sys.capital ? 3 : sys.tech >= 3 ? 2 : 1;
      for (let c = 0; c < nCities; c++) {
        const kind = sys.tech >= 2 ? 'city' : 'colony';
        const s = site(mainWorld, kind, makeName(r) + (kind === 'city' ? r.pick([' City', ' Prime', ' Landing', ' Spire', '']) : r.pick([' Colony', ' Settlement', ' Station'])),
          c === 0 && sys.capital ? 'trade' : r.pick(econs), SITE_SERVICES[kind], kind === 'city' ? 'A crowded port city with a sprawl of landing pads.' : 'A young colony still living out of prefabs.');
        if (sys.tech < 2) s.services = s.services.filter(x => x !== 'shipyard');
      }
    }
    for (const b of worlds) {
      if (b === mainWorld || !r.chance(0.12 + sys.tech * 0.07)) continue;
      const mining = (b.res.ferrous || 0) + (b.res.rareearth || 0) + (b.res.crystal || 0) > 0.9;
      if (mining) site(b, 'dig', makeName(r) + r.pick([' Pit', ' Works', ' Deep', ' Quarry']), 'mining', SITE_SERVICES.dig, 'An open-cast mine with a pad cut into the rim.');
      else site(b, r.chance(0.5) ? 'colony' : 'outpost', makeName(r) + r.pick([' Outpost', ' Base', ' Hold', ' Camp']), r.pick(['colony', 'mining', 'agri', 'research']),
        r.chance(0.5) ? SITE_SERVICES.colony : SITE_SERVICES.outpost, 'A sealed habitat and a strip of fused regolith.');
    }
  }
  // Wild sites and ruins: every landable body has somewhere to set down (ISL-61 expedition places).
  for (const b of worlds) {
    const n = r.int(1, b.kind === 'planet' ? 3 : 1);
    for (let i = 0; i < n; i++) {
      if (r.chance(sys.faction === 'covenant' ? 0.25 : 0.08)) site(b, 'ruins', r.pick(['Sunken', 'Shattered', 'Silent', 'Buried', 'Glass', 'Hollow']) + ' ' + r.pick(['Vault', 'Causeway', 'Spires', 'Archive', 'Gate', 'Terraces']),
        'research', SITE_SERVICES.ruins, 'Structures older than any living culture, half swallowed by the ground.', 'none');
      else site(b, 'wild', r.pick(['Northern', 'Equatorial', 'Southern', 'Polar', 'Highland', 'Lowland', 'Rift']) + ' ' + r.pick(['Flats', 'Basin', 'Ridge', 'Shelf', 'Plateau', 'Wastes', 'Scarp']),
        'mining', SITE_SERVICES.wild, 'Unclaimed ground. Nobody will stop you digging.', 'none');
    }
  }

  // ---- stations
  // ISL-147: every structure takes an orbital slot (orbitSlots.ts) so nothing passes through anything else, and is built at a real
  // size for its class. The draws from `r` are the ones the layout always made, in the same order, so names and the preferred
  // orbits stay; the slot is the free radius nearest the preferred one. Sizes and fallbacks draw from their own stream.
  const sr = new RNG(hashStr(`isl147-slots:${sys.seed}`));
  const frames = new Map<number, SlotFrame>();
  const frameOf = (idx: number): SlotFrame => { let f = frames.get(idx); if (!f) { f = slotFrame(det, idx); frames.set(idx, f); } return f; };
  const lTaken = new Set<string>();
  const hostMass = det.real.binary?.type === 'P' ? det.real.totalMass : det.real.stars[0].mass;
  /** A free circular star orbit near aAU for a structure of radius sizeKm, or null. */
  const starSlot = (aAU: number, sizeKm: number) => {
    const f = frameOf(0), s = allocSlot(f, aAU * PHYS.AU_KM, sizeKm);
    if (!s) return null;
    return { slot: s, orbit: { aAU: s.rKm / PHYS.AU_KM, e: 0, inclDeg: 0, w: 0, M0: 0, periodS: periodS(s.rKm / PHYS.AU_KM, hostMass) } };
  };
  /** The L4 or L5 point of `host` (lead +1 = L4) if no structure holds it yet, else the other one, else null. */
  const lagrangeSlot = (host: RealGameBody, lead: number): number | null => {
    for (const l of [lead, -lead]) { const k = `${host.id}L${l > 0 ? 4 : 5}`; if (!lTaken.has(k)) { lTaken.add(k); return l; } }
    return null;
  };
  const nSt = new Map<string, number>();
  const stationAt = (parent: RealGameBody, type: string, faction = sys.faction): RealGameBody => {
    const t = STATION_TYPES[type];
    const k = nSt.get(parent.id) ?? 0; nSt.set(parent.id, k + 1);
    const id = parent.kind === 'star' ? `${sys.id}:st${k}` : `${parent.id}st${k}`;
    const name = `${makeName(r)} ${t.name}`;
    const sizeKm = between(sr, ASTRO.stationSizeKm[ASTRO.stationClass[type] ?? 'standard']) / 2, radius = kmToGu(sizeKm);
    const common = { id, kind: 'station' as const, sub: type, name, realKind: 'station' as const, radius, radiusKm: sizeKm, massE: 0,
      color: FACTION[faction]?.color ?? STATION_COLOR, faction, res: {}, grav: 0, hot: false, ring: false, desc: t.desc };
    let st: RealGameBody | null = null;
    if (parent.kind !== 'star') {
      // A circular orbit around the planet, period from Kepler III with the planet's mass, in the free slot nearest the drawn altitude.
      const want = parent.radiusKm + logUniform(r, ASTRO.stationAltKm), a0 = r.range(0, TAU);
      const f = frameOf(parent.idx), slot = allocSlot(f, want, sizeKm, [0], parent.radiusKm + ASTRO.stationAltKm[1]);
      if (slot) {
        const period = periodS(slot.rKm / PHYS.AU_KM, parent.massE * PHYS.EARTH_MASS_SUN);
        st = addBody({ ...common, parent: parent.idx, orbitR: kmToGu(slot.rKm), a0, w: TAU / period, orbit: null, layer: slot.layer });
        takeSlot(f, id, slot, sizeKm);
      }
    }
    if (!st) {
      // Star-orbiting stations (and any a crowded planet cannot hold) share a planet's orbit at its L4 or L5 point (60 degrees
      // ahead or behind), else sit in the habitable zone.
      const host = mainWorld?.kind === 'planet' && mainWorld.orbit ? mainWorld : planets.find(p => p.orbit) ?? null;
      const lead = host?.orbit ? lagrangeSlot(host, r.chance(0.5) ? 1 : -1) : null;
      if (host?.orbit && lead !== null) {
        st = addBody({ ...common, parent: 0, orbitR: host.orbitR, a0: 0, w: host.w, orbit: { ...host.orbit, M0: host.orbit.M0 + lead * Math.PI / 3 }, layer: 0 });
      } else {
        const aAU = hz[0] + (hz[1] - hz[0]) * (host?.orbit ? sr : r).range(ASTRO.stationHzFrac[0], ASTRO.stationHzFrac[1]);
        const M0 = (host?.orbit ? sr : r).range(0, TAU);
        const free = starSlot(aAU, sizeKm);
        const orbit = free ? { ...free.orbit, M0 } : { aAU, e: 0, inclDeg: 0, w: 0, M0, periodS: periodS(aAU, hostMass) };
        st = addBody({ ...common, parent: 0, orbitR: 0, a0: 0, w: TAU / orbit.periodS, orbit, layer: free?.slot.layer ?? 0 });
        if (free) takeSlot(frameOf(0), id, free.slot, sizeKm);
      }
    }
    const s = site(st, 'station', st.name, t.econ, t.services, t.desc, faction);
    if (type === 'military') s.minRep = 15;
    return st;
  };
  const giants = planets.filter(giant);
  const fields = bodies.filter(b => b.kind === 'field');
  const anyPlanet = (): RealGameBody => (planets.length ? r.pick(planets) : mainWorld ?? star);
  const outer = planets.length ? planets.reduce((m, b) => (aOf(b) > aOf(m) ? b : m)) : star;
  const main = mainWorld ?? anyPlanet();
  if (pirate) {
    stationAt(anyPlanet(), 'pirate');
    if (sys.capital) { stationAt(anyPlanet(), 'pirate'); stationAt(star, 'shipyard'); }
  } else if (inhabited) {
    if (sys.tech >= 2) stationAt(main, 'tradehub');
    if (sys.tech >= 3 && r.chance(0.7)) stationAt(main, 'shipyard');
    if (sys.tech >= 4 || sys.capital) stationAt(anyPlanet(), 'research');
    if (sys.capital || (sys.danger > 0.3 && sys.tech >= 3 && r.chance(0.6))) stationAt(anyPlanet(), 'military');
    if (sys.tech >= 3 && r.chance(0.5)) stationAt(main, 'habitat');
    if (giants.length && r.chance(0.75)) stationAt(r.pick(giants), r.chance(0.6) ? 'fueldepot' : 'refinery');
    if (fields.length && r.chance(0.7)) stationAt(anyPlanet(), 'miningstation');
    if (sys.faction === 'drift') stationAt(star, 'miningstation');
    if (sys.tech <= 1 && !bodies.some(b => b.kind === 'station')) stationAt(main, 'fueldepot');
    if (r.chance(sys.danger * 0.25)) stationAt(outer, 'pirate', 'redwake');
  } else if (r.chance(0.18)) {
    stationAt(outer, 'pirate', 'redwake');
  }

  // ---- derelicts: at a planet's L4 / L5 point, or on a free circular orbit inside the planetary zone (in a free slot)
  const nDer = r.chance(sys.danger * 0.7) ? r.int(1, 2) : 0;
  const innerAU = planets.length ? Math.min(...planets.map(aOf)) : hz[0];
  for (let i = 0; i < nDer; i++) {
    const id = `${sys.id}:w${i}`, sizeKm = between(sr, ASTRO.derelictSizeKm) / 2;
    const at = planets.length && r.chance(ASTRO.derelictLagrangeShare) ? r.pick(planets) : null;
    const lead = at?.orbit ? lagrangeSlot(at, r.chance(0.5) ? 1 : -1) : null;
    let orbit: Orbit, layer = 0;
    if (at?.orbit && lead !== null) orbit = { ...at.orbit, M0: at.orbit.M0 + lead * Math.PI / 3 };
    else {
      const aAU = Math.exp(r.range(Math.log(innerAU), Math.log(Math.max(innerAU * 1.01, det.real.bounds.planetaryAU)))), M0 = r.range(0, TAU);
      const free = starSlot(aAU, sizeKm);
      orbit = free ? { ...free.orbit, M0 } : { aAU, e: 0, inclDeg: 0, w: 0, M0, periodS: periodS(aAU, hostMass) };
      if (free) { layer = free.slot.layer; takeSlot(frameOf(0), id, free.slot, sizeKm); }
    }
    addBody({ id, kind: 'derelict', sub: r.pick(['freighter', 'warship', 'probe', 'liner']), name: 'Derelict ' + makeName(r), realKind: 'derelict',
      parent: 0, orbitR: 0, a0: 0, w: TAU / orbit.periodS, orbit, radius: kmToGu(sizeKm), radiusKm: sizeKm, massE: 0, color: DERELICT_COLOR, faction: 'none',
      res: {}, grav: 0, hot: false, ring: false, desc: 'A dead hull, tumbling slowly. No transponder.', layer });
  }

  // Wild ground on sub-moons (ISL-147): one site each, from its own stream.
  const subR = new RNG(hashStr(`isl147-subsites:${sys.seed}`));
  for (const b of bodies) if (b.subMoon) site(b, 'wild', subR.pick(['Northern', 'Equatorial', 'Southern', 'Polar']) + ' ' + subR.pick(['Flats', 'Basin', 'Ridge', 'Scarp']),
    'mining', SITE_SERVICES.wild, 'Unclaimed ground on a moon of a moon. Nobody will stop you digging.', 'none');

  // Minor groups hold some of the small settlements (hash of the site id, as on the legacy layout).
  const holders = sys.minors.filter(m => !FACTION[m].pirate);
  if (holders.length) for (const b of bodies) for (const s of b.sites) {
    if (s.kind !== 'colony' && s.kind !== 'outpost' && s.kind !== 'dig') continue;
    const h = hashStr(s.id + 'minor');
    if (h % 100 < 45) s.faction = holders[(h >>> 8) % holders.length];
  }
  for (const b of bodies) for (const s of b.sites) s.fee = s.kind === 'city' ? 120 : s.kind === 'station' ? 80 : s.services.includes('market') ? 40 : 0;
  updateRealOrbits(det, 0);
  return det;
}
