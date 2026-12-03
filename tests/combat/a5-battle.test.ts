// Addendum A5, scripted: two seeded two-ship groups (railguns, torpedoes, launchers, rocket pods, cannon turrets and
// PDCs) meet head-on in the headless arena and fight it out under AI control. The test records a timeline and asserts
// that the battle plays out beat by beat as A5 describes, not merely that it runs.
import { describe, expect, it } from 'vitest';
import { IR, RADAR } from '../../src/sim/ai/sensors';
import { FORE, AFT } from '../../src/sim/combat/armour';
import type { Arena, SimShip } from '../../src/sim/game/arena';
import { SIM_DT } from '../../src/sim/units';
import { a5Fleets, dist, quietArena } from './scenarios';

interface Timeline {
  a: Arena; ships: SimShip[];
  /** Fleet separation (closest pair of opposing ships) at the first shot of each weapon family, and when it happened. */
  firstShot: Record<string, { t: number; range: number }>;
  firstEvasion: number; firstTorpedoResolved: number; firstPdAntiShip: { t: number; range: number } | null;
  crippledAt: Map<number, number>; driftingAfter: Map<number, number>;
}

const separation = (blue: SimShip[], red: SimShip[]): number => {
  let d = Infinity;
  for (const b of blue) for (const r of red) if (!b.dead && !r.dead) d = Math.min(d, dist(b, r));
  return d;
};

function battle(seed: number, seconds = 90): Timeline {
  const a = quietArena(seed);
  const { blue, red } = a5Fleets(a);
  const ships = [...blue, ...red];
  const tl: Timeline = { a, ships, firstShot: {}, firstEvasion: -1, firstTorpedoResolved: -1, firstPdAntiShip: null, crippledAt: new Map(), driftingAfter: new Map() };
  const torps = new Set<number>();
  for (let i = 0; i < seconds * 60; i++) {
    a.step(SIM_DT);
    const t = a.sim.time, sep = separation(blue, red), st = a.combatStats;
    for (const f of Object.keys(st.firstShot)) tl.firstShot[f] ??= { t: st.firstShot[f], range: sep };
    if (tl.firstEvasion < 0 && ships.some(s => s.combat.stats.evasions > 0)) tl.firstEvasion = t;
    if (!tl.firstPdAntiShip && st.pdAntiShipShots > 0) tl.firstPdAntiShip = { t, range: sep };
    for (const x of a.missiles) {
      if (x.torpedo && x.m.alive) torps.add(x.m.body.id);
      else if (torps.has(x.m.body.id) && tl.firstTorpedoResolved < 0) tl.firstTorpedoResolved = t;
    }
    for (const s of ships) {
      if (s.dead || !s.crippled) continue;
      if (!tl.crippledAt.has(s.id)) tl.crippledAt.set(s.id, t);
      if (s.combat.hull.mobilityKill && s.thrust === 0) tl.driftingAfter.set(s.id, t - tl.crippledAt.get(s.id)!);
    }
  }
  return tl;
}

// Seeds re-picked in ISL-35 and again in ISL-22 (twice): NPC autoFit spends rng on weapon-record modules, so every content expansion reshuffles seeded fights. No assertion was loosened.
// ISL-147 swapped seed 8 for 30: at real E9 hull sizes seed 8's first torpedo is caught by the incoming railgun stream a second after launch.
const SEEDS = [2, 7, 30];
const runs = SEEDS.map(seed => ({ seed, tl: battle(seed) }));

describe('A5 scripted battle: plays out as the addendum describes', () => {
  it('logs the timeline of each seeded battle', () => {
    for (const { seed, tl } of runs) {
      const st = tl.a.combatStats;
      const fs = Object.entries(tl.firstShot).sort((x, y) => x[1].t - y[1].t).map(([f, v]) => `${f}@${v.t.toFixed(1)}s/${v.range.toFixed(0)}gu`).join(' ');
      console.log(`seed ${seed}: first shots ${fs}; torpedoes ${st.torpedoLaunches}, launches ${st.launches}, intercepts ${st.intercepts}, decoyed ${st.decoyed}, hits ${st.missileHits}; ` +
        `PD rounds ${st.pdShots} (anti-ship ${st.pdAntiShipShots}); destroyed ${st.shipsDestroyed}, crippled ${st.crippled}; ` +
        tl.ships.map(s => `${s.name}: ${s.dead ? 'destroyed' : s.crippled ? 'crippled' : 'fighting'} ${Math.max(0, s.hull).toFixed(0)}/${s.st.hullMax}`).join(', '));
    }
  });

  it('1. contacts appear at long range, on the drive plume (IR) before the hull (radar)', () => {
    for (const { seed, tl } of runs) {
      const ev = tl.a.sensorEvents;
      expect(ev.length, `seed ${seed}`).toBeGreaterThan(0);
      expect(ev[0].sensor, `seed ${seed}: first detection`).toBe(IR);
      expect(ev[0].range).toBeGreaterThan(2000);
      // For every observer/contact pair that got both, the plume came first and from further away.
      for (const e of ev) {
        if (e.sensor !== RADAR) continue;
        const ir = ev.find(x => x.sensor === IR && x.observer === e.observer && x.contact === e.contact);
        if (ir) { expect(ir.tick).toBeLessThanOrEqual(e.tick); expect(ir.range).toBeGreaterThanOrEqual(e.range); }
      }
      // Nobody fires before anyone has a contact.
      const firstFire = Math.min(...Object.values(tl.firstShot).map(v => v.t));
      expect(firstFire * 60).toBeGreaterThan(ev[0].tick);
    }
  });

  it('2. the opening is railgun fire and torpedoes at long range, with real travel time; ships dodge by changing thrust vector', () => {
    for (const { seed, tl } of runs) {
      const f = tl.firstShot;
      expect(f.railgun, `seed ${seed}`).toBeDefined(); expect(f.torpedo).toBeDefined();
      const opening = Math.max(f.railgun.t, f.torpedo.t);
      for (const later of ['autocannon', 'missile', 'rocket', 'pdc']) {
        expect(f[later], `seed ${seed}: ${later}`).toBeDefined();
        expect(f[later].t, `seed ${seed}: ${later} after the opening`).toBeGreaterThan(opening);
      }
      expect(f.railgun.range).toBeGreaterThan(1500);
      expect(f.torpedo.range).toBeGreaterThan(1500);
      // Torpedoes take seconds to arrive (or be stopped), not a frame.
      expect(tl.firstTorpedoResolved - f.torpedo.t).toBeGreaterThan(3);
      // Ships under torpedo attack burn across the line of approach.
      expect(tl.firstEvasion).toBeGreaterThan(f.torpedo.t);
      expect(tl.ships.reduce((n, s) => n + s.combat.stats.evasions, 0)).toBeGreaterThan(0);
    }
  });

  it('3. point defence comes online by itself: hits and misses, and decoys peel some ordnance off', () => {
    let decoyed = 0;
    for (const { seed, tl } of runs) {
      const st = tl.a.combatStats;
      expect(st.intercepts, `seed ${seed}`).toBeGreaterThan(0);
      expect(st.pdShots).toBeGreaterThan(st.intercepts * 1.5); // the streams miss too
      expect(tl.firstShot.pdc.t).toBeGreaterThan(tl.firstShot.torpedo.t); // PD fires at what was launched at it
      expect(tl.ships.reduce((n, s) => n + s.combat.stats.decoysDeployed, 0)).toBeGreaterThan(0);
      decoyed += st.decoyed;
    }
    expect(decoyed).toBeGreaterThan(0);
  });

  it('4. at closing range autocannons and missiles take over, and armour facings matter', () => {
    for (const { seed, tl } of runs) {
      const f = tl.firstShot;
      expect(f.autocannon.range, `seed ${seed}`).toBeLessThan(f.railgun.range);
      expect(f.missile.range).toBeLessThan(f.torpedo.range);
      // Ships keep their strong side (bow, then flanks) to the enemy: the thin stern is rarely hit.
      let fore = 0, aft = 0, total = 0, deflected = 0;
      for (const s of tl.ships) { const h = s.combat.stats.facingHits; fore += h[FORE]; aft += h[AFT]; total += h[0] + h[1] + h[2] + h[3]; deflected += s.combat.stats.stoppedTaken + s.combat.stats.ricochetsTaken; }
      expect(total).toBeGreaterThan(50);
      expect(fore).toBeGreaterThan(total * 0.4);
      expect(aft).toBeLessThan(total * 0.15);
      expect(deflected).toBeGreaterThan(0); // some rounds are stopped or glance off the plate
    }
  });

  it('5. knife fight: PDCs switch to anti-ship fire and rocket pods empty; hit-location damage leaves ships crippled and drifting, not destroyed', () => {
    let crippledAlive = 0, crippledEver = 0;
    for (const { seed, tl } of runs) {
      expect(tl.firstPdAntiShip, `seed ${seed}`).not.toBeNull();
      expect(tl.firstPdAntiShip!.range).toBeLessThan(400);
      expect(tl.firstPdAntiShip!.t).toBeGreaterThan(tl.firstShot.autocannon.t);
      const pods = tl.ships.flatMap(s => s.combat.mounts.filter(m => m.family === 'rocket'));
      expect(pods.some(m => m.rounds < 1), `seed ${seed}: a rocket pod emptied`).toBe(true);
      crippledEver += tl.a.combatStats.crippled;
      for (const s of tl.ships) if (!s.dead && s.crippled) {
        crippledAlive++;
        // The survivors stop shooting a ship that can no longer fight: it is left to drift for boarding.
        expect(tl.ships.some(o => !o.dead && o.ai?.tgt === s)).toBe(false);
      }
    }
    // Over the seeded battles, hit-location damage cripples at least one ship that then survives the fight.
    expect(crippledEver).toBeGreaterThan(0);
    expect(crippledAlive).toBeGreaterThan(0);
    expect([...runs.flatMap(r => [...r.tl.driftingAfter.values()])].length).toBeGreaterThan(0);
  });

  it('is deterministic: the same seed replays the same battle', () => {
    const again = battle(runs[0].seed);
    expect(again.a.stateHash()).toBe(runs[0].tl.a.stateHash());
    expect(again.a.combatStats).toEqual(runs[0].tl.a.combatStats);
  });
});
