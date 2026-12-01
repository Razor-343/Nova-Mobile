// ISL-18: GPU resource disposal across jumps, and service worker caching rules.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { newPlayer, P } from '../src/sim/game/state';
import { galaxy, systemDetail } from '../src/sim/game/galaxy';
import { claim, orderModule, touchBases } from '../src/sim/game/bases';
import { gameDay } from '../src/sim/clock';
import { World } from '../src/render/scene';
import { planetMesh } from '../src/render/meshes';
import { HULL_SETS } from '../src/render/materials';
import { disposeObject } from '../src/render/dispose';

// --- minimal DOM stubs: only what procedural textures need (no jsdom dependency) ---
const ctx2d = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : () => ({ addColorStop() { } }),
  set: () => true,
});
(globalThis as any).document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
(globalThis as any).window = { innerWidth: 800, innerHeight: 600, addEventListener() { }, devicePixelRatio: 1 };

/** A WebGLRenderer stand-in that mimics how three tracks GPU memory: upload on first render, free on 'dispose'. */
function fakeRenderer() {
  const live = { geometries: new Set<object>(), textures: new Set<object>(), materials: new Set<object>() };
  const upload = (set: Set<object>, r: THREE.EventDispatcher<{ dispose: {} }>) => {
    if (set.has(r)) return; set.add(r); r.addEventListener('dispose', () => set.delete(r));
  };
  return {
    live,
    info: { memory: { get geometries() { return live.geometries.size; }, get textures() { return live.textures.size; } }, programs: [], render: { calls: 0, triangles: 0 }, reset() { } },
    setPixelRatio() { }, setSize() { }, outputColorSpace: '', initTexture(t: THREE.Texture) { upload(live.textures, t); },
    render(scene: THREE.Scene) {
      scene.traverse(o => {
        const m = o as THREE.Mesh; if (m.geometry) upload(live.geometries, m.geometry);
        for (const mat of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) {
          upload(live.materials, mat); for (const v of Object.values(mat)) if (v instanceof THREE.Texture) upload(live.textures, v);
        }
      });
    },
  };
}

const sizes = (r: ReturnType<typeof fakeRenderer>) => [r.live.geometries.size, r.live.textures.size, r.live.materials.size];

describe('resource disposal', () => {
  beforeEach(() => { (globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } }; newPlayer('Tester', 0); });

  it('GPU resource counts return to baseline after 20 scripted jumps', () => {
    const r = fakeRenderer();
    const world = new World({} as HTMLCanvasElement, r as unknown as THREE.WebGLRenderer);
    const reachable = () => {
      const geo = new Set<object>(), tex = new Set<object>(), mat = new Set<object>();
      world['scene'].traverse(o => {
        const m = o as THREE.Mesh; if (m.geometry) geo.add(m.geometry);
        for (const x of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) { mat.add(x); for (const v of Object.values(x)) if (v instanceof THREE.Texture) tex.add(v); }
      });
      return { geo, tex, mat };
    };
    world.load(P.sys); world.render(0.016);
    const g = galaxy(); const baseline = world.gpuCounts();
    expect(baseline.geometries).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) {
      const from = P.sys; P.sys = g[from].links[i % g[from].links.length]; P.pos = null;
      world.load(P.sys, from); world.render(0.016);
      // Nothing uploaded for an earlier system may survive: live GPU objects are exactly those in the current scene.
      const live = reachable();
      expect(r.live.geometries.size, `geometries after jump ${i + 1}`).toBe(live.geo.size);
      // Faction hull and light materials are shared for the whole session (kept), so allow exactly those beyond the current scene's.
      expect(r.live.materials.size - live.mat.size, `materials after jump ${i + 1}`).toBeLessThanOrEqual(2 * Object.keys(HULL_SETS).length);
      expect(r.live.textures.size - live.tex.size, `textures after jump ${i + 1}`).toBeLessThanOrEqual(3 * Object.keys(HULL_SETS).length);
    }
    // Back at the starting system, texture count is back to baseline (geometry counts vary with random traffic).
    P.sys = 0; world.load(0, 1); world.render(0.016);
    expect(world.gpuCounts().textures).toBe(baseline.textures);
    expect(world.gpuCounts().disposed).toBeGreaterThan(0);
  });

  it('a player station appears when claimed in the system, rebuilds as modules change, and leaks no geometry (ISL-120)', () => {
    const r = fakeRenderer();
    const world = new World({} as HTMLCanvasElement, r as unknown as THREE.WebGLRenderer);
    const sys = galaxy().findIndex((s, i) => s.faction !== 'none' && systemDetail(i).bodies.some(b => b.kind === 'moon'));
    newPlayer('Tester', sys); P.credits = 1e7; P.pos = null;
    world.load(P.sys); world.render(0.016);
    const host = world.det.bodies.find(b => b.kind === 'moon')!;
    expect(claim(host, 'orbit').ok).toBe(true); const h = P.bases.list[0];
    const live = () => { const geo = new Set<object>(); world['scene'].traverse(o => { const m = o as THREE.Mesh; if (m.geometry) geo.add(m.geometry); }); return geo.size; };
    const mesh = () => { const i = world.det.bodies.findIndex(b => b.holding === h.id); return i >= 0 ? world.bodyMesh[i] : undefined; };
    world.update(1 / 60); world.render(0.016);
    const m0 = mesh()!; expect(m0, 'station mesh after the claim').toBeTruthy(); expect(m0.parent).toBe(world['scene']);
    const key0 = m0.userData.key as string; expect(key0).toMatch(/^beacon/);
    let prev = key0;
    for (const id of ['core', 'dock', 'storage', 'habitat'] as const) {
      expect(orderModule(h, id).ok, id).toBe(true);
      world.update(1 / 60); world.render(0.016);
      const m = mesh()!; expect(m, 'same group, rebuilt in place').toBe(m0); expect(m.userData.key).not.toBe(prev); prev = m.userData.key;
      expect(r.live.geometries.size, `geometries after ordering ${id}`).toBe(live());
    }
    // a raid knocks a built module out: the model changes again (lights out)
    h.modules[0].state = 'built'; h.modules[0].need = {}; touchBases(); world.render(0.016);
    h.modules[0].downUntil = gameDay() + 3; touchBases(); world.render(0.016);
    expect(mesh()!.userData.key).toMatch(/hub0\.1d/);
    expect(r.live.geometries.size).toBe(live());
  });

  it('planet shader textures (biome lookup) are freed with the planet and never shared', () => {
    const body: any = { id: 7777, sub: 'terran', kind: 'planet', radius: 100, seed: 5, ring: false, sites: [] };
    const a = planetMesh(body); const mat = (a.children[0] as THREE.Mesh).material as THREE.ShaderMaterial;
    const lut = mat.uniforms.uLut.value as THREE.Texture; const spy = vi.fn(); lut.addEventListener('dispose', spy);
    disposeObject(a); expect(spy).toHaveBeenCalled();
    const b = planetMesh(body); expect(((b.children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uLut.value).not.toBe(lut);
  });

  it('planet mesh exposes its spin target and animation handle', () => {
    const body: any = { id: 7778, sub: 'terran', kind: 'planet', radius: 100, seed: 5, ring: false, sites: [] };
    const g = planetMesh(body); expect(g.userData.spin).toBe(g.children[0]); expect(typeof g.userData.planet.tick).toBe('function');
  });
});

describe('service worker', () => {
  const src = readFileSync('public/sw.js', 'utf8');
  function boot(opts: { caches: Record<string, Map<string, any>>; fetch: (req: any) => Promise<any> }) {
    const handlers: Record<string, (e: any) => void> = {};
    const cacheApi = {
      keys: async () => Object.keys(opts.caches),
      delete: async (k: string) => delete opts.caches[k],
      open: async (k: string) => { const m = (opts.caches[k] ??= new Map()); return {
        put: async (req: any, res: any) => void m.set(req.url ?? req, res), addAll: async (urls: string[]) => { for (const u of urls) m.set(u, await opts.fetch({ url: u, method: 'GET' })); },
        match: async (u: string) => m.get(u), }; },
      match: async (req: any) => { for (const m of Object.values(opts.caches)) if (m.has(req.url ?? req)) return m.get(req.url ?? req); },
    };
    new Function('self', 'caches', 'fetch', 'Response', 'URL', src)({ addEventListener: (t: string, f: any) => { handlers[t] = f; }, skipWaiting() { }, clients: { claim: async () => { } }, location: { origin: 'https://x' } },
      cacheApi, opts.fetch, { error: () => 'ERR' }, URL);
    return handlers;
  }
  const res = (o: any) => ({ clone() { return o; }, ...o });

  it('never caches non-OK responses', async () => {
    const caches: Record<string, Map<string, any>> = {};
    const h = boot({ caches, fetch: async () => res({ ok: false, status: 500, type: 'basic' }) });
    let out: any; h.fetch({ request: { method: 'GET', url: 'https://x/a.js', mode: 'no-cors' }, respondWith: (p: any) => { out = p; } }); await out;
    await new Promise(r => setTimeout(r, 5));
    expect([...(caches['driftline-v2'] ?? new Map()).keys()]).toEqual([]);
  });
  it('precaches the shell at install and deletes old versioned caches on activate', async () => {
    const caches: Record<string, Map<string, any>> = { 'driftline-v1': new Map([['old', 1]]), 'other-app': new Map() };
    const html = '<script src="./assets/index-abc.js"></script><link href="./assets/index-abc.css">';
    const h = boot({ caches, fetch: async (r: any) => res({ ok: true, status: 200, type: 'basic', text: async () => html, url: r.url }) });
    let p: any; h.install({ waitUntil: (x: any) => { p = x; } }); await p;
    expect([...caches['driftline-v2'].keys()]).toEqual(expect.arrayContaining(['./', 'index.html', './assets/index-abc.js', './assets/index-abc.css']));
    h.activate({ waitUntil: (x: any) => { p = x; } }); await p;
    expect(Object.keys(caches).sort()).toEqual(['driftline-v2', 'other-app']);
  });
  it('serves from cache when offline', async () => {
    const caches: Record<string, Map<string, any>> = { 'driftline-v2': new Map([['https://x/a.js', 'CACHED']]) };
    const h = boot({ caches, fetch: async () => { throw new Error('offline'); } });
    let out: any; h.fetch({ request: { method: 'GET', url: 'https://x/a.js', mode: 'no-cors' }, respondWith: (p: any) => { out = p; } });
    expect(await out).toBe('CACHED');
  });
});
