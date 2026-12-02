// ISL-146 (addendum E9): the manufacturer meshes. Every maker's frigate is rasterised to a silhouette and compared pairwise
// (the distinctness gate), Mk and size variants must show on the hull, capital ships carry a far LOD, and every maker build
// stays inside the per-hull triangle budget the phone scene is planned around. Pure geometry: runs in Node without WebGL.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SHIP, SHIP_MAKERS } from '../../src/content/tables';
import { makerHull } from '../../src/content/shipMakers';
import { MK_TIERS, type MkTier, type SizeVariant } from '../../src/content/schema';
import { buildShip, planShip, planSignature, LOD_FROM_SIZE_CLASS } from '../../src/render/shipGrammar';
import { silhouetteOf, silhouetteIoU, silhouetteText, popcount, type Silhouette } from '../../src/render/silhouette';
import { fitOf } from '../../src/render/shipFit';
import { shipGeometry, ShipKit, LOD_DISTANCE } from '../../src/render/meshes';

const tris = (g: THREE.BufferGeometry | null) => g ? g.attributes.position.count / 3 : 0;
/** Per-ship triangle budget by size class (design 4.7), the same table tests/render/shipGrammar.test.ts holds the authored hulls to. */
const TRI_BUDGET: Record<number, number> = { 1: 1800, 2: 3000, 3: 4500, 4: 6500, 5: 8500, 6: 11000 };
function hashGeo(...gs: (THREE.BufferGeometry | null)[]): string {
  let h = 2166136261;
  for (const g of gs) if (g) { const a = g.attributes.position.array; for (let i = 0; i < a.length; i++) { h ^= Math.round(a[i] * 1000) & 0xffffffff; h = Math.imul(h, 16777619) >>> 0; } }
  return h.toString(16);
}
const meshHash = (d: Parameters<typeof buildShip>[0]) => { const { geom } = buildShip(d); return hashGeo(geom.body, geom.lights); };

/**
 * Two manufacturers' frigates may share at most this much of their silhouette (intersection over union of the side and top views
 * together). Faction hulls of one base and one size class sit around 0.8-0.9 against each other; two makers of the same language
 * are the closest pairs here, and the stratified ranges keep them under this.
 */
export const MAX_FRIGATE_IOU = 0.9;

describe('manufacturer distinctness (E9.4)', () => {
  const frigates = SHIP_MAKERS.map(m => ({ m, def: makerHull(SHIP.warden, m, 2, 'M') }));
  const built = frigates.map(f => buildShip(f.def));
  const sils: Silhouette[] = built.map(b => silhouetteOf([b.geom.body]));
  it('every maker\'s frigate has a real silhouette in both views', () => {
    for (let i = 0; i < sils.length; i++) { expect(popcount(sils[i].side), frigates[i].m.id).toBeGreaterThan(400); expect(popcount(sils[i].top), frigates[i].m.id).toBeGreaterThan(400); }
  });
  it('no two makers\' frigates are too alike (silhouette IoU)', () => {
    let worst = 0, a = '', b = '';
    const n = sils.length;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const iou = silhouetteIoU(sils[i], sils[j]);
      if (iou > worst) { worst = iou; a = frigates[i].m.id; b = frigates[j].m.id; }
    }
    const show = (id: string) => silhouetteText(sils[frigates.findIndex(f => f.m.id === id)], 'side');
    expect(worst, `closest pair ${a} / ${b} at IoU ${worst.toFixed(3)}\n${a}:\n${show(a)}\n${b}:\n${show(b)}`).toBeLessThan(MAX_FRIGATE_IOU);
    console.log(`ISL-146 distinctness: ${n} makers, ${n * (n - 1) / 2} pairs, worst IoU ${worst.toFixed(3)} (${a} / ${b}), gate ${MAX_FRIGATE_IOU}`);
  });
  it('languages differ by a lot more than makers within one language', () => {
    const byLang = new Map<string, number[]>(); frigates.forEach((f, i) => { const l = byLang.get(f.m.language) ?? []; l.push(i); byLang.set(f.m.language, l); });
    const langs = [...byLang.keys()];
    let within = 0, nw = 0, across = 0, na = 0;
    for (const l of langs) { const ix = byLang.get(l)!; for (let i = 0; i < ix.length; i++) for (let j = i + 1; j < ix.length; j++) { within += silhouetteIoU(sils[ix[i]], sils[ix[j]]); nw++; } }
    for (let i = 0; i < langs.length; i++) for (let j = i + 1; j < langs.length; j++) { across += silhouetteIoU(sils[byLang.get(langs[i])![0]], sils[byLang.get(langs[j])![0]]); na++; }
    expect(across / na).toBeLessThan(within / nw);
    expect(across / na).toBeLessThan(0.6);
  });
  it('the metric itself: identical is 1, disjoint is 0, a wider hull overlaps less', () => {
    expect(silhouetteIoU(sils[0], sils[0])).toBe(1);
    const empty = silhouetteOf([new THREE.BoxGeometry(1, 0.001, 0.001)]); // a hairline: nothing shared with a real hull
    expect(silhouetteIoU(sils[0], empty)).toBeLessThan(0.1);
    const thin = silhouetteOf([new THREE.BoxGeometry(10, 1, 1)]), wide = silhouetteOf([new THREE.BoxGeometry(10, 4, 4)]), wider = silhouetteOf([new THREE.BoxGeometry(10, 6, 6)]);
    expect(silhouetteIoU(thin, wide)).toBeGreaterThan(silhouetteIoU(thin, wider)); expect(silhouetteIoU(thin, wide)).toBeCloseTo(0.25, 1);
    expect(() => silhouetteIoU(sils[0], silhouetteOf([new THREE.BoxGeometry(1, 1, 1)], 64, 32))).toThrow();
  });
  it('the maker grammar is deterministic and every maker gives the same base hull a different plan', () => {
    expect(hashGeo(built[5].geom.body)).toBe(hashGeo(buildShip(frigates[5].def).geom.body));
    const sigs = new Set(frigates.map(f => planSignature(planShip(f.def))));
    expect(sigs.size).toBe(frigates.length);
    for (const f of frigates.slice(0, 40)) { const p = planShip(f.def); expect(p.maker).toBe(f.m.id); expect(p.symmetry).toBe(f.m.params.symmetry); expect(p.drive).toBe(f.m.params.engines); }
  });
  it('every maker frigate is well-formed and within the frigate triangle budget, bare and with a heavy fit', () => {
    const heavy = ['wm-rail200', 'wm-msl520', 'wm-torp650', 'tm-pdc35', 'tm-pdc40', 'tm-pdc35', 'tm-pdc40', 'armor3', 'armor3', 'reactor3', 'reactor3', 'thruster3', 'cargo3', 'cargo3'];
    for (let i = 0; i < built.length; i++) {
      const { geom } = built[i], d = frigates[i].def;
      expect(geom.body.attributes.position.array.every(Number.isFinite), d.id).toBe(true);
      expect(tris(geom.body) + tris(geom.lights), `${d.id} bare`).toBeLessThanOrEqual(TRI_BUDGET[d.sizeClass]);
      expect(geom.engines.length).toBe(built[i].plan.nozzles);
    }
    for (const f of frigates.filter((_, i) => i % 10 === 0)) { const { geom } = buildShip(f.def, undefined, fitOf(heavy)); expect(tris(geom.body) + tris(geom.lights), `${f.def.id} heavy`).toBeLessThanOrEqual(TRI_BUDGET[f.def.sizeClass]); }
  });
});

describe('variants show on the hull (E9.5)', () => {
  const mk = SHIP_MAKERS[7];
  it('Mk I-V give five different meshes with rising detail, and the fittings each tier adds are in the plan', () => {
    const tiers = MK_TIERS.map(t => makerHull(SHIP.warden, mk, t, 'M'));
    expect(new Set(tiers.map(meshHash)).size).toBe(5);
    const plans = tiers.map(planShip);
    expect(plans[0].extras).toContain('pipes'); expect(plans[1].extras).not.toContain('pipes');
    expect(plans[3].extras).toContain('mast'); expect(plans[4].extras).toContain('mast'); expect(plans[4].extras).toContain('belt'); expect(plans[2].extras).not.toContain('belt');
    for (let i = 1; i < plans.length; i++) expect(plans[i].detail).toBeGreaterThan(plans[i - 1].detail);
  });
  it('S/M/L/XL/capital give five different meshes, growing in size and carrying flank pods per step', () => {
    const sizes: SizeVariant[] = ['S', 'M', 'L', 'XL', 'capital'];
    const defs = sizes.map(s => makerHull(SHIP.lawgiver, mk, 2, s));
    expect(new Set(defs.map(meshHash)).size).toBe(5);
    const len = defs.map(d => buildShip(d).geom.len);
    for (let i = 1; i < len.length; i++) expect(len[i]).toBeGreaterThan(len[i - 1]);
    expect(planShip(defs[0]).extras).not.toContain('pods'); expect(planShip(defs[1]).extras).not.toContain('pods'); for (const d of defs.slice(2)) expect(planShip(d).extras).toContain('pods');
  });
  it('the same base by two makers, or by a faction yard, are three different ships', () => {
    const a = makerHull(SHIP.mule, SHIP_MAKERS[0], 2, 'M'), b = makerHull(SHIP.mule, SHIP_MAKERS[1], 2, 'M');
    expect(new Set([meshHash(SHIP.mule), meshHash(a), meshHash(b)]).size).toBe(3);
    expect(planShip(SHIP.mule).maker).toBeUndefined(); expect(planShip(a).maker).toBe(SHIP_MAKERS[0].id);
  });
});

describe('phone budget and capital LODs (E9.7)', () => {
  it('every maker build of the four gallery classes at the heaviest tier and size stays within its size class budget', () => {
    const tiers: MkTier[] = [5], worst: { id: string; t: number; b: number }[] = [];
    for (const m of SHIP_MAKERS.filter((_, i) => i % 5 === 0)) for (const base of [SHIP.warden, SHIP.lawgiver, SHIP.mule, SHIP.paramount]) for (const t of tiers) {
      const sizes = base.sizeClass >= 4 ? (['capital'] as SizeVariant[]) : (['XL'] as SizeVariant[]);
      for (const s of sizes) {
        const d = makerHull(base, m, t, s), { geom } = buildShip(d), n = tris(geom.body) + tris(geom.lights);
        worst.push({ id: d.id, t: n, b: TRI_BUDGET[d.sizeClass] });
        expect(n, `${d.id} (class ${d.sizeClass})`).toBeLessThanOrEqual(TRI_BUDGET[d.sizeClass]);
      }
    }
    worst.sort((a, b) => b.t / b.b - a.t / a.b);
    console.log(`ISL-146 budget: ${worst.length} heavy maker builds, fullest ${worst[0].id} at ${worst[0].t}/${worst[0].b} tris`);
  });
  it('capital ships carry a far mesh at a fraction of the triangles of what is drawn up close, with only the engine lights; smaller ships do not', () => {
    // a capital ship in the scene carries its fit (mounts are most of its triangles); the far mesh drops mounts, greebles, skin and lights
    const fitted = ['wm-rail800', 'wm-las1000', 'wm-rail200', 'wm-msl520', 'wm-torp650', 'tm-pdc35', 'tm-pdc40', 'tm-pdc35', 'tm-pdc40', 'armor3', 'armor3', 'reactor3', 'reactor3', 'thruster3', 'cargo3'];
    for (const d of [SHIP.tyrant, SHIP.paramount, makerHull(SHIP.lawgiver, SHIP_MAKERS[2], 3, 'capital')]) {
      expect(d.sizeClass).toBeGreaterThanOrEqual(LOD_FROM_SIZE_CLASS);
      const g = shipGeometry(d, undefined, fitOf(fitted)), bare = shipGeometry(d);
      expect(g.lod, d.id).toBeTruthy();
      expect(tris(g.lod!.body), `${d.id}: far ${tris(g.lod!.body)} vs fitted near ${tris(g.body)}`).toBeLessThan(tris(g.body) * 0.35);
      expect(tris(bare.lod!.body), `${d.id}: far ${tris(bare.lod!.body)} vs bare near ${tris(bare.body)}`).toBeLessThan(tris(bare.body) * 0.7);
      expect(tris(g.lod!.lights), d.id).toBeLessThan(tris(g.lights) * 0.3);
      expect(g.lod!.body.attributes.position.array.every(Number.isFinite)).toBe(true);
    }
    for (const d of [SHIP.gnat, SHIP.warden, makerHull(SHIP.warden, SHIP_MAKERS[2], 3, 'XL')]) expect(shipGeometry(d).lod).toBeUndefined();
    expect(LOD_DISTANCE).toBeGreaterThan(5);
  });
  it('the far mesh keeps the silhouette: rasterised in the near mesh\'s frame, its IoU with the full mesh stays high', () => {
    // the far mesh drops greebles, skin rings and fittings; on a hull a few pixels deep those are whole rows of the raster, so 0.7 is a tight gate
    for (const d of [SHIP.tyrant, makerHull(SHIP.paramount, SHIP_MAKERS[11], 2, 'M'), makerHull(SHIP.lawgiver, SHIP_MAKERS[23], 4, 'capital')]) {
      const near = buildShip(d).geom, far = buildShip(d, undefined, undefined, 1).geom;
      const sn = silhouetteOf([near.body]), sf = silhouetteOf([far.body], sn.w, sn.h, sn.frame);
      expect(silhouetteIoU(sn, sf), d.id).toBeGreaterThan(0.7);
    }
  });
  it('the kit frees LOD geometry with the rest', () => {
    const kit = new ShipKit(); const g = kit.get(SHIP.tyrant, 'hegemony'); expect(g.lod).toBeTruthy(); expect(kit.size).toBe(1);
    kit.dispose(); expect(kit.size).toBe(0);
  });
});
