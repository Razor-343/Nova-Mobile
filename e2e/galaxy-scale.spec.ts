// Galaxy sizes at mobile budgets (ISL-58, Addendum A1/B4, design 11.1). Emulation: Chromium, the perf/ "android-mid" profile
// (412x915 @2.625, 4x CPU throttle, touch UA) on software WebGL. Absolute frame rates are therefore a regression reference, not a
// phone result; the CPU times (new game, map open, jump) are the portable numbers. Run with `npx playwright test galaxy-scale`.
import { test, expect, type Page, type CDPSession } from '@playwright/test';

const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 6a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const SIZES = [180, 10000] as const;
const LABEL: Record<number, string> = { 180: 'Cluster 180', 10000: 'Galaxy 10,000' };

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

let base180 = 6000; let idle180 = { p95: 0, n: 0 };
/** 200 jumps (~50 h) warm the caches up; the second 200 must run flat. */
const JUMPS = 400;
const GPU_BUDGET_MB = 150; // design 11.1, Low/Medium
for (const size of SIZES) {
  test(`mobile profile: ${size}-system galaxy, new game, map, soak`, async ({ browser }, info) => {
    test.setTimeout(900_000);
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: UA });
    const page = await ctx.newPage(); const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable'); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.goto('http://localhost:5191/');
    await page.getByRole('button', { name: LABEL[size] }).click();
    const heap0 = await heapMB(cdp);
    // New game: from the tap to the first frame of the world (generation, home system, scene build).
    const t0 = Date.now();
    await page.getByText('Skip tutorial').click();
    await page.waitForFunction(() => (window as any).__game?.world, undefined, { timeout: 60_000 });
    await page.waitForSelector('#i-sp', { state: 'attached' });
    const newGameMs = Date.now() - t0;
    await page.waitForTimeout(800);
    const heapPlay = await heapMB(cdp);
    const idle = await frames(page, 3000); if (size === 180) idle180 = idle;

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
    const plan = await page.evaluate(JUMPS => {
      const g = (window as any).__game; const n = g.galaxy().length; const P = g.P();
      const targets = [n - 1, 0, Math.floor(n / 2), 1]; const path: number[] = []; let at = P.sys;
      for (let k = 0; path.length < JUMPS; k++) { const r = g.route(at, targets[k % targets.length]); path.push(...r); if (r.length) at = r[r.length - 1]; }
      return path.slice(0, JUMPS);
    }, JUMPS);
    expect(plan.length, `a ${JUMPS}-jump route plan`).toBe(JUMPS);
    const samples: { jump: number; heapMB: number; gpuMB: number; gpuGeoMB: number; gpuTexMB: number }[] = [];
    let worstSimMs = 0, worstLoadMs = 0, simMs = 0, heapPeak = heapBefore, loads = 0;
    for (let i = 0; i < plan.length; i += 50) {
      const r = await page.evaluate(({ hops, from }) => {
        const g = (window as any).__game; const P = g.P(); const w = g.world; let sim = 0, load = 0, total = 0, loads = 0;
        hops.forEach((hop: number, k: number) => {
          const t = performance.now(); const prev = P.sys; P.sys = hop; P.pos = null; if (!P.visited.includes(hop)) P.visited.push(hop);
          g.systemDetail(hop); if ((from + k) % 4 === 3) { P.day++; g.syncWorld(); }
          const t1 = performance.now(); sim = Math.max(sim, t1 - t); total += t1 - t;
          if ((from + k) % 10 === 9) { w.load(P.sys, prev); w.render(0.016); load = Math.max(load, performance.now() - t1); loads++; }
        });
        return { sim, load, total, loads };
      }, { hops: plan.slice(i, i + 50), from: i });
      worstSimMs = Math.max(worstSimMs, r.sim); worstLoadMs = Math.max(worstLoadMs, r.load); simMs += r.total; loads += r.loads;
      const heap = await heapMB(cdp); heapPeak = Math.max(heapPeak, heap);
      const gb = await page.evaluate(() => (window as any).__game.world.gpuBytes());
      samples.push({ jump: i + 50, heapMB: Math.round(heap * 10) / 10, gpuMB: Math.round(gb.total / 1048576 * 10) / 10, gpuGeoMB: Math.round(gb.geometry / 1048576 * 10) / 10, gpuTexMB: Math.round(gb.texture / 1048576 * 10) / 10 });
    }
    const soak = await page.evaluate(() => { const g = (window as any).__game; return { sectors: g.generatedSectors(), day: g.P().day, saveBytes: JSON.stringify(g.P()).length }; });
    Object.assign(soak, { jumps: plan.length, sceneLoads: loads, simMsTotal: simMs, worstSimJumpMs: worstSimMs, worstSceneLoadMs: worstLoadMs, heapPeak });
    const heapAfter = await heapMB(cdp);
    // The soak ends in whatever system its route finished in, which can be a planet-filled software-GL scene far dearer than the home
    // system the first sample saw. Return to the home system first so the before/after comparison measures leaks, not the scene.
    await page.evaluate(home => { const g = (window as any).__game; const P = g.P(); const prev = P.sys; P.sys = home; P.pos = null; g.systemDetail(home); g.world.load(home, prev); g.world.render(0.016); }, homeSys);
    await page.waitForTimeout(800);
    const idleAfter = await frames(page, 3000);
    const gpu = await page.evaluate(() => { const c = (window as any).__game.world.gpuCounts(); return { geometries: c.geometries, textures: c.textures }; });
    const row = { size, newGameMs, mapOpenMs: Math.round(mapMs * 10) / 10, ...zoom, idleFrameMsMean: idle.mean, idleFrameMsP95: idle.p95, idleFrames: idle.n, idleFrameAfterSoakP95: idleAfter.p95, heapMB: { beforeNewGame: heap0, playing: heapPlay, soakStart: heapBefore, soakEnd: heapAfter }, samples, soak, gpu };
    console.log('PERF ' + JSON.stringify(row));
    expect(errors).toEqual([]);
    // Budgets (design 11.1 sets GPU memory <= 150 MB and 60 fps; it gives no JS heap or map-open figure, so these are this task's own
    // stated limits at 4x CPU throttle, about 2-3x the measured values so a noisy runner does not flake):
    // Plateau: the first 200 jumps fill the sector cache (bounded at 100); across the second 200, representative scene transitions
    // must not grow JS heap or GPU bytes beyond noise. (Growth during warm-up is expected and only reported.)
    const warm = samples[3], end = samples[samples.length - 1];
    expect(end.heapMB - warm.heapMB, 'JS heap growth across the second 200 jumps (after warm-up)').toBeLessThan(size === 10000 ? 6 : 4);
    expect(end.gpuMB - warm.gpuMB, 'estimated GPU growth across the second 200 jumps').toBeLessThan(2);
    expect(Math.max(...samples.map(x => x.gpuMB)), `estimated GPU memory vs the ${GPU_BUDGET_MB} MB budget (design 11.1)`).toBeLessThan(GPU_BUDGET_MB);
    expect(heapAfter - heapBefore, 'JS heap growth over the whole soak').toBeLessThan(size === 10000 ? 25 : 10);
    expect(heapPlay, 'JS heap while playing').toBeLessThan(64);
    expect(row.mapOpenMs, 'map open').toBeLessThan(500);
    expect(zoom.wheelP95Ms, 'map redraw p95 while zooming').toBeLessThan(100);
    expect(worstSimMs, 'slowest jump excluding the scene build (generate system, advance the world)').toBeLessThan(1500);
    expect(gpu.geometries + gpu.textures, 'GPU resource count after the soak').toBeLessThan(2000);
    // Frame time. 60 fps on a phone cannot be proven on software GL, so what is gated is what the galaxy could change: the idle frame stays
    // in the 180 baseline's class, and does not degrade over the soak. Absolute p95 is printed in PERF as a regression reference only.
    // A runner that cannot render 20 frames in 3 s (a loaded box with software GL) has no meaningful p95, so the gate applies only when it can.
    if (size !== 180 && idle.n >= 20 && idle180.n >= 20) expect(idle.p95, 'idle frame p95 vs the 180 baseline').toBeLessThan(idle180.p95 * 1.25 + 8);
    if (idle.n >= 20 && idleAfter.n >= 20) expect(idleAfter.p95, 'idle frame p95 after the soak vs before').toBeLessThan(idle.p95 * 1.25 + 8);
    // Design 11.1's 6 s is cold start to title, not New Game to world, so it is not the reference here. New game must stay in the same
    // class as the 180 path; software GL on shared CI runners swings it 2x, so the gate is relative to the 180 baseline of this session:
    // the 10k galaxy may not cost much more than the 180 baseline measured in the same session. Absolute numbers are in PERF.
    if (size === 180) base180 = newGameMs; else expect(newGameMs).toBeLessThan(base180 * 1.5 + 1500);
    if (size === 10000) { expect(soak.sectors).toBeLessThanOrEqual(100); expect(soak.saveBytes).toBeLessThan(100_000); }
    await ctx.close();
  });
}
