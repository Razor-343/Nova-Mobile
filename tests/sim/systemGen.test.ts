// ISL-63: the real-star-system generator. Determinism and stable ids (D5), structure (AC2-AC4), and statistics across the
// galaxy seed (AC9). The legacy layout in galaxy.ts is untouched until the switch-over (AC7, AC8).
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import {
  RealSystem, bodyPosAU, generateRealSystem, inBelt, isGiant, isRocky, lagrangePosAU, primaryStar, realSystem, siteIds, zoneAt,
} from '../../src/sim/game/systemGen';
import { frostLine, hillRadius, periodS } from '../../src/sim/game/astro';
import { ASTRO, PHYS } from '../../src/content/data/astro';

const all: RealSystem[] = galaxy().map(s => generateRealSystem({ id: s.id, seed: s.seed, name: s.name }));
// A wider sample for the distribution tests: the same generator on 3,000 synthetic seeds.
const wide: RealSystem[] = Array.from({ length: 3000 }, (_, i) => generateRealSystem({ id: 10000 + i, seed: 7919 * (i + 1), name: `T${i}` }));
const planetsOf = (s: RealSystem) => s.bodies.filter(b => b.kind === 'planet');

describe('determinism and ids (D5)', () => {
  it('the same seed gives the same system, and the cache returns it', () => {
    const s = galaxy()[17];
    expect(JSON.stringify(generateRealSystem({ id: s.id, seed: s.seed, name: s.name }))).toBe(JSON.stringify(all[17]));
    const a = realSystem({ id: s.id, seed: s.seed, name: s.name }); expect(realSystem({ id: s.id, seed: s.seed, name: s.name })).toBe(a);
  });
  it('the galaxy-level primary star matches the system generator', () => {
    for (const s of galaxy().slice(0, 40)) {
      const p = primaryStar(s.seed); const r = all[s.id].stars[0];
      expect([p.mass, p.kind, p.spec, p.lum]).toEqual([r.mass, r.kind, r.spec, r.lum]);
    }
  });
  it('every body, belt, patch and Lagrange point has a unique id in its own namespace, never a legacy "sys:idx" id', () => {
    for (const s of all) {
      const ids = [...siteIds(s), ...s.belts.map(b => b.id), s.stars[0].id];   // a companion star is also a body
      expect(new Set(ids).size, `system ${s.sysId}`).toBe(ids.length);
      for (const id of ids) { expect(id.startsWith(`${s.sysId}:`)).toBe(true); expect(/^\d+:\d+$/.test(id)).toBe(false); }
    }
  });
  it('pins the 180-system real layout (a change here is deliberate: say so in the PR and re-pin). ISL-147 re-pinned: lines of nodes and sub-moons', () => {
    // Numbers are rounded to 9 significant digits: Math.pow / exp / cbrt may differ in the last bit between V8 builds.
    const round = (_: string, v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Number(v.toPrecision(9)) : v;
    expect(createHash('sha256').update(JSON.stringify(all, round)).digest('hex')).toBe('849cc595372aab7c13b6acff316da07a3b48e124ee27fd0747100a2f3b39a179');
  });
  it('ISL-147 only adds to the layout: without the lines of nodes and the sub-moons it is the pre-ISL-147 layout, bit for bit', () => {
    const round = (_: string, v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Number(v.toPrecision(9)) : v;
    const before = all.map(s => {
      const subs = new Set(s.bodies.filter(b => b.kind === 'moon' && s.bodies.find(o => o.id === b.parent)?.kind === 'moon').map(b => b.id));
      return { ...s, bodies: s.bodies.filter(b => !subs.has(b.id)).map(b => { const { node: _n, ...orbit } = b.orbit; return { ...b, orbit }; }) };
    });
    expect(createHash('sha256').update(JSON.stringify(before, round)).digest('hex')).toBe('d7c1d062364ade5a943e520293f5ee29994228d6e08e3bbdde6c1bbcbb344357');
  });
  it('pins the legacy layout old saves use (AC7). ISL-61 changes legacy mission sites, so this is re-pinned on the rebase', () => {
    const legacy = galaxy().map(s => { const d = systemDetail(s.id); return [s.id, s.name, s.seed, d.extent, d.bodies.map(b => [b.id, b.kind, b.sub, b.orbitR, b.a0, b.radius, b.sites.map(x => x.id)])]; });
    expect(createHash('sha256').update(JSON.stringify(legacy)).digest('hex')).toBe('5cfc89b37ee8d84cba8cdb248dfeeb1037c407f0edb7d2acd8fa825e51024b27');
  });
  it('generating real systems does not touch the legacy layout old saves use', () => {
    const before = JSON.stringify(galaxy().slice(0, 20).map(s => systemDetail(s.id).bodies.map(b => [b.id, b.kind, b.orbitR, b.sites.map(x => x.id)])));
    for (const s of galaxy().slice(0, 20)) generateRealSystem({ id: s.id, seed: s.seed, name: s.name });
    expect(JSON.stringify(galaxy().slice(0, 20).map(s => systemDetail(s.id).bodies.map(b => [b.id, b.kind, b.orbitR, b.sites.map(x => x.id)])))).toBe(before);
  });
});

describe('stars and binaries (AC2)', () => {
  it('star types follow the present-day IMF: mostly M and K, few bright stars, white dwarfs at the local rate', () => {
    const c: Record<string, number> = {};
    for (const s of wide) { const st = s.stars[0]; const k = st.kind === 'main' ? st.spec : st.kind; c[k] = (c[k] ?? 0) + 1 / wide.length; }
    expect(c.M).toBeGreaterThan(0.7); expect(c.M + c.K).toBeGreaterThan(0.75);
    expect(c.G).toBeGreaterThan(0.01); expect(c.G).toBeLessThan(0.08);
    expect(c.whitedwarf).toBeGreaterThan(0.03); expect(c.whitedwarf).toBeLessThan(0.1);
    expect((c.A ?? 0) + (c.B ?? 0) + (c.O ?? 0)).toBeLessThan(0.01);
    expect(c.giant ?? 0).toBeLessThan(0.01); expect(c.neutron ?? 0).toBeLessThan(0.012);
  });
  it('binaries occur at the measured rates: ~26% of M dwarfs, ~44% of Sun-like stars', () => {
    const rate = (f: (s: RealSystem) => boolean) => { const x = wide.filter(s => s.stars[0].kind === 'main' && f(s)); return x.filter(s => s.binary).length / x.length; };
    expect(rate(s => s.stars[0].spec === 'M')).toBeGreaterThan(0.2); expect(rate(s => s.stars[0].spec === 'M')).toBeLessThan(0.32);
    const fgk = rate(s => s.stars[0].mass >= 0.5 && s.stars[0].mass < 1.3); expect(fgk).toBeGreaterThan(0.36); expect(fgk).toBeLessThan(0.52);
    expect(all.filter(s => s.binary).length).toBeGreaterThan(20);
  });
  it('planets around binaries respect the Holman-Wiegert limits', () => {
    for (const s of wide) if (s.binary) for (const p of planetsOf(s)) {
      const apo = p.orbit.aAU * (1 + p.orbit.e), peri = p.orbit.aAU * (1 - p.orbit.e);
      if (s.binary.type === 'S') expect(apo).toBeLessThan(s.binary.aAU); else expect(peri).toBeGreaterThan(s.binary.aAU);
    }
  });
});

describe('planets (AC2)', () => {
  it('rocky worlds sit inside the frost line; giants near and beyond it', () => {
    let giants = 0;
    for (const s of wide) for (const p of planetsOf(s)) {
      if (isRocky(p) && p.sub !== 'ice') expect(p.orbit.aAU, `${p.id}`).toBeLessThan(s.frostAU);
      if (isGiant(p)) { giants++; expect(p.orbit.aAU, `${p.id}`).toBeGreaterThanOrEqual(s.frostAU * 0.999); }
    }
    expect(giants).toBeGreaterThan(500);
  });
  it('orbits widen outward, are eccentric but ordered, and periods come from Kepler III', () => {
    let ecc = 0, n = 0, wider = 0, pairs = 0;
    for (const s of wide) {
      const ps = planetsOf(s).sort((a, b) => a.orbit.aAU - b.orbit.aAU);
      const M = s.binary?.type === 'P' ? s.totalMass : s.stars[0].mass;
      for (let i = 0; i < ps.length; i++) {
        const o = ps[i].orbit; n++; if (o.e > 0.02) ecc++;
        expect(o.periodS / periodS(o.aAU, M)).toBeCloseTo(1, 9);
        if (i > 0) expect(o.aAU / ps[i - 1].orbit.aAU).toBeGreaterThan(Math.pow(ASTRO.periodRatioMin, 2 / 3) * 0.999);
        if (i > 1) { pairs++; if (o.aAU - ps[i - 1].orbit.aAU > ps[i - 1].orbit.aAU - ps[i - 2].orbit.aAU) wider++; }
      }
    }
    expect(ecc / n).toBeGreaterThan(0.5);
    expect(wider / pairs).toBeGreaterThan(0.75);   // gaps grow outward (constant period ratio)
  });
  it('true proportions: no planet inside 20 stellar radii; Sun-like stars reach Solar-System ratios', () => {
    const ratios: number[] = [];
    for (const s of wide) { const ps = planetsOf(s); if (!ps.length || s.stars[0].kind !== 'main') continue;
      const r = Math.min(...ps.map(p => p.orbit.aAU)) * PHYS.AU_KM / s.stars[0].radiusKm; expect(r).toBeGreaterThan(19.99); ratios.push(r); }
    ratios.sort((a, b) => a - b);
    expect(ratios[ratios.length >> 1]).toBeGreaterThan(30);
    expect(ratios.filter(r => r > 83).length / ratios.length).toBeGreaterThan(0.15);
  });
  it('most systems have planets; the habitable zone gets temperate worlds somewhere in the galaxy', () => {
    expect(all.filter(s => planetsOf(s).length).length / all.length).toBeGreaterThan(0.85);
    expect(wide.reduce((a, s) => a + planetsOf(s).length, 0) / wide.length).toBeGreaterThan(2);
    const temperate = wide.flatMap(planetsOf).filter(p => ['terran', 'ocean', 'jungle'].includes(p.sub));
    expect(temperate.length).toBeGreaterThan(100);
    for (const s of wide) for (const p of planetsOf(s)) if (['terran', 'ocean', 'jungle'].includes(p.sub)) {
      expect(p.orbit.aAU).toBeGreaterThanOrEqual(s.hzAU[0]); expect(p.orbit.aAU).toBeLessThanOrEqual(s.hzAU[1]);
    }
  });
});

describe('moons, rings, dwarfs, comets, Lagrange points (AC2)', () => {
  it('moons orbit inside the stable half of their planet Hill sphere, outside the rings', () => {
    let moons = 0;
    for (const s of wide.slice(0, 800)) for (const m of s.bodies.filter(b => b.kind === 'moon')) {
      moons++;
      const p = s.bodies.find(b => b.id === m.parent)!;
      // A sub-moon (ISL-147) orbits a moon, whose Hill sphere is around its planet.
      const gp = p.kind === 'moon' ? s.bodies.find(b => b.id === p.parent)! : null;
      const host = gp ? gp.massE * PHYS.EARTH_MASS_SUN : s.binary?.type === 'P' ? s.totalMass : s.stars[0].mass;
      const rH = hillRadius(p.orbit.aAU * PHYS.AU_KM, p.orbit.e, p.massE * PHYS.EARTH_MASS_SUN, host);
      expect(m.orbit.aAU * PHYS.AU_KM).toBeLessThan(rH * ASTRO.hillStableFrac);
      expect(m.orbit.aAU * PHYS.AU_KM).toBeGreaterThan(p.radiusKm * ASTRO.ringRadii[1]);
    }
    expect(moons).toBeGreaterThan(500);
  });
  it('giants have more moons than rocky worlds (moon systems scale with planet mass)', () => {
    const per = (f: (p: RealSystem['bodies'][number]) => boolean) => {
      const ps = wide.flatMap(s => planetsOf(s).filter(f).map(p => s.bodies.filter(b => b.parent === p.id).length)); return ps.reduce((a, b) => a + b, 0) / ps.length;
    };
    expect(per(isGiant)).toBeGreaterThan(per(p => isRocky(p)) * 3);
  });
  it('dwarf planets, comets on long ellipses and L1-L5 points are placeable sites', () => {
    const kinds = new Set(wide.flatMap(s => s.bodies.map(b => b.kind)));
    for (const k of ['planet', 'moon', 'dwarf', 'comet', 'companion']) expect(kinds.has(k as never), k).toBe(true);
    for (const s of wide.slice(0, 300)) {
      for (const c of s.bodies.filter(b => b.kind === 'comet')) expect(c.orbit.e).toBeGreaterThanOrEqual(0.6);
      expect(s.lagrange.length).toBe(planetsOf(s).length * 5);
      for (const l of s.lagrange) expect(siteIds(s)).toContain(l.id);
    }
  });
  it('L4 and L5 lead and trail their planet by 60 degrees; positions move with the clock', () => {
    const s = wide.find(x => planetsOf(x).length)!, p = planetsOf(s)[0];
    for (const t of [0, 1e6]) {
      const [px, py] = bodyPosAU(s, p, t);
      const l4 = s.lagrange.find(l => l.body === p.id && l.n === 4)!, [x4, y4] = lagrangePosAU(s, l4, t);
      const ang = Math.atan2(px * y4 - py * x4, px * x4 + py * y4);
      expect(ang).toBeCloseTo(Math.PI / 3, 6);
    }
    expect(bodyPosAU(s, p, 0)).not.toEqual(bodyPosAU(s, p, 1e6));
    const moon = s.bodies.find(b => b.kind === 'moon');
    if (moon) { const [mx, my] = bodyPosAU(s, moon, 0), par = s.bodies.find(b => b.id === moon.parent)!, [qx, qy] = bodyPosAU(s, par, 0);
      expect(Math.hypot(mx - qx, my - qy)).toBeLessThan(moon.orbit.aAU * 2); }
  });
});

describe('belts that are belts (AC4)', () => {
  it('main belts lie between the 4:1 and 2:1 resonances of the first gas giant and carry Kirkwood gaps', () => {
    let withGaps = 0, mains = 0;
    for (const s of wide) for (const b of s.belts.filter(x => x.kind === 'main')) {
      mains++;
      const g = planetsOf(s).find(p => p.sub === 'gas')!;
      expect(b.inner).toBeGreaterThanOrEqual(g.orbit.aAU * Math.pow(1 / 4, 2 / 3) * 0.999);
      expect(b.outer).toBeCloseTo(g.orbit.aAU * Math.pow(1 / 2, 2 / 3), 9);
      if (b.gaps.length) withGaps++;
      for (const [c, w] of b.gaps) { expect(inBelt(b, c)).toBe(false); expect(inBelt(b, c + w * 1.2) || c + w * 1.2 > b.outer).toBe(true); }
      for (const pt of b.patches) expect(inBelt(b, pt.aAU)).toBe(true);
      for (const r of planetsOf(s).filter(isRocky)) expect(r.orbit.aAU * (1 + r.orbit.e)).toBeLessThan(b.inner);
    }
    expect(mains).toBeGreaterThan(20); expect(withGaps / mains).toBeGreaterThan(0.8);
  });
  it('every giant has L4 and L5 Trojan swarms on its orbit', () => {
    for (const s of wide.slice(0, 500)) for (const g of planetsOf(s).filter(isGiant)) {
      const tr = s.belts.filter(b => b.kind === 'trojan' && b.parent === g.id);
      expect(tr.map(t => Math.round(t.arc!.offset * 180 / Math.PI)).sort()).toEqual([-60, 60]);
      for (const t of tr) { expect(t.inner).toBeLessThan(g.orbit.aAU); expect(t.outer).toBeGreaterThan(g.orbit.aAU); }
    }
  });
  it('Kuiper belts sit beyond the outermost giant between its 3:2 and 2:1 resonances; scattered discs reach further', () => {
    let k = 0;
    for (const s of wide) {
      const kb = s.belts.find(b => b.kind === 'kuiper'); if (!kb) continue; k++;
      const out = planetsOf(s).filter(isGiant).reduce((m, p) => Math.max(m, p.orbit.aAU), 0);
      expect(kb.inner).toBeGreaterThan(out); expect(kb.outer).toBeCloseTo(out * Math.pow(2, 2 / 3), 9);
      const sd = s.belts.find(b => b.kind === 'scattered'); if (sd) { expect(sd.outer).toBeGreaterThan(kb.outer); expect(sd.ecc).toBeGreaterThan(kb.ecc); }
    }
    expect(k).toBeGreaterThan(300);
  });
  it('giants carry rings inside the Roche zone; most systems have at least one belt', () => {
    for (const s of wide.slice(0, 500)) for (const r of s.belts.filter(b => b.kind === 'ring')) {
      const p = s.bodies.find(b => b.id === r.parent)!; expect(isGiant(p)).toBe(true); expect(p.ring).toBe(r.id);
      expect(r.outer / p.radiusKm).toBeLessThan(2.44);
      // Ring membership is in km around the planet (the ring's own unit): inside the span, not inside the planet or past it.
      expect(inBelt(r, (r.inner + r.outer) / 2)).toBe(true); expect(inBelt(r, r.inner)).toBe(true);
      expect(inBelt(r, r.inner * 0.9)).toBe(false); expect(inBelt(r, r.outer * 1.1)).toBe(false);
    }
    expect(all.filter(s => s.belts.some(b => b.kind !== 'ring' && b.kind !== 'trojan')).length / all.length).toBeGreaterThan(0.6);
  });
});

describe('boundaries (AC3)', () => {
  it('three boundaries scale with the star: red dwarfs small and tight, bright stars huge', () => {
    for (const s of wide) {
      const b = s.bounds;
      const outer = planetsOf(s).reduce((m, p) => Math.max(m, p.orbit.aAU * (1 + p.orbit.e)), 0);
      if (outer) expect(b.planetaryAU).toBeCloseTo(outer * ASTRO.planetZoneMargin, 9);
      expect(b.gravEdgeAU).toBeGreaterThan(b.heliopauseAU);
      expect(b.gravEdgeAU).toBeGreaterThan(b.planetaryAU);
    }
    const med = (f: (s: RealSystem) => boolean, g: (s: RealSystem) => number) => { const v = wide.filter(f).map(g).sort((a, b) => a - b); return v[v.length >> 1]; };
    const isM = (s: RealSystem) => s.stars[0].spec === 'M' && !s.binary, isFG = (s: RealSystem) => ['F', 'G'].includes(s.stars[0].spec) && !s.binary;
    expect(med(isFG, s => s.bounds.heliopauseAU)).toBeGreaterThan(med(isM, s => s.bounds.heliopauseAU) * 2);
    expect(med(isFG, s => s.bounds.gravEdgeAU)).toBeGreaterThan(med(isM, s => s.bounds.gravEdgeAU));
    expect(med(isFG, s => s.bounds.planetaryAU)).toBeGreaterThan(med(isM, s => s.bounds.planetaryAU) * 3);
  });
  it('zones run planetary -> heliosphere -> Oort -> interstellar', () => {
    const b = { planetaryAU: 30, heliopauseAU: 120, gravEdgeAU: 1e5 };
    expect([1, 30, 50, 120, 5000, 2e5].map(r => zoneAt(b, r))).toEqual(['planetary', 'planetary', 'heliosphere', 'heliosphere', 'oort', 'interstellar']);
  });
  it('the frost line used for layout is the host luminosity one', () => {
    for (const s of all) if (!s.binary || s.binary.type === 'S') expect(s.frostAU).toBeCloseTo(frostLine(s.stars[0].lum), 9);
  });
});
