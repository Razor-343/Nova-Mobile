// ISL-145 (Addendum E2) AC3: the interstellar drive is flown, not a menu. It engages only past the habitable zone's outer edge and
// outside every world's mass lock (with a clear reason when refused), spools with the nose on the target and heats the ship, runs
// the transit in a flyable bubble on the galaxy clock, meets sensor contacts it may drop out to, can be forced out by space weather
// or an interdiction near a dangerous system, and arrives at the destination's edge past its habitable zone.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import '../world/helpers';
import { angDiff } from '../../src/core/util';
import { newPlayer, P, stats } from '../../src/sim/game/state';
import { setWallClock } from '../../src/sim/clock';
import { galaxy } from '../../src/sim/game/galaxy';
import { LEGACY_SIZE, setGalaxySize } from '../../src/sim/game/galaxyScale';
import { setLayout } from '../../src/sim/game/layout';
import { Arena, DEFAULT_BUDGETS } from '../../src/sim/game/arena';
import { SIM_DT } from '../../src/sim/units';
import { SUPERCRUISE } from '../../src/content/data/interstellar';
import { driveBlock, gateRadius, hzOuterGu, lockRadius } from '../../src/sim/game/jumpGates';
import { DriveBubble } from '../../src/sim/game/arenaDrive';
import { depart, dropOut, legMinutes, passing, quote, settleTrip, tripEnd, type PlaceRef } from '../../src/sim/game/interstellar';
import type { RealDetail } from '../../src/sim/game/realDetail';

const T0 = 1_800_000_000_000;
let t = T0;
beforeEach(() => { t = T0; setWallClock(() => t); setGalaxySize(LEGACY_SIZE); });
afterEach(() => { setWallClock(() => T0); setLayout('legacy'); setGalaxySize(LEGACY_SIZE); });
const DEG = Math.PI / 180, TANKS = ['rmtank3', 'rmtank3'];

/** A pilot in system 0 on the real layout with full tanks, and its arena with the traffic cleared. */
function pilot(): Arena {
  newPlayer('Driver', 0, 'real'); P.mods.push(...TANKS); P.fuel = stats().fuelMax;
  const a = new Arena(DEFAULT_BUDGETS); a.on.loaded = (s, f) => a.load(s, f); a.load(0, -1);
  for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true;
  return a;
}
/** Puts the ship in open space past the habitable zone, on the side of `bearing`, nose on it, at rest. */
function outside(a: Arena, bearing: number): void {
  const st = a.det.bodies[0], r = gateRadius(a.det) * 1.3, p = a.player;
  p.x = st.x + Math.cos(bearing + 0.35) * r; p.z = st.z + Math.sin(bearing + 0.35) * r; p.rot = bearing; p.vx = p.vz = 0;
}
const SYS = (id: number): PlaceRef => ({ k: 'sys', id });

describe('where the drive can engage', () => {
  it('not inside the habitable zone, not inside a world\'s mass lock; past both it can, and the refusal says what to do', () => {
    const a = pilot(), det = a.det as RealDetail, st = det.bodies[0];
    expect(driveBlock(det, det.bodies, st.x + hzOuterGu(det) * 0.5, st.z, st)).toMatch(/habitable zone/i);
    const planet = det.bodies.find(b => b.kind === 'planet' && Math.hypot(b.x - st.x, b.z - st.z) > hzOuterGu(det) * 1.05);
    if (planet) { expect(lockRadius(det, planet)).toBeGreaterThan(planet.radius); expect(driveBlock(det, det.bodies, planet.x + planet.radius * 1.5, planet.z, st)).toMatch(/Mass locked by/); }
    const far = gateRadius(det) * 1.3; let free = '';
    for (let k = 0; k < 16 && free === '' ; k++) { const r = driveBlock(det, det.bodies, st.x + Math.cos(k * 0.4) * far, st.z + Math.sin(k * 0.4) * far, st); if (r === '') free = 'ok'; }
    expect(free).toBe('ok');
  });
  it('the DRIVE button explains a refusal and does not spool', () => {
    const a = pilot(), to = galaxy()[0].links[0]; a.drive.setTarget(SYS(to));
    a.player.x = a.det.bodies[0].x + 10; a.player.z = a.det.bodies[0].z + 10;   // deep inside the habitable zone
    a.step(SIM_DT); expect(a.context.label).toBe('DRIVE'); expect(a.context.kind).toBe(''); expect(a.context.hint).toMatch(/habitable zone/i);
    expect(a.engageDrive()).toMatch(/habitable zone/i); expect(a.drive.spooling).toBe(false);
  });
});

describe('the spool', () => {
  it('charges only with the nose on the target, heats the ship, and departs on the drive when full', () => {
    const a = pilot(), to = galaxy()[0].links[0]; a.drive.setTarget(SYS(to)); const br = a.drive.bearing()!;
    outside(a, br); a.player.rot = br + Math.PI;   // facing away
    expect(a.engageDrive()).toMatch(/Spooling/); expect(a.drive.spooling).toBe(true);
    const heat0 = a.player.combat.thermal.heat;
    for (let i = 0; i < 60; i++) { a.player.rot = br + Math.PI; a.step(SIM_DT); }
    expect(a.drive.charge).toBe(0);   // off the bearing it does not charge
    expect(a.player.combat.thermal.heat).toBeGreaterThan(heat0);   // but the spool still heats the ship
    let steps = 0; while (!P.trip && steps < SUPERCRUISE.spoolS / SIM_DT * 2) { a.input.jmag = 0; a.player.rot = br; a.player.vx = a.player.vz = 0; a.step(SIM_DT); steps++; }
    expect(P.trip?.mode).toBe('supercruise'); expect(P.trip!.to).toEqual(SYS(to));
    expect(steps * SIM_DT).toBeGreaterThan(SUPERCRUISE.spoolS * 0.9);   // it took the charge time
    expect(a.inTransit()).toBe(true);
  });
  it('a hot ship cannot spool, and overheating aborts a spool', () => {
    const a = pilot(), to = galaxy()[0].links[0]; a.drive.setTarget(SYS(to)); outside(a, a.drive.bearing()!);
    const th = a.player.combat.thermal; th.heat = th.spec.sinkCapacity * SUPERCRUISE.abortLoad;
    expect(a.engageDrive()).toMatch(/Heat sinks/); expect(a.drive.spooling).toBe(false);
    th.heat = th.spec.sinkCapacity * (SUPERCRUISE.abortLoad - 0.01); expect(a.engageDrive()).toMatch(/Spooling/);
    for (let i = 0; i < 120 && a.drive.spooling; i++) { th.heat += th.spec.sinkCapacity * 0.01; a.step(SIM_DT); }
    expect(a.drive.spooling).toBe(false); expect(P.trip).toBeUndefined();
  });
  it('flying back into the habitable zone aborts the spool', () => {
    const a = pilot(), to = galaxy()[0].links[0]; a.drive.setTarget(SYS(to)); outside(a, a.drive.bearing()!);
    expect(a.engageDrive()).toMatch(/Spooling/); a.step(SIM_DT);
    const st = a.det.bodies[0]; a.player.x = st.x + hzOuterGu(a.det) * 0.5; a.player.z = st.z; a.step(SIM_DT);
    expect(a.drive.spooling).toBe(false);
  });
  it('a supercruise cannot be bought from the planner: only the spool departs', () => {
    pilot(); const to = SYS(galaxy()[0].links[0]); const q = quote('supercruise', to, 'oort');
    expect(q.ok).toBe(false); expect(depart(q).ok).toBe(false); expect(P.trip).toBeUndefined();
  });
});

describe('the transit', () => {
  function under(): Arena {
    const a = pilot(), to = galaxy()[0].links[0]; a.drive.setTarget(SYS(to)); const br = a.drive.bearing()!; outside(a, br);
    a.engageDrive(); for (let i = 0; i < 2000 && !P.trip; i++) { a.player.rot = br; a.step(SIM_DT); }
    expect(P.trip).toBeTruthy(); return a;
  }
  it('the ship flies the bubble at low speed and the bubble wall stops it; the system left behind stands still', () => {
    const a = under(); const pos = { ...P.pos! }, sys = P.sys;
    a.input.jx = 1; a.input.jy = 0; a.input.jmag = 1;
    for (let i = 0; i < 60 * 30; i++) a.step(SIM_DT);
    expect(Math.hypot(a.bubble.vx, a.bubble.vz)).toBeLessThanOrEqual(SUPERCRUISE.bubbleSpeed + 1e-6);
    expect(Math.hypot(a.bubble.x, a.bubble.z)).toBeLessThanOrEqual(SUPERCRUISE.bubbleRadius + 1e-6);
    expect(a.bubble.x).toBeGreaterThan(SUPERCRUISE.bubbleRadius * 0.9);
    expect(P.pos).toEqual(pos); expect(P.sys).toBe(sys);
    const b = new DriveBubble(); b.step({ jx: 0, jy: 1, jmag: 1 }, 1); expect(Math.abs(angDiff(b.rot, Math.PI / 2))).toBeLessThan(1e-9); expect(b.vz).toBeGreaterThan(0);   // the nose turns to the stick and the ship follows it
  });
  it('takes 30 to 60 minutes a leg and arrives at the destination\'s edge, past its habitable zone, on the side it came from', () => {
    const a = under(), trip = P.trip!, from = P.sys, to = (trip.to as { id: number }).id;
    expect(legMinutes(SUPERCRUISE.nearestLy)).toBe(30); expect(legMinutes(SUPERCRUISE.maxLegLy)).toBe(60);
    expect(tripEnd(trip) - trip.start).toBeGreaterThanOrEqual(30 * 60_000 * trip.legs - 1);
    for (let g = 0; g < 30 && P.trip; g++) { t = Math.max(t, tripEnd(P.trip) + 1); const ev = settleTrip(); if (P.trip?.hold) { P.trip.contacts.find(c => c.id === P.trip!.hold!.id)!.done = true; P.trip.hold = null; } if (ev.some(e => e.type === 'arrived')) a.load(P.sys, from, 'drive'); }
    expect(P.sys).toBe(to);
    const st = a.det.bodies[0], p = a.player, r = Math.hypot(p.x - st.x, p.z - st.z);
    expect(r).toBeGreaterThan(hzOuterGu(a.det) * 1.4);
    const g = galaxy(), back = Math.atan2(g[from].y - g[to].y, g[from].x - g[to].x);
    expect(Math.abs(angDiff(back, Math.atan2(p.z - st.z, p.x - st.x)))).toBeLessThan(1 * DEG);
    expect(a.inTransit()).toBe(false);
  });
  it('a passing sensor contact can be dropped out to only while it is abeam', () => {
    const a = under(); void a; const tr = P.trip!;
    tr.contacts.push({ id: 'test-comet', kind: 'comet', name: 'Test comet', at: 10 * 60_000, ly: 1, off: 0.2, seed: 7, done: false, opt: true });
    t = tr.start + 5 * 60_000;
    expect(passing().find(p => p.contact.id === 'test-comet')?.inReach).toBe(false); expect(dropOut('test-comet').ok).toBe(false);
    t = tr.start + 10 * 60_000 + 1000; expect(passing().find(p => p.contact.id === 'test-comet')?.inReach).toBe(true);
    expect(settleTrip().some(e => e.type === 'contact' && e.contact.id === 'test-comet')).toBe(false);   // it does not hold by itself
    t = tr.start + 10 * 60_000 + SUPERCRUISE.dropWindowS * 1000 + 5000; expect(dropOut('test-comet').ok).toBe(false);   // passed out of reach
    tr.contacts.push({ id: 'test-wreck', kind: 'derelict', name: 'Test wreck', at: 20 * 60_000, ly: 2, off: 0.1, seed: 9, done: false, opt: true });
    t = tr.start + 20 * 60_000 + 500; expect(dropOut('test-wreck').ok).toBe(true); expect(tr.hold?.id).toBe('test-wreck');
  });
});

describe('space weather and interdiction', () => {
  it('storms force drop-outs at about stormChance a leg; interdictions come near a dangerous end, within interdictLy of it', () => {
    const g = galaxy(); let legs = 0, storms = 0, inter = 0;
    const risky = g.slice(0, 180).filter(s => s.danger >= 0.8).map(s => s.id).slice(0, 6);
    for (let n = 0; n < 60; n++) {
      newPlayer(`W${n}`, 0, 'legacy'); P.mods.push(...TANKS); P.fuel = stats().fuelMax;
      const to = risky[n % risky.length]; const q = quote('supercruise', SYS(to), 'oort', undefined, true); if (!q.ok) continue;
      legs += q.legs; storms += q.contacts.filter(c => c.kind === 'storm').length;
      for (const c of q.contacts.filter(x => x.kind === 'interdict')) { inter++; expect(Math.min(c.ly, q.ly - c.ly)).toBeLessThanOrEqual(SUPERCRUISE.interdictLy + 1e-9); expect(c.opt).toBeFalsy(); }
    }
    expect(legs).toBeGreaterThan(50);
    expect(storms / legs).toBeGreaterThan(SUPERCRUISE.stormChance * 0.3); expect(storms / legs).toBeLessThan(SUPERCRUISE.stormChance * 2.5);
    expect(inter).toBeGreaterThan(0);
  });
});
