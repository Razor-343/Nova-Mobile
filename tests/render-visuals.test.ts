// ISL-32: pure parts of the renderer: sky, planet and hull parameters, VFX budgets and impact decoding, jump phases, post plans.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { skyParams, SKY_SIZE } from '../src/render/skybox';
import { biomeOf, biomeLut, cityLevel, surfaceDetail, surfDefines } from '../src/render/planet';
import { HULL_SETS, hullSetFor, missingHullSets } from '../src/render/materials';
import { classifyImpact, particleCap } from '../src/render/vfx/effects';
import { ParticlePool, DebrisPool } from '../src/render/vfx/particles';
import { jumpPhase } from '../src/render/vfx/jump';
import { postPlan, chromaOffset, BLOOM_LUMINANCE_MARKER, guardBloomInput } from '../src/render/post';
import { BloomEffect } from 'postprocessing';
import { crackOf } from '../src/render/roids';
import { boxProjectUVs } from '../src/render/hull';
import { PROFILES } from '../src/core/quality';
import { FACTIONS } from '../src/content/tables';

describe('per-system skybox', () => {
  it('is deterministic per system and differs between systems', () => {
    const a = skyParams(12345, 0xffe9a0), b = skyParams(12345, 0xffe9a0);
    expect(a).toEqual(b);
    const seen = new Set<string>(); for (let s = 1; s <= 40; s++) seen.add(JSON.stringify(skyParams(s * 7919, 0xffe9a0).colA));
    expect(seen.size).toBeGreaterThan(35);
  });
  it('tints with the star and stays dark (contrast budget)', () => {
    for (const c of [0xff7a4a, 0x9cc4ff, 0xf4f6ff]) for (let s = 0; s < 30; s++) {
      const p = skyParams(s * 131 + 5, c); for (const v of [...p.colA, ...p.colB]) expect(v).toBeLessThan(0.6);
      expect(p.intensity).toBeLessThan(0.3);
    }
  });
  it('cubemap sizes are within 256..512 and grow with the tier', () => {
    expect(SKY_SIZE.low).toBe(256); expect(SKY_SIZE.high).toBe(512); expect(SKY_SIZE.medium).toBeGreaterThanOrEqual(256); expect(SKY_SIZE.medium).toBeLessThanOrEqual(512);
  });
});

describe('planet shader inputs', () => {
  it('every world type has a palette; giants are banded, living worlds have seas and air', () => {
    for (const sub of ['lava', 'barren', 'desert', 'terran', 'ocean', 'jungle', 'toxic', 'ice', 'gas', 'icegiant']) {
      const b = biomeOf(sub, 7); expect(b.pal.length).toBe(4);
    }
    expect(biomeOf('gas', 1).giant).toBe(true); expect(biomeOf('terran', 1).sea).toBeGreaterThan(0); expect(biomeOf('barren', 1).atmo).toBe(0); expect(biomeOf('ocean', 1).atmoStrength).toBeGreaterThan(0.5);
  });
  it('the biome lookup is a 256x2 texture whose rows are filled', () => {
    const t = biomeLut(biomeOf('terran', 3), 3); expect(t.image.width).toBe(256); expect(t.image.height).toBe(2);
    const d = t.image.data as Uint8Array; let nonzero = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 0) nonzero++; expect(nonzero).toBeGreaterThan(400);
  });
  it('city lights follow settlements and never appear on giants', () => {
    expect(cityLevel({ sub: 'terran', sites: [] })).toBe(0);
    expect(cityLevel({ sub: 'terran', sites: [{ kind: 'city' } as any, { kind: 'city' } as any] })).toBe(1);
    expect(cityLevel({ sub: 'gas', sites: [{ kind: 'city' } as any] })).toBe(0);
    expect(cityLevel({ sub: 'barren', sites: [{ kind: 'outpost' } as any] })).toBeGreaterThan(0);
  });
  it('far LOD: full surface detail up close, none from half a radius up, a smooth fade between (ISL-77)', () => {
    const R = 277_000; // the 10k home world, seen from about one radius up at the start
    expect(surfaceDetail(0, R)).toBe(1); expect(surfaceDetail(0.2 * R, R)).toBe(1);
    expect(surfaceDetail(0.96 * R, R)).toBe(0); expect(surfaceDetail(10 * R, R)).toBe(0);
    let last = 1;
    for (let a = 0; a <= R; a += R / 200) { const d = surfaceDetail(a, R); expect(d).toBeLessThanOrEqual(last + 1e-12); expect(d).toBeGreaterThanOrEqual(0); last = d; }
    // Small worlds flown past keep everything within a few thousand units, however many radii that is.
    expect(surfaceDetail(1400, 200)).toBe(1); expect(surfaceDetail(5000, 200)).toBe(0);
  });
  it('surface terms are compiled in exactly where the world has them (ISL-77)', () => {
    for (const sub of ['lava', 'barren', 'desert', 'terran', 'ocean', 'jungle', 'toxic', 'ice', 'gas', 'icegiant']) {
      const b = biomeOf(sub, 7), d = surfDefines(b);
      expect('GIANT' in d).toBe(b.giant); expect('SEA' in d).toBe(b.sea > 0); expect('ATMO' in d).toBe(b.atmoStrength > 0); expect('LAVA' in d).toBe(b.lava);
    }
    expect(surfDefines(biomeOf('barren', 7))).toEqual({}); // the 10k home world: airless, dry, no lava
  });
});

describe('faction hull sets', () => {
  it('every faction has paint, secondary and emissive colours', () => {
    expect(missingHullSets()).toEqual([]);
    for (const f of FACTIONS) { const s = hullSetFor(f.id); expect(s).toBe(HULL_SETS[f.id]); expect(s.paint).not.toBe(s.secondary); expect(s.emissive).toBeGreaterThan(0); }
    expect(hullSetFor('player').emissive).toBe(0x40e0ff); expect(hullSetFor('nobody')).toBe(HULL_SETS.independent);
  });
  it('factions are visually distinct (paint colours differ)', () => {
    const paints = new Set(FACTIONS.map(f => HULL_SETS[f.id].paint)); expect(paints.size).toBe(FACTIONS.length);
  });
  it('box-projected UVs have a constant world scale', () => {
    const g = new THREE.BoxGeometry(2, 2, 2).toNonIndexed(); boxProjectUVs(g, 0.5);
    const uv = g.attributes.uv, p = g.attributes.position; expect(uv.count).toBe(p.count);
    let ok = 0; for (let i = 0; i < p.count; i++) if (Math.abs(uv.getX(i)) <= 1.001 && Math.abs(uv.getY(i)) <= 1.001) ok++; expect(ok).toBe(p.count);
  });
});

describe('VFX budgets and decoding', () => {
  it('particle pools scale with the quality tier', () => {
    expect(particleCap(PROFILES.low)).toBeLessThan(particleCap(PROFILES.medium)); expect(particleCap(PROFILES.medium)).toBeLessThan(particleCap(PROFILES.high));
  });
  it('the pool refuses spawns beyond its budget and counts them', () => {
    const p = new ParticlePool(4); for (let i = 0; i < 10; i++) p.spawn({ kind: 'glow', x: 0, z: 0, life: 1, s0: 1, color: 0xffffff });
    expect(p.n).toBe(4); expect(p.dropped).toBe(6); p.clear(); expect(p.n).toBe(0);
    const d = new DebrisPool(2); for (let i = 0; i < 5; i++) d.spawn(0, 0, 0, 0, 1, 1, 0xffffff); expect(d.n).toBe(2); expect(d.dropped).toBe(3); d.dispose();
  });
  it('decodes what the simulation queues into the right effect', () => {
    expect(classifyImpact({ color: 0xc0b0a0, size: 14, life: 0.2 })).toBe('roidHit');
    expect(classifyImpact({ color: 0xb0a090, size: 80, life: 0.6 })).toBe('roidBreak');
    expect(classifyImpact({ color: 0xffc070, size: 200, life: 0.9 })).toBe('kill');
    expect(classifyImpact({ color: 0xffe0a0, size: 26, life: 0.25 })).toBe('pd');
    expect(classifyImpact({ color: 0xff3030, size: 14, life: 0.15 })).toBe('beamHit');
    expect(classifyImpact({ color: 0xff3030, size: 60, life: 0.25 })).toBe('missileHit');
    expect(classifyImpact({ color: 0xff3030, size: 16, life: 0.25 })).toBe('shipHit');
    expect(classifyImpact({ color: 1, size: 99, life: 1 })).toBe('generic');
  });
  it('asteroid cracks grow as hit points fall', () => { expect(crackOf(90, 10)).toBe(0); expect(crackOf(45, 10)).toBeCloseTo(0.5); expect(crackOf(-5, 10)).toBe(1); });
});

describe('jump and post', () => {
  it('charge-up, then tunnel, then an arrival flash that fades', () => {
    const early = jumpPhase(0.2, -1), mid = jumpPhase(0.6, -1), end = jumpPhase(1, -1);
    expect(early.charge).toBeGreaterThan(0); expect(early.tunnel).toBe(0); expect(mid.tunnel).toBeGreaterThan(0); expect(end.tunnel).toBe(1);
    const a0 = jumpPhase(1, 0), a1 = jumpPhase(1, 0.4), a2 = jumpPhase(1, 2);
    expect(a0.flash).toBe(1); expect(a1.flash).toBeLessThan(a0.flash); expect(a2.flash).toBe(0); expect(a2.tunnel).toBe(0);
    expect(jumpPhase(0, -1)).toEqual({ charge: 0, tunnel: 0, flash: 0 });
  });
  it('quality tiers: Low no post, Medium half-res bloom, High full bloom with SMAA', () => {
    expect(postPlan('low').composer).toBe(false);
    expect(postPlan('medium')).toMatchObject({ composer: true, bloomScale: 0.5, smaa: false });
    expect(postPlan('high')).toMatchObject({ composer: true, bloomScale: 1, smaa: true });
  });
  it('chromatic aberration is zero when idle and only appears on a hit pulse', () => { expect(chromaOffset(0)).toBe(0); expect(chromaOffset(1)).toBeGreaterThan(0); expect(chromaOffset(5)).toBe(chromaOffset(1)); });
  it('the bloom NaN guard (ISL-76) still splices into the installed library luminance shader', () => {
    const bloom = new BloomEffect({ mipmapBlur: true });
    expect(bloom.luminanceMaterial.fragmentShader).toContain(BLOOM_LUMINANCE_MARKER);
    expect(guardBloomInput(bloom)).toBe(true);
    expect(bloom.luminanceMaterial.fragmentShader).toContain(BLOOM_LUMINANCE_MARKER + 'texel=min(max(texel,vec4(0.0)),vec4(65504.0));');
  });
});
