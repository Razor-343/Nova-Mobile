// ISL-120: orbit holdings are station bodies in space. Derived from P.bases at runtime (no saved state), docked at like any
// station, with the holding's site on the station instead of in the claimed body's landing list. Ground claims are unchanged.
import { describe, it, expect, afterEach } from 'vitest';
import { advance, buildNow, claimGround, claimOrbit, newGame } from './helpers';
import { P, setPlayer } from '../../src/sim/game/state';
import { findSite, systemDetail, updateOrbits, type Body } from '../../src/sim/game/galaxy';
import { holdingSiteId, orderModule, touchBases } from '../../src/sim/game/bases';
import { PLAYER_STATION_RADIUS, stationBodyId } from '../../src/sim/game/playerStations';
import { migrateSave } from '../../src/save/migrate';
import { Arena, DEFAULT_BUDGETS } from '../../src/sim/game/arena';
import { setLayout } from '../../src/sim/game/layout';
import { SIM_DT } from '../../src/sim/units';
import { gatherObjects } from '../../src/sim/game/sensorObjects';

const stationOf = (sys: number, holding: string): Body | undefined => systemDetail(sys).bodies.find(b => b.holding === holding);

describe('orbit holding -> station body', () => {
  afterEach(() => setLayout('legacy'));

  it('an orbit claim is a station body orbiting the claimed body, carrying the holding site; the host has no landing site for it', () => {
    const c = newGame(); const h = claimOrbit(c.orbit);
    const det = systemDetail(c.sys), st = stationOf(c.sys, h.id)!;
    expect(st).toBeTruthy();
    expect(st).toMatchObject({ id: stationBodyId(h), kind: 'station', name: h.name, parent: c.orbit.idx, holding: h.id, radius: PLAYER_STATION_RADIUS, sysId: c.sys });
    expect(det.bodies[st.idx]).toBe(st);
    expect(st.sites).toHaveLength(1); expect(st.sites[0]).toMatchObject({ id: holdingSiteId(h), holding: h.id, kind: 'station', bodyIdx: st.idx });
    expect(c.orbit.sites.some(s => s.holding)).toBe(false);
    // existing code that looks the site up still finds it, now on the station
    expect(findSite(holdingSiteId(h))!.body).toBe(st);
    // it orbits: the legacy orbit update moves it round its host at its orbit radius
    updateOrbits(det, 1234);
    expect(Math.hypot(st.x - c.orbit.x, st.z - c.orbit.z)).toBeCloseTo(st.orbitR, 3);
    expect(st.orbitR).toBeGreaterThan(c.orbit.radius);
  });

  it('a ground claim stays a landing site on its body, with no station body', () => {
    const c = newGame(); const h = claimGround(c); systemDetail(c.sys);
    expect(c.ground.sites.filter(s => s.holding === h.id)).toHaveLength(1);
    expect(systemDetail(c.sys).bodies.some(b => b.holding !== undefined)).toBe(false);
  });

  it('an asteroid-cluster orbit claim gets a station too', () => {
    const c = newGame(); if (!c.field) return;
    const h = claimOrbit(c.field); const st = stationOf(c.sys, h.id)!;
    expect(st.parent).toBe(c.field.idx); expect(c.field.sites.some(s => s.holding)).toBe(false);
  });

  it('stations sit after the seeded bodies, and keep their body object and index through days, orders and further claims', () => {
    const c = newGame(); const seeded = systemDetail(c.sys).bodies.length;
    const h = claimOrbit(c.orbit); const st = stationOf(c.sys, h.id)!;
    expect(st.idx).toBe(seeded);
    advance(3); orderModule(h, 'core'); touchBases();
    expect(stationOf(c.sys, h.id)).toBe(st); expect(st.idx).toBe(seeded);
    expect(systemDetail(c.sys).bodies.filter(b => b.holding !== undefined)).toHaveLength(1);
    // the seeded bodies are untouched
    expect(systemDetail(c.sys).bodies.slice(0, seeded).every(b => b.holding === undefined)).toBe(true);
  });

  it('is deterministic: the same holding on the same body gives the same orbit', () => {
    const a = newGame(); const ha = claimOrbit(a.orbit); const sa = { ...stationOf(a.sys, ha.id)!, sites: [] };
    const b = newGame(); const hb = claimOrbit(b.orbit); const sb = { ...stationOf(b.sys, hb.id)!, sites: [] };
    expect(hb.id).toBe(ha.id);
    expect([sb.orbitR, sb.a0, sb.w, sb.seed]).toEqual([sa.orbitR, sa.a0, sa.w, sa.seed]);
  });

  it('another player (new game) never sees the last one\'s station', () => {
    const c = newGame(); const h = claimOrbit(c.orbit); expect(stationOf(c.sys, h.id)).toBeTruthy();
    newGame();
    expect(systemDetail(c.sys).bodies.some(b => b.holding !== undefined)).toBe(false);
  });

  it('an existing save with an orbit claim shows its station on load, with no change to the saved data', () => {
    const c = newGame(); const h = claimOrbit(c.orbit); buildNow(h, 'core');
    const raw = JSON.parse(JSON.stringify(P)); const bases = JSON.stringify(raw.bases);
    newGame(); expect(systemDetail(c.sys).bodies.some(b => b.holding !== undefined)).toBe(false);
    const loaded = migrateSave(raw)!; setPlayer(loaded);
    expect(JSON.stringify(loaded.bases)).toBe(bases); // nothing new in the save section
    const st = stationOf(c.sys, h.id)!; expect(st).toBeTruthy(); expect(st.sites[0].holding).toBe(h.id);
    expect(JSON.stringify(P)).not.toMatch(/"holding":/); // the derived body is never written into the player
  });

  it('the arena offers DOCK at the station, its scan contact is labelled yours, and a claim made in the system shows up live', () => {
    const c = newGame(); P.pos = null;
    const a = new Arena(DEFAULT_BUDGETS); a.load(c.sys, -1);
    const n = a.det.bodies.length;
    const h = claimOrbit(c.orbit); a.step(SIM_DT); // no systemDetail() call: the arena's own step picks the claim up
    expect(a.det.bodies).toHaveLength(n + 1);
    const st = a.det.bodies[n]; expect(st.holding).toBe(h.id);
    for (const s of a.ships) if (!s.isPlayer) s.dead = true;
    const p = a.player; p.x = st.x + st.radius + 60; p.z = st.z; p.vx = p.vz = 0;
    for (let i = 0; i < 3; i++) { p.x = st.x + st.radius + 60; p.z = st.z; p.vx = p.vz = 0; a.step(SIM_DT); }
    expect(a.context.label).toBe('DOCK'); expect(a.context.body).toBe(st);
    const obj = gatherObjects(a).find(o => o.id === `b:${st.id}`)!;
    expect(obj.kind).toBe('station'); expect(obj.name).toBe(`${h.name} (yours)`);
  });

  it('real layout: the station orbits its world on a circular orbit and the arena carries it', () => {
    const c = newGame(); setLayout('real'); P.layout = 'real';
    const det = systemDetail(c.sys);
    const host = det.bodies.find(b => b.kind === 'planet' && b.sub !== 'gas' && b.sub !== 'icegiant');
    expect(host, 'a rocky planet in the real system').toBeTruthy();
    const h = claimOrbit(host!); const st = stationOf(c.sys, h.id)! as Body & { realKind: string; radiusKm: number };
    expect(st.realKind).toBe('station'); expect(st.parent).toBe(host.idx); expect(st.w).not.toBe(0);
    P.pos = null; const a = new Arena(DEFAULT_BUDGETS); a.load(c.sys, -1);
    for (let i = 0; i < 5; i++) a.step(SIM_DT);
    const live = a.det.bodies[st.idx], hb = a.det.bodies[host.idx];
    expect(Number.isFinite(live.x) && Number.isFinite(live.z)).toBe(true);
    expect(Math.hypot(live.x - hb.x, live.z - hb.z)).toBeCloseTo(live.orbitR, 0);
  });
});
