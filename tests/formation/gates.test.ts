// ISL-145 (Addendum E2) AC2 and AC4: the Antecedent gate network. A gate stands past the habitable zone and the outermost
// major planet, on the bearing of the system it leads to (within 1 degree of the galaxy map's bearing), and jumps to other
// systems only happen by flying into one.
import { afterEach, describe, expect, it } from 'vitest';
import '../world/helpers';
import { angDiff } from '../../src/core/util';
import { newPlayer, P } from '../../src/sim/game/state';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { LEGACY_SIZE, SECTOR_SYSTEMS, homeSystemId, isScaled, sectorOf, setGalaxySize, gateCapOf } from '../../src/sim/game/galaxyScale';
import { setLayout } from '../../src/sim/game/layout';
import { GATE_CAPTURE_GU, gateRadius, gatesOf, hzOuterGu } from '../../src/sim/game/jumpGates';
import { gateCount, populationAt } from '../../src/sim/game/formation';
import { primaryStar } from '../../src/sim/game/systemGen';
import { JUMPGATE } from '../../src/content/data/jumpgates';
import { Arena, DEFAULT_BUDGETS } from '../../src/sim/game/arena';
import { SIM_DT } from '../../src/sim/units';
import type { RealDetail } from '../../src/sim/game/realDetail';
import { auToGu } from '../../src/sim/game/scale';

afterEach(() => { setLayout('legacy'); setGalaxySize(LEGACY_SIZE); });
const DEG = Math.PI / 180;

/** Systems to check at a size: all 180, or the home sector of a sector galaxy. */
function sample(size: number): number[] {
  setGalaxySize(size);
  if (!isScaled(size)) return galaxy().map(s => s.id).filter(id => id < LEGACY_SIZE);
  const si = sectorOf(homeSystemId()); return Array.from({ length: SECTOR_SYSTEMS }, (_, i) => si * SECTOR_SYSTEMS + i);
}

describe('gate siting (AC2)', () => {
  for (const size of [180, 10_000, 1_000_000]) it(`${size}: every gate's in-system bearing matches the galaxy map's bearing to its destination within 1°, past the habitable zone and the planets`, () => {
    const ids = sample(size); setLayout('real'); const g = galaxy(); let gates = 0;
    for (const id of ids) {
      const det = systemDetail(id) as RealDetail, s = det.sys, list = gatesOf(det);
      expect(list.map(q => q.to).sort((a, b) => a - b), `one gate per link of ${id}`).toEqual([...s.links].sort((a, b) => a - b));
      const outer = det.real.bodies.filter(b => b.kind === 'planet').reduce((m, b) => Math.max(m, b.orbit.aAU * (1 + b.orbit.e)), 0);
      for (const q of list) {
        const t = g[q.to], galactic = Math.atan2(t.y - s.y, t.x - s.x), inSystem = Math.atan2(q.oz, q.ox);
        expect(Math.abs(angDiff(galactic, inSystem)), `${q.id} bearing`).toBeLessThan(1 * DEG);
        const r = Math.hypot(q.ox, q.oz);
        expect(r, `${q.id} past the habitable zone`).toBeGreaterThan(hzOuterGu(det) * JUMPGATE.hzMargin * 0.999);
        expect(r, `${q.id} past the outermost planet`).toBeGreaterThan(auToGu(outer));
        gates++;
      }
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) expect(Math.hypot(list[i].ox - list[j].ox, list[i].oz - list[j].oz), 'gates keep apart').toBeGreaterThan(2 * GATE_CAPTURE_GU);
    }
    expect(gates).toBeGreaterThan(ids.length);
  }, 120_000);
  it('the legacy layout places gates at the system edge on the same bearings', () => {
    setLayout('legacy'); const g = galaxy();
    for (const id of [0, 7, 99, 179]) {
      const det = systemDetail(id); for (const q of gatesOf(det)) {
        expect(Math.abs(angDiff(Math.atan2(g[q.to].y - det.sys.y, g[q.to].x - det.sys.x), Math.atan2(q.oz, q.ox)))).toBeLessThan(1 * DEG);
        expect(Math.hypot(q.ox, q.oz)).toBeGreaterThanOrEqual(gateRadius(det) * 0.999);
      }
    }
  });
});

describe('gate counts (AC2)', () => {
  it('star mass and age decide how many gates a star holds: 0 to 6, most stars none (red dwarfs), heavy old stars the most', () => {
    const w = { rKpc: 8.2, arm: 0.5, core: 0 }; const hist = new Array(JUMPGATE.maxGates + 1).fill(0); let mDwarfWith = 0, mDwarfs = 0;
    for (let i = 1; i <= 4000; i++) {
      const seed = i * 7919, pop = populationAt(seed, w), s = primaryStar(seed, '', pop), n = gateCount(s, seed); hist[n]++;
      if (s.kind === 'main' && s.spec === 'M') { mDwarfs++; if (n > 0) mDwarfWith++; }
    }
    expect(hist[0] / 4000, 'stars with no gate (the dark systems)').toBeGreaterThan(0.6);
    expect(hist.slice(1).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(mDwarfWith / mDwarfs, 'red dwarfs rarely hold a gate').toBeLessThan(0.15);
    expect(gateCount({ kind: 'main', mass: 2, ageGyr: 1 }, 1)).toBe(JUMPGATE.maxGates);   // a heavy star is a hub
    expect(gateCount({ kind: 'main', mass: 0.2, ageGyr: 8 }, 1)).toBe(0);
  });
  for (const size of [180, 10_000]) it(`${size}: links follow the counts (typically 1 to 6), the network is symmetric and every lane system holds a gate`, () => {
    const ids = sample(size), g = galaxy(); const deg: number[] = [];
    for (const id of ids) { const s = g[id]; deg.push(s.links.length); expect(s.links.length).toBeGreaterThan(0); for (const l of s.links) expect(g[l].links).toContain(id); }
    deg.sort((a, b) => a - b); const median = deg[deg.length >> 1], over = deg.filter(d => d > JUMPGATE.maxGates).length;
    expect(median).toBeGreaterThanOrEqual(2); expect(median).toBeLessThanOrEqual(4);
    expect(over / deg.length, 'stars past six links: hubs with their trunks').toBeLessThan(0.1);
    if (isScaled(size)) for (const id of ids.slice(0, 20)) expect(gateCapOf(id)).toBeGreaterThanOrEqual(1);
  });
});

describe('jumps happen at gates (AC4)', () => {
  function arenaAt(sys: number): Arena {
    const a = new Arena(DEFAULT_BUDGETS); a.on.loaded = (s, f) => a.load(s, f); a.load(sys, -1);
    for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true;
    return a;
  }
  for (const layout of ['legacy', 'real'] as const) it(`${layout}: flying into a gate makes the jump and arrives inside the gate that links back, facing in`, () => {
    newPlayer('Gate', 0, layout); P.fuel = 50;
    const a = arenaAt(0), gate = a.gates[0]; expect(gate).toBeTruthy();
    const at = a.gatePos(gate); a.player.x = at.x + 20; a.player.z = at.z; a.player.vx = a.player.vz = 0;
    a.step(SIM_DT); expect(a.jumping).toBeGreaterThan(0); expect(a.jumpTo).toBe(gate.to);
    for (let i = 0; i < 600 && P.sys === 0; i++) a.step(SIM_DT);
    expect(P.sys).toBe(gate.to);
    const back = a.gateTo(0)!; expect(back).toBeTruthy();
    const star = a.det.bodies[0], p = a.player, ang = Math.atan2(p.z - star.z, p.x - star.x);
    expect(Math.abs(angDiff(back.bearing, ang))).toBeLessThan(1 * DEG);   // on the side of the system it came from
    const bp = a.gatePos(back); expect(Math.hypot(bp.x - p.x, bp.z - p.z)).toBeGreaterThan(GATE_CAPTURE_GU);   // not sent straight back
    for (let i = 0; i < 30; i++) a.step(SIM_DT); expect(P.sys).toBe(gate.to); expect(a.jumping).toBe(0);
  });
  it('JUMP anywhere else does not jump: it sets the autopilot on the gate to the next system of the route', () => {
    newPlayer('Gate', 0, 'legacy'); P.fuel = 50; const a = arenaAt(0), gate = a.gates[0]; P.routeTo = gate.to;
    const st = a.det.bodies[0]; a.player.x = st.x - gate.ox; a.player.z = st.z - gate.oz;   // the far side of the system
    a.startJump(); expect(a.jumping).toBe(0); expect(a.autopilot).toBe(true); expect(a.nav?.id).toBe(gate.id);
    expect(a.context.label === 'GATE' || a.context.label === '').toBe(true);
  });
  it('real layout: the autopilot flies into every gate of the first systems, even where a planet, moon or belt is the nearest body', () => {
    // A gate stands on its star; near one the ship rides in the star's frame, or the gate would sweep past at the nearest body's orbital speed.
    newPlayer('Gate', 0, 'real'); P.fuel = 50; const missed: string[] = [];
    for (let sys = 0; sys < 10; sys++) for (let k = 0; ; k++) {
      P.sys = sys; const a = arenaAt(sys), gate = a.gates[k]; if (!gate) break;
      P.routeTo = gate.to; const st = a.det.bodies[0], at = a.gatePos(gate), d = Math.hypot(at.x - st.x, at.z - st.z);
      a.player.x = at.x + (at.x - st.x) / d * GATE_CAPTURE_GU * 3; a.player.z = at.z + (at.z - st.z) / d * GATE_CAPTURE_GU * 3; a.player.vx = a.player.vz = 0;
      a.step(SIM_DT); a.startJump();
      let i = 0; for (; i < 1500 && a.jumping <= 0 && P.sys === sys; i++) a.step(SIM_DT);
      if (a.jumping <= 0 && P.sys === sys) missed.push(`${sys}:${gate.name}`);
    }
    expect(missed).toEqual([]);
  });
  it('a gate needs fuel to pass', () => {
    newPlayer('Gate', 0, 'legacy'); P.fuel = 0; const a = arenaAt(0), gate = a.gates[0], at = a.gatePos(gate);
    a.player.x = at.x; a.player.z = at.z; a.step(SIM_DT); expect(a.jumping).toBe(0); expect(P.sys).toBe(0);
  });
});
