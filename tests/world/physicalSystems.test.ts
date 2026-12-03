// ISL-147 (Addendum E3): physical star systems. Hierarchical orbits on rails (binaries round their barycentre, sub-moons), real
// sizes, the flight plane and its layers (ships pass over or under; only layer-0 structures are solid), belt entry points and
// coordinates on rails for the 3D map, player stations placed at any free coordinate outside NPC exclusion zones, two stations
// and two outposts per body, and save v16 (placed orbits; older claims stay exactly where they were). AC4's 10,000-system slot
// check is in orbitSlots.test.ts.
import { describe, it, expect, afterEach } from 'vitest';
import { ASTRO, PHYS } from '../../src/content/data/astro';
import { BASE_LIMITS } from '../../src/content/data/bases';
import { periodS } from '../../src/sim/game/astro';
import { newPlayer, P } from '../../src/sim/game/state';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { setLayout } from '../../src/sim/game/layout';
import { realSystemDetail } from '../../src/sim/game/realSites';
import { RealDetail, RealGameBody, updateRealOrbits } from '../../src/sim/game/realDetail';
import { KM_PER_GU, guToKm, kmToGu } from '../../src/sim/game/scale';
import { hillRadius } from '../../src/sim/game/astro';
import { LAYER_GU, collideStructures, placeHeights } from '../../src/sim/game/layers';
import { beltAtPoint, beltEntries, navPointGu, pointAt } from '../../src/sim/game/navPoints';
import { PLAYER_STATION_KM, checkPlacement, dominantBody, orbitPointGu } from '../../src/sim/game/placement';
import { claim, claimBlock, holdingsAtBody, overlayHoldings, placeBlock, touchBases } from '../../src/sim/game/bases';
import { seededOrbit, stationBodyId } from '../../src/sim/game/playerStations';
import { siteCheck } from '../../src/sim/game/gateSite';
import { GATE } from '../../src/content/data/gateways';
import { migrateSave } from '../../src/save/migrate';
import { SAVE_VERSION } from '../../src/sim/game/state';
import { MAP, project, squash, unprojectPlane, unsquash } from '../../src/ui/systemMapModel';
import { sampleSys } from './sampleSys';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => setLayout('legacy'));

const dets = Array.from({ length: 1500 }, (_, i) => realSystemDetail(sampleSys(i)));
const near = (a: number, b: number, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));

describe('hierarchical orbits on rails (AC1)', () => {
  it('binary stars circle their barycentre: m1 r1 + m2 r2 = 0 at any time', () => {
    let n = 0;
    for (const d of dets) {
      if (!d.real.binary) continue; n++;
      const comp = d.bodies.find(b => b.realKind === 'companion')!, [m1, m2] = [d.real.stars[0].mass, d.real.stars[1].mass];
      for (const t of [0, 1e5, 3.3e7, 9e9]) {
        updateRealOrbits(d, t);
        const p = d.bodies[0];
        expect(Math.abs(m1 * p.x + m2 * comp.x)).toBeLessThan(1e-6 * (m1 + m2) * Math.max(1, Math.abs(comp.x - p.x)));
        expect(Math.abs(m1 * p.z + m2 * comp.z)).toBeLessThan(1e-6 * (m1 + m2) * Math.max(1, Math.abs(comp.z - p.z)));
      }
    }
    expect(n).toBeGreaterThan(100);
  });
  it('planets orbit the primary (S-type) or the barycentre (P-type) at their Kepler distance', () => {
    let pType = 0;
    for (const d of dets) {
      updateRealOrbits(d, 4.2e7);
      const host = d.real.binary?.type === 'P' ? { x: 0, z: 0, h: 0 } : d.bodies[0];
      if (d.real.binary?.type === 'P') pType++;
      for (const b of d.bodies) {
        if (b.kind !== 'planet' || !b.orbit || b.parent !== 0) continue;
        const r = guToKm(Math.hypot(b.x - host.x, b.z - host.z, (b.h ?? 0) - (host.h ?? 0))) / PHYS.AU_KM, o = b.orbit;
        expect(r).toBeGreaterThanOrEqual(o.aAU * (1 - o.e) * (1 - 1e-6)); expect(r).toBeLessThanOrEqual(o.aAU * (1 + o.e) * (1 + 1e-6));
      }
    }
    expect(pType).toBeGreaterThan(0);
  });
  it('orbits are tilted: planets and moons have true heights, at most a sin(i) share of their distance', () => {
    let tilted = 0;
    for (const d of dets.slice(0, 300)) {
      updateRealOrbits(d, 7.7e6);
      for (const b of d.bodies) {
        if (!b.orbit || (b.kind !== 'planet' && b.kind !== 'moon')) continue;
        const p = b.parent === 0 ? (d.real.binary?.type === 'P' ? { x: 0, z: 0, h: 0 } : d.bodies[0]) : d.bodies[b.parent];
        const dh = Math.abs((b.h ?? 0) - (p.h ?? 0)), dr = Math.hypot(b.x - p.x, b.z - p.z, (b.h ?? 0) - (p.h ?? 0));
        expect(dh).toBeLessThanOrEqual(dr * Math.sin(b.orbit.inclDeg * Math.PI / 180) * (1 + 1e-9) + 1e-6);
        if (dh > 0) tilted++;
      }
    }
    expect(tilted).toBeGreaterThan(500);
  });
  it('large moons far from their planet can keep a sub-moon, inside the stable half of their own Hill sphere', () => {
    let subs = 0;
    for (const d of dets) for (const s of d.bodies) {
      if (!s.subMoon) continue; subs++;
      const m = d.bodies[s.parent], p = d.bodies[m.parent];
      expect(m.kind).toBe('moon'); expect(s.id).toBe(`${m.id}s0`);
      expect(m.radiusKm).toBeGreaterThanOrEqual(ASTRO.subMoonMinRadiusKm);
      const hill = hillRadius(m.orbit!.aAU * PHYS.AU_KM, m.orbit!.e, m.massE * PHYS.EARTH_MASS_SUN, p.massE * PHYS.EARTH_MASS_SUN) * ASTRO.hillStableFrac;
      expect(s.orbit!.aAU * PHYS.AU_KM).toBeLessThan(hill);
      expect(s.orbit!.periodS).toBeCloseTo(periodS(s.orbit!.aAU, m.massE * PHYS.EARTH_MASS_SUN), 3);
      expect(s.sites.some(x => x.kind === 'wild')).toBe(true);
      // Sub-moons come after every body that existed before them, so no older index moved.
      expect(s.idx).toBeGreaterThan(Math.max(...d.bodies.filter(b => b.realKind === 'patch').map(b => b.idx), 0));
    }
    expect(subs).toBeGreaterThan(5);
  });
  it('stations orbit on rails at their real Kepler rate around their planet', () => {
    for (const d of dets.slice(0, 300)) for (const s of d.bodies) {
      if (s.kind !== 'station' || s.parent === 0) continue;
      const p = d.bodies[s.parent], T = periodS(guToKm(s.orbitR) / PHYS.AU_KM, p.massE * PHYS.EARTH_MASS_SUN);
      expect(near(s.w, 2 * Math.PI / T, 1e-6)).toBe(true);
    }
  });
});

describe('real sizes (AC2)', () => {
  it('stars, planets and moons are drawn at their real radii; stations and wrecks at their class sizes', () => {
    const cls = (sub: string) => ASTRO.stationSizeKm[ASTRO.stationClass[sub] ?? 'standard'];
    let st = 0;
    for (const d of dets.slice(0, 500)) for (const b of d.bodies) {
      if (b.realKind === 'patch') continue;
      expect(near(b.radius, kmToGu(b.radiusKm), 1e-9)).toBe(true);
      if (b.kind === 'station') {
        st++; const [lo, hi] = cls(b.sub);
        expect(b.radiusKm * 2).toBeGreaterThanOrEqual(lo); expect(b.radiusKm * 2).toBeLessThanOrEqual(hi);
      }
      if (b.kind === 'derelict') { expect(b.radiusKm * 2).toBeGreaterThanOrEqual(ASTRO.derelictSizeKm[0]); expect(b.radiusKm * 2).toBeLessThanOrEqual(ASTRO.derelictSizeKm[1]); }
    }
    expect(st).toBeGreaterThan(300);
    expect(ASTRO.stationClass.shipyard).toBe('large'); expect(ASTRO.stationClass.tradehub).toBe('standard'); expect(ASTRO.stationClass.fueldepot).toBe('outpost');
    expect(ASTRO.stationSizeKm.outpost).toEqual([0.05, 0.2]); expect(ASTRO.stationSizeKm.standard).toEqual([1, 2]); expect(ASTRO.stationSizeKm.large).toEqual([5, 10]);
  });
});

describe('the flight plane and its layers (AC3)', () => {
  it('natural bodies never sit in the flight plane: they are fully above or below it; the frame body is below', () => {
    for (const d of dets.slice(0, 200)) {
      updateRealOrbits(d, 1.23e6);
      const frame = d.bodies.find(b => b.kind === 'planet') ?? d.bodies[0];
      placeHeights(d.bodies, frame.h ?? 0);
      for (const b of d.bodies) {
        if (b.kind === 'station' || b.kind === 'derelict') { expect(b.y).toBe((b.layer ?? 0) * LAYER_GU); continue; }
        if (b.realKind === 'patch') continue;
        expect(b.layer === 1 || b.layer === -1).toBe(true);
        expect(Math.abs(b.y!)).toBeGreaterThanOrEqual(b.radius * ASTRO.bodyClearRadii);
        expect(Math.sign(b.y!)).toBe(b.layer);
      }
      expect(frame.layer).toBe(-1);
    }
  });
  it('a hull inside a layer-0 station is pushed to its surface and loses its speed into it; other layers and natural bodies are passed', () => {
    const st = { kind: 'station', layer: 0, x: 0, z: 0, radius: 50 }, up = { kind: 'station', layer: 1, x: 1000, z: 0, radius: 50 }, planet = { kind: 'planet', layer: -1, x: 2000, z: 0, radius: 500 };
    const hull = (x: number, vx: number) => ({ body: { x, y: 0, px: x, py: 0, vx, vy: 0 }, radius: 8, dead: false });
    const a = hull(20, -30), b = hull(1010, -30), c = hull(2100, -30);
    expect(collideStructures([st, up, planet], [a, b, c])).toBe(1);
    expect(a.body.x).toBeCloseTo(58, 9); expect(a.body.vx).toBe(0);
    expect(b.body.x).toBe(1010); expect(b.body.vx).toBe(-30);
    expect(c.body.x).toBe(2100);
  });
});

describe('coordinates and belt entries on rails (AC5)', () => {
  it('every belt and ring has a named entry point that lies in the belt and stays in it as time passes', () => {
    let n = 0;
    for (const d of dets.slice(0, 400)) for (const e of beltEntries(d)) {
      n++; expect(e.name).toMatch(/ entry$/);
      for (const t of [0, 3.1e6, 2.2e8]) {
        updateRealOrbits(d, t);
        const [x, z] = navPointGu(d, e, t), at = beltAtPoint(d, x, z, t);
        expect(at?.gb.belt.id, `${e.id} at t=${t}`).toBe(e.belt);
      }
    }
    expect(n).toBeGreaterThan(400);
  });
  it('a tapped point in a belt rides the belt; elsewhere it keeps its distance from the body whose zone holds it', () => {
    let inBelt = 0, nearBody = 0;
    for (const d of dets.slice(0, 200)) {
      updateRealOrbits(d, 5e6);
      const e = beltEntries(d)[0];
      if (e) {
        const [x, z] = navPointGu(d, e, 5e6), p = pointAt(d, x, z, 5e6); inBelt++;
        expect(p.belt).toBe(e.belt);
        updateRealOrbits(d, 9e6); const [x2, z2] = navPointGu(d, p, 9e6); expect(beltAtPoint(d, x2, z2, 9e6)?.gb.belt.id).toBe(e.belt);
      }
      const pl = d.bodies.find(b => b.kind === 'planet' && b.orbit);
      if (pl) {
        updateRealOrbits(d, 5e6);
        const p = pointAt(d, pl.x + kmToGu(pl.radiusKm * 3), pl.z, 5e6);
        if (p.belt) continue;
        nearBody++; expect(d.bodies[p.host]).toBe(dominantBody(d, pl.x + kmToGu(pl.radiusKm * 3), pl.z));
        const host = d.bodies[p.host];
        updateRealOrbits(d, 6e6); const [x, z] = navPointGu(d, p, 6e6);
        if (host.idx !== 0) expect(near(guToKm(Math.hypot(x - host.x, z - host.z)), p.rKm, 1e-6)).toBe(true);
      }
    }
    expect(inBelt).toBeGreaterThan(50); expect(nearBody).toBeGreaterThan(50);
  });
});

describe('the 3D map projection (AC5)', () => {
  it('squash maps the focus to the centre and the span to the edge, and unsquash inverts it', () => {
    for (const span of [50, 1e5, 1e9]) {
      expect(squash(0, span)).toBe(0); expect(squash(span, span)).toBeCloseTo(1, 12);
      for (const d of [1, span / 1000, span / 3, span]) expect(unsquash(squash(d, span), span)).toBeCloseTo(d, 6 - Math.log10(Math.max(1, d)));
    }
  });
  it('a tap on a drawn flight-plane point gives that point back, at any yaw, pitch and zoom', () => {
    const f = { cx: 200, cy: 160, R: 150 };
    for (const view of [{ yaw: 0, pitch: Math.PI / 2, spanKm: 1e6 }, { yaw: 1.1, pitch: 0.6, spanKm: 4e8 }, { yaw: -2.5, pitch: MAP.pitchMin, spanKm: 30 }]) {
      for (const v of [[1000, -2000, 0], [-3e5, 1e5, 0], [5, 7, 0]] as [number, number, number][]) {
        const [sx, sy] = project(v, view, f), [x, z] = unprojectPlane(sx, sy, view, f);
        expect(x / v[0]).toBeCloseTo(1, 6); expect(z / v[1]).toBeCloseTo(1, 6);
      }
    }
  });
  it('a height above the plane draws above it (up the screen) unless the view looks straight down', () => {
    const f = { cx: 0, cy: 0, R: 100 }, view = { yaw: 0, pitch: 0.8, spanKm: 1e4 };
    expect(project([0, 0, 500], view, f)[1]).toBeLessThan(project([0, 0, 0], view, f)[1]);
  });
});

/** A real-layout game in a sampled system with money to spend: the system detail, positions read at galaxy time t. */
function game(sysId: number, t: number): RealDetail {
  newPlayer('Placer', sysId, 'real'); P.credits = 1e9;
  const d = systemDetail(sysId) as RealDetail; updateRealOrbits(d, t); return d;
}

describe('player stations at any free coordinate (AC6) and two per body (AC7)', () => {
  it('a free point becomes an orbit on rails that passes through the point now, clear of every slot and NPC exclusion zone', () => {
    let placed = 0, refused = 0;
    for (const sys of galaxy().slice(0, 40)) {
      const t = 2.5e7, d = game(sys.id, t);
      for (const b of d.bodies.filter(x => (x.kind === 'planet' || x.kind === 'moon') && x.orbit).slice(0, 4)) for (const k of [1.3, 2, 4, 9, 30]) {
        const x = b.x + kmToGu(b.radiusKm * k), z = b.z;
        const c = checkPlacement(d, x, z, t, [], PLAYER_STATION_KM);
        if (!c.ok) { refused++; expect(c.why).not.toBe(''); continue; }
        placed++;
        const [px, pz] = orbitPointGu(d, c.host, c.at, t);
        expect(Math.hypot(px - x, pz - z)).toBeLessThan(1e-3 * Math.max(1, Math.hypot(x - c.host.x, z - c.host.z)));
        // Out of every NPC station's exclusion zone, around the whole orbit.
        for (const s of d.bodies) if (s.kind === 'station' && s.parent === c.host.idx && s.holding === undefined && !s.orbit)
          expect(Math.abs(guToKm(s.orbitR) - c.at.rKm)).toBeGreaterThanOrEqual(ASTRO.npcExclusionKm + s.radiusKm + PLAYER_STATION_KM - 1e-6);
      }
    }
    expect(placed).toBeGreaterThan(20); expect(refused).toBeGreaterThan(20);
  });
  it('refuses points inside a body, too close to the star and inside an NPC station\'s exclusion zone', () => {
    const t = 1e7;
    for (const sys of galaxy().slice(0, 30)) {
      const d = game(sys.id, t), star = d.bodies[0];
      expect(checkPlacement(d, star.x + kmToGu(star.radiusKm * 2), star.z, t).ok).toBe(false);
      const pl = d.bodies.find(b => b.kind === 'planet' && b.orbit);
      if (pl) { const c = checkPlacement(d, pl.x + kmToGu(pl.radiusKm * 0.5), pl.z, t); expect(c.ok).toBe(false); expect(c.why).toMatch(/Inside|Too low/); }
      const st = d.bodies.find(b => b.kind === 'station' && b.parent > 0 && !b.holding);
      if (st) { const c = checkPlacement(d, st.x + kmToGu(st.radiusKm + 10), st.z, t); expect(c.ok).toBe(false); }
    }
  });
  it('a placed claim puts the station at the point; two stations per body, then the cap; the orbit is saved', () => {
    setLayout('real');
    let checked = 0;
    for (const sys of galaxy().slice(0, 60)) {
      const t = 3.7e7, d = game(sys.id, t);
      const hosts = d.bodies.filter(b => (b.kind === 'planet' || b.kind === 'moon') && b.orbit);
      for (const host of hosts) {
        const pts: [number, number][] = [];
        for (const k of [3, 5, 8, 13, 21, 34, 55, 89]) pts.push([host.x + kmToGu(host.radiusKm * k), host.z]);
        const ok = pts.map(([x, z]) => ({ x, z, r: placeBlock(d, x, z, t, []) })).filter(p => !p.r.why && p.r.check.ok && p.r.check.host === host);
        if (ok.length < 3) continue;
        for (const p of ok.slice(0, 2)) {
          const c = placeBlock(d, p.x, p.z, t, []);
          if (c.why || !c.check.ok) continue;   // the first claim may close the second point
          expect(claim(c.check.host, 'orbit', undefined, c.check.at).ok).toBe(true);
          touchBases(); overlayHoldings(d); updateRealOrbits(d, t);
          const h = P.bases.list[P.bases.list.length - 1], body = d.bodies.find(b => b.id === stationBodyId(h))!;
          expect(h.at).toEqual(c.check.at);
          expect(Math.hypot(body.x - p.x, body.z - p.z)).toBeLessThan(1e-3 * Math.hypot(p.x - host.x, p.z - host.z));
        }
        if (holdingsAtBody(host.id).length < BASE_LIMITS.stationsPerBody) continue;
        expect(claimBlock(host, 'orbit', true)).toMatch(new RegExp(`${BASE_LIMITS.stationsPerBody} stations around`));
        const back = migrateSave(JSON.parse(JSON.stringify(P)))!;
        expect(back.bases.list.filter(h => h.body === host.id).map(h => h.at)).toEqual(P.bases.list.filter(h => h.body === host.id).map(h => h.at));
        checked++; break;
      }
    }
    expect(checked).toBeGreaterThan(5);
  });
  it('a ground claim allows two outposts per body', () => {
    setLayout('real');
    for (const sys of galaxy().slice(0, 80)) {
      newPlayer('Lander', sys.id, 'real'); P.credits = 1e9;
      const d = systemDetail(sys.id), b = d.bodies.find(x => x.sites.filter(s => s.kind === 'wild').length >= 3);
      if (!b) continue;
      for (let i = 0; i < BASE_LIMITS.outpostsPerBody; i++) expect(claim(b, 'ground').ok).toBe(true);
      expect(claimBlock(b, 'ground')).toMatch(new RegExp(`${BASE_LIMITS.outpostsPerBody} outposts on`));
      return;
    }
    throw new Error('no body with three wild sites');
  });
  it('a station placed in open space past the planetary zone can host a gate; one inside it cannot', () => {
    setLayout('real');
    const sys = galaxy()[0], d = game(sys.id, 0), au = d.real.bounds.planetaryAU;
    const mk = (rAU: number) => ({ id: 'hx', name: 'X', sys: sys.id, body: d.bodies[0].id, mode: 'orbit' as const, kind: 'station' as const, since: 1, modules: [], sell: true, besiegedUntil: 0, raidsHeld: 0, raidsLost: 0, last: '', at: { rKm: rAU * PHYS.AU_KM, phase: 0, layer: 0 } });
    const minAU = GATE.minAuPerMass * d.real.totalMass;
    expect(siteCheck(mk(Math.max(au, minAU) * 1.5)).ok).toBe(true);
    const inside = siteCheck(mk(au * 0.9)); expect(inside.ok).toBe(false); expect(inside.why).not.toBe('');
  });
});

describe('save v16 (ISL-147)', () => {
  it('a v15 orbit claim loads unchanged and keeps exactly the orbit its seed gave it (migrated in place)', () => {
    setLayout('real');
    const sys = galaxy().find(s => systemDetail(s.id).bodies.some(b => b.kind === 'planet' && (b as RealGameBody).massE > 0))!;
    newPlayer('Old', sys.id, 'real'); P.credits = 1e9;
    const det = systemDetail(sys.id) as RealDetail, host = det.bodies.find(b => b.kind === 'planet' && b.massE > 0)!;
    expect(claim(host, 'orbit').ok).toBe(true);
    const raw = JSON.parse(JSON.stringify(P)); raw.v = 15; delete raw.bases.list[0].at;
    expect(SAVE_VERSION).toBe(16);
    const back = migrateSave(raw)!;
    expect(back.v).toBe(16); expect(back.bases.list[0].at).toBeUndefined(); expect(back.bases.list[0].body).toBe(host.id);
    // The seeded orbit is the pre-ISL-147 formula: radius from the host's surface between low orbit and geostationary altitude.
    const o = seededOrbit(back.bases.list[0], host);
    expect(o.rKm - host.radiusKm).toBeGreaterThanOrEqual(ASTRO.stationAltKm[0]); expect(o.rKm - host.radiusKm).toBeLessThanOrEqual(ASTRO.stationAltKm[1]);
    touchBases(); overlayHoldings(det);
    const body = det.bodies.find(b => b.id === stationBodyId(back.bases.list[0]))!;
    expect(near(body.orbitR, kmToGu(o.rKm), 1e-12)).toBe(true); expect(body.a0).toBe(o.phase);
  });
  it('a placed orbit round-trips; an unreadable one is dropped; more than two stations on a body keeps the oldest two', () => {
    setLayout('real');
    newPlayer('New', 0, 'real');
    const base = (id: string, at?: unknown) => ({ id, name: id, sys: 0, body: '0:p1', mode: 'orbit', kind: 'station', since: 1, modules: [], sell: true, besiegedUntil: 0, raidsHeld: 0, raidsLost: 0, last: '', ...(at ? { at } : {}) });
    const raw = JSON.parse(JSON.stringify(P));
    raw.bases.list = [base('h1', { rKm: 12345.5, phase: 7, layer: -1 }), base('h2', { rKm: 'far', phase: 0, layer: 0 }), base('h3', { rKm: 9000, phase: 1, layer: 0 })];
    const back = migrateSave(raw)!;
    expect(back.bases.list.map(h => h.id)).toEqual(['h1', 'h2']);
    expect(back.bases.list[0].at).toEqual({ rKm: 12345.5, phase: 7 - 2 * Math.PI, layer: -1 });
    expect(back.bases.list[1].at).toBeUndefined();
    expect(BASE_LIMITS.stationsPerBody).toBe(2); expect(BASE_LIMITS.outpostsPerBody).toBe(2);
    expect(BASE_LIMITS.stations).toBe(8); expect(BASE_LIMITS.outposts).toBe(16);
  });
});

describe('floating origin and precision (AC8)', () => {
  it('a station 400 km above a world 40 AU out is placed to the metre: positions are doubles relative to the frame', () => {
    const d = dets.find(x => x.bodies.some(b => b.kind === 'station' && b.parent > 0 && (d0 => (d0.orbit?.aAU ?? 0) > 1)(x.bodies[b.parent])))!;
    const s = d.bodies.find(b => b.kind === 'station' && b.parent > 0 && (d.bodies[b.parent].orbit?.aAU ?? 0) > 1)!, p = d.bodies[s.parent];
    for (const t of [0, 1e8, 3e9]) {
      updateRealOrbits(d, t);
      expect(Math.abs(Math.hypot(s.x - p.x, s.z - p.z) - s.orbitR)).toBeLessThan(kmToGu(0.001));
    }
    expect(KM_PER_GU).toBeGreaterThan(0);
  });
});
