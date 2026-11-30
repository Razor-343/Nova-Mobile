// ISL-53: the seeded ship part grammar and station generator. Pure geometry, so it runs in Node without WebGL.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SHIPS, SHIP, FACTIONS } from '../../src/content/tables';
import { hullVariant, VARIANT_KINDS } from '../../src/content/generators';
import { buildShip, planShip, planSignature } from '../../src/render/shipGrammar';
import { fitOf, fitKey } from '../../src/render/shipFit';
import { FACTION_STYLES, resolveStyle, missingStyles } from '../../src/render/factionStyle';
import { stationGeometry, STATION_KINDS } from '../../src/render/stationGen';
import { ShipKit } from '../../src/render/meshes';

const bases = SHIPS.filter(s => !s.variantOf);
const tris = (g: THREE.BufferGeometry | null) => g ? g.attributes.position.count / 3 : 0;
const shipTris = (d: typeof SHIPS[number], mods?: string[]) => { const { geom } = buildShip(d, undefined, fitOf(mods)); return tris(geom.body) + tris(geom.lights); };
/** FNV-1a over the quantised vertex positions of every attribute-bearing geometry. */
function hashGeo(...gs: (THREE.BufferGeometry | null)[]): string {
  let h = 2166136261;
  for (const g of gs) if (g) { const a = g.attributes.position.array; for (let i = 0; i < a.length; i++) { h ^= Math.round(a[i] * 1000) & 0xffffffff; h = Math.imul(h, 16777619) >>> 0; } }
  return h.toString(16);
}
const meshHash = (d: typeof SHIPS[number], mods?: string[], faction?: string) => { const { geom } = buildShip(d, faction, fitOf(mods)); return hashGeo(geom.body, geom.lights); };

/** Per-ship triangle budget by size class (design 4.7: the whole scene stays within 150 draw calls; ships are two draws each). */
const TRI_BUDGET: Record<number, number> = { 1: 1800, 2: 3000, 3: 4500, 4: 6500, 5: 8500, 6: 11000 };

describe('structural signatures', () => {
  it('covers a real fleet of authored hulls', () => { expect(bases.length).toBeGreaterThanOrEqual(120); });
  it('no two base hulls of one size class share a signature', () => {
    for (let sc = 1; sc <= 6; sc++) {
      const seen = new Map<string, string>();
      for (const d of bases.filter(s => s.sizeClass === sc)) {
        const sig = planSignature(planShip(d));
        expect(seen.get(sig), `${d.id} duplicates ${seen.get(sig)} (size class ${sc})`).toBeUndefined();
        seen.set(sig, d.id);
      }
    }
  });
  it('signatures include a part set and proportions, and differ in structure across roles', () => {
    const sig = planSignature(planShip(SHIP.brimstone)), sig2 = planSignature(planShip(SHIP.tyrant));
    expect(sig).toMatch(/tanks/); expect(sig).toMatch(/b\d+d\d+t\d+/);
    expect(sig).not.toBe(sig2);
    expect(planShip(SHIP.paramount).extras).toContain('hangar'); // carriers show a hangar bay
    expect(planShip(SHIP.stormfront).extras).toContain('cells'); // the arsenal ship shows missile cells
    expect(planShip(SHIP.tyrant).radiators).toBeGreaterThan(0);
  });
  it('drive cluster grows with size class and every nozzle has an engine anchor', () => {
    for (const d of bases) { const { geom, plan } = buildShip(d); expect(geom.engines.length).toBe(plan.nozzles); }
    expect(planShip(SHIP.tyrant).nozzles).toBeGreaterThan(planShip(SHIP.gnat).nozzles);
  });
});

describe('determinism', () => {
  it('same seed, same mesh', () => {
    for (const id of ['gnat', 'tribune', 'tyrant', 'brimstone', 'hearthwheel', 'bonebreaker']) {
      expect(meshHash(SHIP[id])).toBe(meshHash(SHIP[id]));
      expect(meshHash(SHIP[id], ['wm-ac30', 'armor1'])).toBe(meshHash(SHIP[id], ['wm-ac30', 'armor1']));
    }
  });
  it('different hulls, factions and fits give different meshes', () => {
    const hashes = new Set(bases.map(d => meshHash(d)));
    expect(hashes.size).toBe(bases.length);
    expect(meshHash(SHIP.mule, [], 'hegemony')).not.toBe(meshHash(SHIP.mule, [], 'drift'));
    expect(meshHash(SHIP.halberd, ['wm-ac30'])).not.toBe(meshHash(SHIP.halberd, []));
  });
  it('is well-formed: finite positions, normals and UVs, lights only where intended', () => {
    for (const d of bases) {
      const { geom } = buildShip(d);
      for (const g of [geom.body, geom.lights]) if (g) for (const name of ['position', 'normal']) expect(g.attributes[name].array.every(Number.isFinite), `${d.id} ${name}`).toBe(true);
      expect(geom.body.attributes.uv).toBeTruthy(); expect(geom.body.attributes.color).toBeTruthy();
    }
  });
});

describe('budgets', () => {
  it('every base hull stays within its size class triangle budget, with a heavy fit on top', () => {
    const heavy = ['wm-rail800', 'wm-las1000', 'wm-rail200', 'wm-msl520', 'wm-torp650', 'wm-rkt300', 'tm-pdc35', 'tm-pdc40', 'tm-pdc35', 'tm-pdc40', 'armor3', 'armor3', 'armor3', 'reactor3', 'reactor3', 'reactor3', 'reactor3', 'thruster3', 'thruster3', 'cargo3', 'cargo3', 'cargo3'];
    let worst = 0;
    for (const d of bases) { const t = shipTris(d, heavy); worst = Math.max(worst, t / TRI_BUDGET[d.sizeClass]); expect(t, `${d.id} (class ${d.sizeClass})`).toBeLessThanOrEqual(TRI_BUDGET[d.sizeClass]); }
    expect(worst).toBeLessThanOrEqual(1);
  });
  it('a ship is two meshes (hull, lights): one draw call per material', () => {
    for (const d of [SHIP.gnat, SHIP.tyrant]) { const { geom } = buildShip(d); expect(geom.body).toBeTruthy(); expect(geom.lights).toBeTruthy(); }
  });
});

describe('the ship shows what it carries', () => {
  it('fitted weapons add geometry at the right mount size', () => {
    const bare = shipTris(SHIP.tribune), small = shipTris(SHIP.tribune, ['tm-pdc25']), big = shipTris(SHIP.tribune, ['wm-rail200']);
    expect(small).toBeGreaterThan(bare); expect(big).toBeGreaterThan(bare);
    const ext = (mods: string[]) => { const { geom } = buildShip(SHIP.tribune, undefined, fitOf(mods)); geom.body.computeBoundingBox(); return geom.body.boundingBox!.getSize(new THREE.Vector3()).x; };
    expect(ext(['wm-las1000'])).toBeGreaterThanOrEqual(ext(['wm-pdc127']));
  });
  it('turret and fixed mounts, armour, drive and cargo modules all change the mesh', () => {
    const h = (m: string[]) => meshHash(SHIP.bulwark, m);
    const all = new Set([h([]), h(['wm-ac40']), h(['tm-pdc25']), h(['armor1']), h(['thruster1']), h(['cargo1']), h(['reactor2', 'reactor2']), h(['scanner1'])]);
    expect(all.size).toBe(8);
  });
  it('hull variants show their swaps on the same base design', () => {
    const base = SHIP.sentinel;
    const hashes = new Set<string>([meshHash(base)]);
    for (const kind of VARIANT_KINDS) { const v = hullVariant(base, kind, 1); hashes.add(meshHash(v)); expect(planSignature(planShip(v))).toBe(planSignature(planShip(base))); }
    expect(hashes.size).toBe(1 + VARIANT_KINDS.length);
  });
  it('the fit key is stable and ignores unknown ids', () => { expect(fitKey(fitOf(['nope']))).toBe(fitKey(fitOf([]))); expect(fitKey(fitOf(['wm-ac30', 'armor1']))).toBe(fitKey(fitOf(['wm-ac30', 'armor1']))); });
  it('the kit caches by hull, faction and fit and frees everything on dispose', () => {
    const kit = new ShipKit(); const a = kit.get(SHIP.gnat, 'concord'), b = kit.get(SHIP.gnat, 'concord'), c = kit.get(SHIP.gnat, 'concord', ['wm-ac30']);
    expect(a).toBe(b); expect(c).not.toBe(a); expect(kit.size).toBe(2); kit.dispose(); expect(kit.size).toBe(0);
  });
});

describe('faction design language', () => {
  it('every major faction has a style, and minor groups resolve to a parent culture with a twist', () => {
    expect(missingStyles(FACTIONS.filter(f => !f.minor).map(f => f.id))).toEqual([]);
    const m = resolveStyle('m12-0-guild'); expect(Object.keys(FACTION_STYLES)).toContain(m.parent); expect(m.twist).toBeGreaterThan(0); expect(resolveStyle('concord').twist).toBe(0);
    for (const id of ['m3-1-cartel', 'm4-2-cult']) { const r = resolveStyle(id); expect(r.parent).toBeTruthy(); }
  });
  it('different factions give the same hull a different design', () => {
    const sigs = new Set(['concord', 'hegemony', 'combine', 'drift', 'redwake', 'ashen'].map(f => planSignature(planShip(SHIP.mule, f))));
    expect(sigs.size).toBeGreaterThanOrEqual(4);
  });
  it('a hull keeps its own faction style wherever it flies', () => { expect(planSignature(planShip(SHIP.talon, 'drift'))).toBe(planSignature(planShip(SHIP.talon))); });
});

describe('station generator', () => {
  it('is deterministic per (type, faction, seed)', () => {
    for (const t of STATION_KINDS) {
      const a = stationGeometry(t, 'concord', 130, 7), b = stationGeometry(t, 'concord', 130, 7);
      expect(hashGeo(a.body, a.lights)).toBe(hashGeo(b.body, b.lights));
    }
  });
  it('every type has its own structure, and faction and seed vary it', () => {
    const tags = new Set(STATION_KINDS.map(t => stationGeometry(t, 'independent', 130, 1).tags.join(',')));
    expect(tags.size).toBe(STATION_KINDS.length);
    const h = (t: string, f: string, s: number) => { const g = stationGeometry(t, f, 130, s); return hashGeo(g.body, g.lights); };
    expect(h('tradehub', 'concord', 1)).not.toBe(h('tradehub', 'hegemony', 1));
    expect(new Set([1, 2, 3, 4, 5, 6].map(s => h('tradehub', 'concord', s))).size).toBeGreaterThan(1);
  });
  it('stays within the triangle budget and is finite', () => {
    for (const t of STATION_KINDS) for (const f of ['concord', 'redwake', 'korvane']) {
      const g = stationGeometry(t, f, 130, 3); expect(tris(g.body) + tris(g.lights), `${t}/${f}`).toBeLessThanOrEqual(9000);
      for (const v of g.body.attributes.position.array) expect(Number.isFinite(v)).toBe(true);
    }
  });
});
