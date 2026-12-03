// ISL-147 AC4: orbital slots. No structure (NPC station, derelict) passes through another structure, its parent or anything
// sharing its parent, checked in true 3D over a full orbital period of every structure in 10,000 sampled systems, across
// factions, tech levels, danger and capitals (which decide how many stations a system has). Plus the slot maths itself.
import { describe, it, expect } from 'vitest';
import { ASTRO, PHYS } from '../../src/content/data/astro';
import { sampleSys } from './sampleSys';
import { realSystemDetail } from '../../src/sim/game/realSites';
import type { RealDetail, RealGameBody } from '../../src/sim/game/realDetail';
import { KM_PER_GU } from '../../src/sim/game/scale';
import { hostPosAU, primaryPosAU, relPosAU } from '../../src/sim/game/systemGen';
import { freeRadius, slotClear, slotFrame } from '../../src/sim/game/orbitSlots';

type V3 = [number, number, number];
const isStructure = (b: RealGameBody) => b.kind === 'station' || b.kind === 'derelict';

/** True position (km, barycentre at the origin; [x, z, h]) of body i at time t: the same rules as updateRealOrbits, layers as height. */
function posKm(det: RealDetail, i: number, t: number, memo: Map<number, V3>): V3 {
  const hit = memo.get(i); if (hit) return hit;
  const b = det.bodies[i], rs = det.real, au = PHYS.AU_KM;
  let out: V3;
  if (i === 0) { const [x, z, h] = primaryPosAU(rs, t); out = [x * au, z * au, h * au]; }
  else {
    const c: V3 = b.realKind === 'companion' ? posKm(det, 0, t, memo) : b.parent === 0 ? hostPosAU(rs, t).map(v => v * au) as V3 : posKm(det, b.parent, t, memo);
    if (b.orbit) { const [x, z, h] = relPosAU(b.orbit, t); out = [c[0] + x * au, c[1] + z * au, c[2] + h * au]; }
    else { const a = b.a0 + b.w * t, r = b.orbitR * KM_PER_GU; out = [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2]]; }
    if (isStructure(b)) out = [out[0], out[1], out[2] + (b.layer ?? 0) * ASTRO.layerKm];
  }
  memo.set(i, out); return out;
}
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The bodies a structure could meet: its parent (both stars for a star orbit), and everything else around that parent, one level down too. */
function neighbours(det: RealDetail, s: RealGameBody): RealGameBody[] {
  const out = new Set<RealGameBody>();
  const p = s.parent;
  if (p === 0) for (const b of det.bodies) { if (b.idx === 0 || b.realKind === 'companion' || (b.parent === 0 && b.realKind !== 'patch')) out.add(b); }
  else {
    out.add(det.bodies[p]);
    for (const b of det.bodies) if (b.parent === p && b.realKind !== 'patch') { out.add(b); for (const c of det.bodies) if (c.parent === b.idx && c.idx !== b.idx) out.add(c); }
  }
  out.delete(s);
  return [...out];
}

/** Smallest margin (km) by which structure s keeps clear of each neighbour over its period: distance minus both radii. */
function worstMargin(det: RealDetail, s: RealGameBody, samples: number): { margin: number; who: string; struct: boolean } {
  const period = s.orbit ? s.orbit.periodS : s.w > 0 ? 2 * Math.PI / s.w : 0;
  const ns = neighbours(det, s);
  let worst = { margin: Infinity, who: '', struct: false };
  for (let k = 0; k < samples; k++) {
    const t = period * k / samples, memo = new Map<number, V3>(), ps = posKm(det, s.idx, t, memo);
    for (const o of ns) {
      const m = dist(ps, posKm(det, o.idx, t, memo)) - s.radiusKm - o.radiusKm;
      if (m < worst.margin) worst = { margin: m, who: `${o.name} (${o.realKind})`, struct: isStructure(o) };
    }
  }
  return worst;
}

describe('orbital slots (ISL-147 AC4)', () => {
  it('in 10,000 sampled systems no structure comes within the slot clearance of anything it shares a parent with, over its full period', () => {
    const N = 10000, SAMPLES = 32;
    let structures = 0, systems = 0, worst = Infinity, worstAt = '';
    for (let i = 0; i < N; i++) {
      const det = realSystemDetail(sampleSys(i));
      const ss = det.bodies.filter(isStructure); if (!ss.length) continue;
      systems++;
      for (const s of ss) {
        structures++;
        const w = worstMargin(det, s, SAMPLES);
        if (w.margin < worst) { worst = w.margin; worstAt = `system ${i}: ${s.name} (${s.id}) and ${w.who}`; }
        // Natural bodies: their whole Hill sphere is kept out of, so this is far more than the clearance; structures: the clearance.
        expect(w.margin, `system ${i}: ${s.name} (${s.id}) and ${w.who}`).toBeGreaterThanOrEqual(ASTRO.slotClearKm * (1 - 1e-6));
      }
    }
    console.log(`ISL-147 slots: ${structures} structures in ${systems} of ${N} systems; tightest margin ${worst.toFixed(1)} km (${worstAt})`);
    expect(structures).toBeGreaterThan(10000);
  }, 600_000);

  it('freeRadius takes the free radius nearest the wanted one, outside every band, inside the limits', () => {
    expect(freeRadius(100, 1000, 500, 10, [])).toBe(500);
    expect(freeRadius(100, 1000, 500, 10, [[450, 550]])).toBe(440);          // the nearer edge, own size kept clear
    expect(freeRadius(100, 1000, 540, 10, [[450, 550]])).toBe(560);
    expect(freeRadius(100, 1000, 50, 10, [])).toBe(110);
    expect(freeRadius(100, 1000, 5000, 10, [])).toBe(990);
    expect(freeRadius(100, 1000, 500, 10, [[0, 2000]])).toBeNull();
    expect(freeRadius(100, 1000, 500, 10, [[90, 480], [470, 1010]])).toBeNull();
  });

  it('a slot frame closes the paths of moons (with their Hill spheres) and rings, and other structures only in their own layer', () => {
    for (let i = 0; i < 400; i++) {
      const det = realSystemDetail(sampleSys(i));
      for (const s of det.bodies.filter(b => b.kind === 'station' && b.parent > 0)) {
        const f = slotFrame(det, s.parent, s.id), r = s.orbitR * KM_PER_GU;
        expect(slotClear(f, r, s.radiusKm, s.layer ?? 0), `${s.id}`).toBe(true);
        // Another station in the same layer at the same radius would be refused; one layer up it is clear of structures.
        const g = slotFrame(det, s.parent);
        expect(slotClear(g, r, s.radiusKm, s.layer ?? 0)).toBe(false);
      }
    }
  });
});
