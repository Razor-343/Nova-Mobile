// Galaxy sizes at mobile budgets (ISL-58, Addendum A1/B4, design 11.1). Emulation: Chromium, the perf/ "android-mid" profile
// (412x915 @2.625, 4x CPU throttle, touch UA) on software WebGL. Absolute frame rates are therefore a regression reference, not a
// phone result; the CPU times (new game, map open, jump) are the portable numbers. Run with `npx playwright test galaxy-scale`.
import { test, expect, type Page, type CDPSession } from '@playwright/test';

const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 6a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
// One-off local check that the leak gate still bites (ISL-218): LEAK_CHECK=1 retains a 40 KB geometry per jump (dispose disabled), re-attaches them to every sampled scene and renders so they are uploaded.
const LEAK_CHECK = !!process.env.LEAK_CHECK;
const SIZES = [180, 10000, 100000, 1000000] as const;
const LABEL: Record<number, string> = { 180: 'Cluster 180', 10000: 'Galaxy 10,000', 100000: 'Expanse 100,000', 1000000: 'Milky Way 1,000,000' };

async function heapMB(cdp: CDPSession): Promise<number> {
  await cdp.send('HeapProfiler.collectGarbage');
  const m = await cdp.send('Performance.getMetrics'); return m.metrics.find(x => x.name === 'JSHeapUsedSize')!.value / 1048576;
}
async function frames(page: Page, ms: number) {
  return page.evaluate(ms => new Promise<{ mean: number; p95: number; worst: number; n: number }>(res => {
    const d: number[] = []; let last = performance.now(); const end = last + ms;
    const f = (t: number) => { d.push(t - last); last = t; if (t < end) requestAnimationFrame(f); else { d.shift(); d.sort((a, b) => a - b); res({ mean: d.reduce((a, b) => a + b, 0) / d.length, p95: d[Math.floor(d.length * 0.95)], worst: d[d.length - 1], n: d.length }); } };
    requestAnimationFrame(f);
  }), ms);
}

/**
 * Frame-time sample for the leak gate (ISL-181). A fixed 3 s window is not a sample: on software GL one frame can take 0.5-2 s, so the
 * window held 3-6 frames and its p95 was whatever the single worst frame was (967-1933 ms on every branch, leak or not). This waits, bounded
 * by `settleMs`, until the frame time is stable (the median of the last 8 frames within 25% of the 8 before, so the scene build's
 * shader compile / GPU backlog has drained), then collects a fixed number of frames and reports their p95. `settled` says whether the
 * condition was met; the caller asserts both the frame count and `settled`, so a runner too slow to render them fails loudly instead of skipping the gate.
 */
const STEADY_FRAMES = 40, STEADY_SETTLE_MS = 20_000, STEADY_MAX_MS = 90_000;
async function steadyFrames(page: Page) {
  return page.evaluate(({ frames, settleMs, maxMs }) => new Promise<{ mean: number; p95: number; worst: number; n: number; settled: boolean; settleMs: number }>(res => {
    const W = 8, recent: number[] = [], d: number[] = []; const t0 = performance.now(); let last = t0, settling = true, settled = false, settleAt = 0;
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
    const f = (t: number) => {
      const dt = t - last; last = t;
      if (settling) {
        recent.push(dt); if (recent.length > 2 * W) recent.shift();
        settled = recent.length === 2 * W && Math.abs(med(recent.slice(W)) / med(recent.slice(0, W)) - 1) <= 0.25;
        if (settled || t - t0 >= settleMs) { settling = false; settleAt = t - t0; }
      } else d.push(dt);
      if ((!settling && d.length >= frames) || t - t0 >= maxMs) {
        const s = [...d].sort((x, y) => x - y);
        return res({ mean: d.length ? mean(d) : 0, p95: s.length ? s[Math.floor(s.length * 0.95)] : 0, worst: s[s.length - 1] ?? 0, n: d.length, settled, settleMs: settleAt });
      }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }), { frames: STEADY_FRAMES, settleMs: STEADY_SETTLE_MS, maxMs: STEADY_MAX_MS });
}

/**
 * Matched framing for the size gate (ISL-77, Technical Director ruling): the opening views differ in content (the 10k home world fills
 * about half the screen, the 180 one shows its limb), and software GL pays per covered pixel. Both sizes are therefore also measured
 * from the same pose relative to their home world (the trade hub's parent): MATCH_K radii from its centre, the world straight
 * up-screen, so the disc's angular size and place on screen are the same at both sizes. The opening view is still logged.
 */
const MATCH_K = 2;
const poseAtHomeWorld = (page: Page) => page.evaluate(k => {
  const w = (window as any).__game.world, pl = w.player, bs = w.det.bodies as any[];
  const hub = bs.find(b => b.sub === 'tradehub'); let b = hub && bs[hub.parent];
  if (!b || (b.kind !== 'planet' && b.kind !== 'moon')) b = bs.filter(x => x.kind === 'planet').sort((x, y) => y.radius - x.radius)[0];
  pl.x = b.x; pl.z = b.z + b.radius * k; pl.vx = 0; pl.vz = 0;
  return { id: b.id as string, sub: b.sub as string, radius: Math.round(b.radius) };
}, MATCH_K);
/** Waits until the camera's height stops easing (they step on capped render dt, so this counts frames, not ms). */
const cameraSettled = async (page: Page) => { await page.evaluate(() => { delete (window as any).__camPrev; }); await page.waitForFunction(() => {
  const w = (window as any).__game.world, g = window as any, s = [w.camHNow as number], p = g.__camPrev as number[] | undefined;
  g.__camPrev = s; g.__camN = p ? (g.__camN ?? 0) + 1 : 0;
  const still = !!p && Math.abs(s[0] - p[0]) <= s[0] * 0.002;
  if (!still) g.__camN = 0;
  return g.__camN >= 10;
}, undefined, { polling: 'raf', timeout: 180_000 }); };
/** Fraction of the screen covered by the largest sphere (star, planet, moon), by casting a ray grid from the live camera. */
const largestCoverage = (page: Page) => page.evaluate(() => {
  const w = (window as any).__game.world, cam = w.camera, o = cam.position, bs = w.det.bodies as any[];
  const GX = 40, GY = 88, hits = new Array(bs.length).fill(0);
  for (let i = 0; i < GX; i++) for (let j = 0; j < GY; j++) {
    const v = o.clone().set((i + 0.5) / GX * 2 - 1, (j + 0.5) / GY * 2 - 1, 0.5).unproject(cam).sub(o).normalize();
    let best = Infinity, bi = -1;
    bs.forEach((b, k) => {
      if (b.kind !== 'star' && b.kind !== 'planet' && b.kind !== 'moon') return;
      const cx = b.x - o.x, cy = w.bodyY(b) - o.y, cz = b.z - o.z, t = cx * v.x + cy * v.y + cz * v.z, d2 = cx * cx + cy * cy + cz * cz - t * t;
      if (d2 > b.radius * b.radius) return;
      const th = t - Math.sqrt(b.radius * b.radius - d2); if (th > 0 && th < best) { best = th; bi = k; }
    });
    if (bi >= 0) hits[bi]++;
  }
  let m = -1; hits.forEach((h, k) => { if (m < 0 || h > hits[m]) m = k; });
  return { frac: Math.round(hits[m] / (GX * GY) * 1000) / 1000, body: hits[m] ? bs[m].id as string : null };
});

/**
 * What the renderer is drawing at a sample: the ships in the arena, the last frame's draw calls and triangles, live particles, and the
 * GPU object counts. Logged beside both matched samples so a frame-time difference can be read against the scene's content: the arena
 * re-rolls its ambient traffic from a clock-seeded RNG on every load, so the before and after scenes are the same system, not the same ships.
 */
const sceneAt = (page: Page) => page.evaluate(() => {
  const w = (window as any).__game.world, c = w.gpuCounts();
  return { ships: w.arena.ships.length as number, calls: w.stats.calls as number, triangles: w.stats.triangles as number, particles: (w.arena.fx?.length ?? 0) as number, geometries: c.geometries as number, textures: c.textures as number, programs: c.programs as number };
});
/**
 * The pre-soak matched sample is taken about 8 s after the system loads: an 800 ms pause, the 3 s opening-view sample, two camera settles.
 * The post-soak sample must follow the same schedule, because the first seconds after a load are not idle: the arena's first ambient
 * spawn fires 4 s after load (a ship mesh built and uploaded in-frame, plus its arrival flash), the camera height is still easing, and
 * the renderer is still warming shaders and buffers for the fresh scene. A sample taken 2 s after the load catches all of that inside its
 * window and the earlier one none of it, which the soak gate then reads as degradation.
 */
const SETTLE_AFTER_LOAD_MS = 800;
let base180 = 6000; let matched180 = { p95: 0, n: 0 }; let cover180 = 0;
/** 200 jumps (~50 h) warm the caches up; the second 200 must run flat. */
const JUMPS = 400;
const GPU_BUDGET_MB = 150; // design 11.1, Low/Medium
for (const size of SIZES) {
  test(`mobile profile: ${size}-system galaxy, new game, map, soak`, async ({ browser }, info) => {
    test.setTimeout(900_000);
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: UA });
    const page = await ctx.newPage(); const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable'); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.goto(process.env.PW_BASE ?? 'http://localhost:5191/');
    await page.getByRole('button', { name: LABEL[size] }).click();
    const heap0 = await heapMB(cdp);
    // New game: from the tap to the first frame of the world (generation, home system, scene build).
    const t0 = Date.now();
    await page.getByText('Skip tutorial').click();
    await page.waitForFunction(() => (window as any).__game?.world, undefined, { timeout: 60_000 });
    await page.waitForSelector('#i-sp', { state: 'attached' });
    const newGameMs = Date.now() - t0;
    await page.waitForTimeout(SETTLE_AFTER_LOAD_MS);
    const heapPlay = await heapMB(cdp);
    const idle = await frames(page, 3000); await cameraSettled(page); const openCover = await largestCoverage(page);
    const home = await poseAtHomeWorld(page); await cameraSettled(page);
    const cover = await largestCoverage(page); const matched = await frames(page, 3000); const matchedScene = await sceneAt(page);
    const idleBase = await steadyFrames(page); // the leak gate's baseline: matched pose, scene settled, fixed frame count
    if (size === 180) { matched180 = matched; cover180 = cover.frac; }

    // Map open: a click on the radial's map button to the first drawn frame (synchronous in the handler).
    await page.locator('#menu-btn').click(); await page.waitForTimeout(350);
    const mapMs = await page.evaluate(() => { const b = document.querySelector('[data-h="galaxy"]') as HTMLElement; const t = performance.now(); b.click(); return performance.now() - t; });
    await expect(page.locator('#gmap')).toBeVisible();
    // Zoom through every level of detail with the wheel, timing each redraw.
    const zoom = await page.evaluate(async () => {
      const c = document.getElementById('gmap')!; const times: Record<string, number[]> = {};
      const ev = (dy: number) => c.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, cancelable: true }));
      const run = (name: string, dy: number, n: number) => { times[name] = []; for (let i = 0; i < n; i++) { const t = performance.now(); ev(dy); times[name].push(performance.now() - t); } };
      run('zoomOut', 1, 40); run('zoomIn', -1, 40);
      const all = Object.values(times).flat().sort((a, b) => a - b);
      return { wheelMeanMs: all.reduce((a, b) => a + b, 0) / all.length, wheelP95Ms: all[Math.floor(all.length * 0.95)], wheelMaxMs: all[all.length - 1] };
    });
    await page.screenshot({ path: info.outputPath(`map-${size}.png`) });
    await page.evaluate(() => { const b = document.querySelector('footer .big') as HTMLElement | null; b?.click(); });

    // Soak: 200 jumps along real routes, across sectors (a 180 galaxy just walks its lanes), about 50 hours of play: a day passes every
    // 4th jump and the world ticks, so far-sector war runs too. Every jump generates its system and updates P; every 10th also loads
    // and renders the scene (20 real scene builds). Loading all 200 is not possible on this runner: software GL builds a scene in
    // seconds even at 180 systems, so the cost there is the renderer, not the galaxy. Batches of 50 keep each evaluate short.
    const heapBefore = await heapMB(cdp);
    const homeSys = await page.evaluate(() => (window as any).__game.P().sys as number);
    // routeFull resolves a whole route in one go: only a test does that (the game plots far routes in slices)
    const plan = await page.evaluate(JUMPS => {
      const g = (window as any).__game; const n = g.galaxy().length; const P = g.P();
      // real-shaped galaxies number sectors by grid cell, so some ids hold no system: aim at the nearest system at or below each point
      const live = (i: number) => { let k = i; while (k > 0 && !g.galaxy()[k]) k -= 100; while (k < n && !g.galaxy()[k]) k++; return k; };
      const targets = [live(n - 1), live(0), live(Math.floor(n / 2)), live(1)]; const path: number[] = []; let at = P.sys;
      for (let k = 0; path.length < JUMPS; k++) { const r = g.routeFull(at, targets[k % targets.length]); path.push(...r); if (r.length) at = r[r.length - 1]; }
      return path.slice(0, JUMPS);
    }, JUMPS);
    expect(plan.length, `a ${JUMPS}-jump route plan`).toBe(JUMPS);
    // Plotting a crossing of the whole galaxy (ISL-117): the game plots far routes in slices of at most a fixed number of system expansions,
    // one slice per frame, so no single call may exceed the ISL-58 jump-time budget (1.5 s here, at 4x CPU throttle). Time to the first
    // call, the slowest slice and the whole plot (what the player waits for before the autopilot can start) are recorded for the PERF line.
    const plot = size >= 10000 ? await page.evaluate(() => {
      const g = (window as any).__game; const n = g.galaxy().length; const P = g.P();
      const live = (i: number) => { let k = i; while (k > 0 && !g.galaxy()[k]) k -= 100; while (k < n && !g.galaxy()[k]) k++; return k; };
      const from = P.sys as number, to = live(n - 1); const t0 = performance.now(); const p = g.plotRoute(from, to); const first = performance.now() - t0;
      let slowest = first, calls = 1, nodes = p.lastExpanded; while (p.plotting) { const t = performance.now(); g.extendRoute(p); slowest = Math.max(slowest, performance.now() - t); calls++; nodes = Math.max(nodes, p.lastExpanded); }
      return { jumps: p.path.length, firstCallMs: first, slowestCallMs: slowest, totalMs: performance.now() - t0, calls, largestCallNodes: nodes };
    }) : null;
    // Each sample's GPU estimate is taken in the home system, loaded fresh for the sample (`gpuMB`, gated), beside the estimate of the
    // scene the block ended in (`routeGpuMB`, logged and counted against the budget only). `estimateGpuBytes` sums what is in the
    // scene graph, so in the route's scene it measures the system the block happened to end in: its bodies and the ambient faction
    // mix move the figure by 2-3 MB between samples on every branch (see the PERF rows of any run), which is the whole gate margin.
    // Loading the same system for every sample makes the samples alike, so growth means objects accumulating across loads.
    const rendererGeos: number[] = []; // renderer.info.memory.geometries at each sample: live GPU geometries as three.js counts them, independent of the scene estimate
    const samples: { jump: number; heapMB: number; gpuMB: number; gpuGeoMB: number; gpuTexMB: number; ships: number; routeGpuMB: number; routeShips: number }[] = [];
    let worstSimMs = 0, worstLoadMs = 0, simMs = 0, heapPeak = heapBefore, loads = 0;
    for (let i = 0; i < plan.length; i += 25) {
      const r = await page.evaluate(({ hops, from, leak }) => {
        const g = (window as any).__game; const P = g.P(); const w = g.world; (window as any).__leaked ??= []; let sim = 0, load = 0, total = 0, loads = 0;
        hops.forEach((hop: number, k: number) => {
          const t = performance.now(); const prev = P.sys; P.sys = hop; P.pos = null; if (!P.visited.includes(hop)) P.visited.push(hop);
          g.systemDetail(hop); if ((from + k) % 4 === 3) { P.day++; g.syncWorld(); }
          if (leak) { const G = w.dust.geometry.constructor, A = w.dust.geometry.attributes.position.constructor; const lg = new G(); lg.setAttribute('position', new A(new Float32Array(10000), 3)); lg.dispose = () => {}; (window as any).__leaked.push(lg); } // LEAK_CHECK: 40 KB retained per jump; dispose is a no-op, so scene loads cannot free it
          const t1 = performance.now(); sim = Math.max(sim, t1 - t); total += t1 - t;
          if ((from + k) % 10 === 9) { w.load(P.sys, prev); w.render(0.016); load = Math.max(load, performance.now() - t1); loads++; }
        });
        return { sim, load, total, loads };
      }, { hops: plan.slice(i, i + 25), from: i, leak: LEAK_CHECK });
      worstSimMs = Math.max(worstSimMs, r.sim); worstLoadMs = Math.max(worstLoadMs, r.load); simMs += r.total; loads += r.loads;
      // The route's scene first, then the home system (the same load the post-soak sample uses); the heap is read after that load too,
      // so every sample sees the same scene. The next block's first hop sets P.sys again, so the route is unaffected.
      const gb = await page.evaluate(({ home, leakGeos }) => {
        const g = (window as any).__game, w = g.world, P = g.P(); const route = w.gpuBytes(), routeShips = w.arena.ships.length as number;
        const prev = P.sys, clock = P.clock; P.sys = home; P.pos = null; g.systemDetail(home);
        // The arena seeds its ambient traffic from the sim clock, which advances with the soak: pinned here, every sample loads the same home scene.
        P.clock = 0; w.load(home, prev); P.clock = clock; w.render(0.016);
        if (leakGeos) for (const lg of (window as any).__leaked) w.scene.add(new w.dust.constructor(lg, w.dust.material)); // LEAK_CHECK: the retained geometries re-attach to every scene
        if (leakGeos) w.render(0.016); // LEAK_CHECK: uploads the newly attached geometries (three.js uploads on first draw)
        const rendererGeos = w.renderer.info.memory.geometries as number;
        return { route, routeShips, home: w.gpuBytes(), ships: w.arena.ships.length as number, rendererGeos };
      }, { home: homeSys, leakGeos: LEAK_CHECK });
      rendererGeos.push(gb.rendererGeos);
      const heap = await heapMB(cdp); heapPeak = Math.max(heapPeak, heap);
      const mb = (b: number) => Math.round(b / 1048576 * 10) / 10;
      // the ambient ship count is logged with each estimate: the arena re-rolls its traffic on every load (clock-seeded), so it is the one part of the home scene that can differ between samples
      samples.push({ jump: i + 25, heapMB: Math.round(heap * 10) / 10, gpuMB: mb(gb.home.total), gpuGeoMB: mb(gb.home.geometry), gpuTexMB: mb(gb.home.texture), ships: gb.ships, routeGpuMB: mb(gb.route.total), routeShips: gb.routeShips });
    }
    const soak = await page.evaluate(() => { const g = (window as any).__game; return { sectors: g.generatedSectors(), day: g.P().day, saveBytes: JSON.stringify(g.P()).length }; });
    Object.assign(soak, { jumps: plan.length, sceneLoads: loads, simMsTotal: simMs, worstSimJumpMs: worstSimMs, worstSceneLoadMs: worstLoadMs, heapPeak });
    const heapAfter = await heapMB(cdp);
    // The soak ends in whatever system its route finished in, which can be a planet-filled software-GL scene far dearer than the home
    // system the first sample saw. Return to the home system first so the before/after comparison measures leaks, not the scene.
    // The sample is taken at the matched home-world pose with the camera settled, like the pre-soak `matched` sample it is gated against
    // (ISL-77 ruling): the opening view and a fresh load's camera lean differ in covered pixels, which software GL pays for per frame.
    // It also follows the pre-soak schedule after the load (SETTLE_AFTER_LOAD_MS, a 3 s opening-view sample, two settles), so the first
    // ambient spawn and the fresh scene's warm-up fall before the window at both ends, as they did before the soak.
    await page.evaluate(home => { const g = (window as any).__game; const P = g.P(); const prev = P.sys; P.sys = home; P.pos = null; g.systemDetail(home); g.world.load(home, prev); g.world.render(0.016); }, homeSys);
    // The 20 scene loads above queued their GPU work faster than software GL drains it. A 1x1 readPixels blocks until the GPU process has
    // executed everything queued so far, so the first measured frame is not paid for by the backlog (ISL-181: frames of 2-15 s otherwise).
    const drainMs = await page.evaluate(() => { const t = performance.now(), gl = (window as any).__game.world.renderer.getContext() as WebGL2RenderingContext; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return performance.now() - t; });
    await page.waitForTimeout(SETTLE_AFTER_LOAD_MS);
    await poseAtHomeWorld(page); await cameraSettled(page);
    const coverAfter = await largestCoverage(page);
    const idleAfter = await steadyFrames(page); const afterScene = await sceneAt(page); // settles first, then a fixed frame count, at the same pose as idleBase
    const gpu = await page.evaluate(() => { const c = (window as any).__game.world.gpuCounts(); return { geometries: c.geometries, textures: c.textures }; });
    const row = { size, newGameMs, mapOpenMs: Math.round(mapMs * 10) / 10, ...zoom, idleFrameMsMean: idle.mean, idleFrameMsP95: idle.p95, idleFrames: idle.n, openCoverage: openCover, matched: { home, coverage: cover, idleFrameMsMean: matched.mean, idleFrameMsP95: matched.p95, idleFrames: matched.n, scene: matchedScene }, idleFrameBaseP95: idleBase.p95, idleFrameBaseFrames: idleBase.n, idleFrameBaseSettled: idleBase.settled, afterSoak: { coverage: coverAfter, idleFrameMsMean: idleAfter.mean, idleFrameMsP95: idleAfter.p95, idleFrames: idleAfter.n, settled: idleAfter.settled, worst: idleAfter.worst, settleMs: Math.round(idleAfter.settleMs), gpuDrainMs: Math.round(drainMs), scene: afterScene }, idleFrameAfterSoakP95: idleAfter.p95, idleFrameAfterSoakFrames: idleAfter.n, idleFrameAfterSoakSettled: idleAfter.settled, idleFrameAfterSoakWorst: idleAfter.worst, gpuDrainMs: Math.round(drainMs), heapMB: { beforeNewGame: heap0, playing: heapPlay, soakStart: heapBefore, soakEnd: heapAfter }, samples, soak, gpu, plot };
    console.log('PERF ' + JSON.stringify(row));
    expect(errors).toEqual([]);
    // Budgets (design 11.1 sets GPU memory <= 150 MB and 60 fps; it gives no JS heap or map-open figure, so these are this task's own
    // stated limits at 4x CPU throttle, about 2-3x the measured values so a noisy runner does not flake):
    // Plateau: the first 200 jumps fill the sector cache (bounded at 100); across the second 200, representative scene transitions
    // must not grow JS heap or GPU bytes beyond noise. (Growth during warm-up is expected and only reported.)
    const warm = samples.find(x => x.jump === 200)!, end = samples[samples.length - 1];
    expect(end.heapMB - warm.heapMB, 'JS heap growth across the second 200 jumps (after warm-up)').toBeLessThan(size >= 10000 ? 6 : 4);
    // GPU bytes are an estimate, and a two-sample compare flaked on unrelated branches (ISL-218: 2.1-2.3 MB at the 2 MB limit). The home scene
    // is now loaded with the sim clock pinned, so every sample sees the same ambient traffic (it was clock-seeded and moved the figure by
    // 1-2 MB). The gate then compares the median of the last 4 samples (jumps 325-400) with the median of the first 4 after warm-up
    // (jumps 225-300): a real leak grows with every load and shifts both medians apart, one odd sample moves neither. Budget unchanged (< 2 MB).
    // The raw samples are logged so a failure can be diagnosed from the CI log.
    const median = (a: { gpuMB: number }[]) => { const v = a.map(x => x.gpuMB).sort((p, q) => p - q), h = v.length >> 1; return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2; };
    const gpuBase = samples.filter(x => x.jump > 200).slice(0, 4), gpuLast = samples.slice(-4);
    const gpuGrowth = median(gpuLast) - median(gpuBase);
    console.log(`GPUSAMPLES size=${size} leakCheck=${LEAK_CHECK} baseline(jumps ${gpuBase.map(x => x.jump)})=${gpuBase.map(x => x.gpuMB)} last4(jumps ${gpuLast.map(x => x.jump)})=${gpuLast.map(x => x.gpuMB)} growthMB=${gpuGrowth.toFixed(2)} rendererGeometries=${rendererGeos} ships=${samples.map(x => x.ships)} all=${samples.map(x => x.gpuMB)}`);
    expect(gpuGrowth, 'estimated GPU growth across the second 200 jumps (median of last 4 samples minus median of the first 4 post-warm-up samples)').toBeLessThan(2);
    expect(Math.max(...samples.flatMap(x => [x.gpuMB, x.routeGpuMB])), `estimated GPU memory vs the ${GPU_BUDGET_MB} MB budget (design 11.1)`).toBeLessThan(GPU_BUDGET_MB);
    expect(heapAfter - heapBefore, 'JS heap growth over the whole soak').toBeLessThan(size >= 10000 ? 25 : 10);
    expect(heapPlay, 'JS heap while playing').toBeLessThan(64);
    expect(row.mapOpenMs, 'map open').toBeLessThan(500);
    expect(zoom.wheelP95Ms, 'map redraw p95 while zooming').toBeLessThan(100);
    expect(worstSimMs, 'slowest jump excluding the scene build (generate system, advance the world)').toBeLessThan(1500);
    if (plot) { expect(plot.jumps, 'a whole-galaxy crossing was plotted').toBeGreaterThan(size === 10000 ? 40 : 200); expect(plot.slowestCallMs, 'slowest single plotting call of a whole-galaxy crossing (ISL-58 jump-time budget)').toBeLessThan(1500); expect(plot.firstCallMs, 'time to plot (the first call)').toBeLessThan(1500); }
    expect(gpu.geometries + gpu.textures, 'GPU resource count after the soak').toBeLessThan(2000);
    // Frame time. 60 fps on a phone cannot be proven on software GL, so what is gated is what the galaxy could change: the idle frame stays
    // in the 180 baseline's class, and does not degrade over the soak. Absolute p95 is printed in PERF as a regression reference only.
    // The size gate below still skips when the 3 s matched window holds under 20 frames; the soak leak gate samples a fixed frame count instead (steadyFrames).
    // The size gate compares the matched-framing frames (MATCH_K above), and checks that the framing really matched: the largest body's
    // screen coverage at both sizes within 10 points, and the home world actually on screen. The opening-view p95 is in PERF, not gated.
    expect(cover.frac, 'largest body screen coverage at the matched pose').toBeGreaterThan(0.2);
    if (size !== 180 && matched180.n > 0) expect(Math.abs(cover.frac - cover180), 'largest body coverage, matched pose, vs the 180 run').toBeLessThanOrEqual(0.1);
    if (size !== 180 && matched.n >= 20 && matched180.n >= 20) expect(matched.p95, 'idle frame p95 vs the 180 baseline').toBeLessThan(matched180.p95 * 1.25 + 8);
    // The leak gate always runs: both samples must hold their full frame count (a runner that cannot render them in time fails here, it
    // does not skip the gate), and the budget is unchanged: 1.25x + 8 ms.
    expect(idleBase.n, 'frames in the idle baseline sample').toBe(STEADY_FRAMES);
    expect(idleAfter.n, 'frames in the post-soak idle sample').toBe(STEADY_FRAMES);
    // A full frame count is not enough: if the bounded settle expired the scene was still unstable, so the p95 below would be noise.
    expect(idleBase.settled, `idle baseline frame time settled within ${STEADY_SETTLE_MS} ms`).toBe(true);
    expect(idleAfter.settled, `post-soak frame time settled within ${STEADY_SETTLE_MS} ms`).toBe(true);
    expect(Math.abs(coverAfter.frac - cover.frac), 'largest body coverage after the soak, matched pose, vs before').toBeLessThanOrEqual(0.1);
    expect(idleAfter.p95, 'idle frame p95 after the soak vs before').toBeLessThan(idleBase.p95 * 1.25 + 8);
    // Design 11.1's 6 s is cold start to title, not New Game to world, so it is not the reference here. New game must stay in the same
    // class as the 180 path; software GL on shared CI runners swings it 2x, so the gate is relative to the 180 baseline of this session:
    // the 10k galaxy may not cost much more than the 180 baseline measured in the same session. Absolute numbers are in PERF.
    if (size === 180) base180 = newGameMs; else expect(newGameMs).toBeLessThan(base180 * 1.5 + 1500);
    if (size >= 10000) { expect(soak.sectors).toBeLessThanOrEqual(100); expect(soak.saveBytes).toBeLessThan(100_000); }
    await ctx.close();
  });
}
