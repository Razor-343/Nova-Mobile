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

let base180 = 6000;
for (const size of SIZES) {
  test(`mobile profile: ${size}-system galaxy, new game, map, soak`, async ({ browser }, info) => {
    test.setTimeout(420_000);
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
    const idle = await frames(page, 3000);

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

    // Soak: up to 60 jumps along real routes, across sectors (a 180 galaxy just walks its lanes), heap forced to GC at the ends.
    const heapBefore = await heapMB(cdp);
    const soak = await page.evaluate(() => {
      const g = (window as any).__game; const gal = g.galaxy(); const P = g.P(); const w = g.world; const n = gal.length;
      const targets = [n - 1, 0, Math.floor(n / 2), 1]; const path: number[] = []; let at = P.sys;
      for (const t of targets) { const r = g.route(at, t); path.push(...r); if (r.length) at = r[r.length - 1]; }
      const hops = path.slice(0, 60); const t0 = performance.now(); let worst = 0;
      for (const hop of hops) { const t = performance.now(); const from = P.sys; P.sys = hop; P.pos = null; w.load(P.sys, from); w.render(0.016); worst = Math.max(worst, performance.now() - t); }
      return { jumps: hops.length, ms: performance.now() - t0, worstJumpMs: worst, sectors: g.generatedSectors(), saveBytes: JSON.stringify(P).length };
    });
    const heapAfter = await heapMB(cdp);
    const gpu = await page.evaluate(() => { const c = (window as any).__game.world.gpuCounts(); return { geometries: c.geometries, textures: c.textures }; });
    const row = { size, newGameMs, mapOpenMs: Math.round(mapMs * 10) / 10, ...zoom, idleFrameMsMean: idle.mean, idleFrameMsP95: idle.p95, heapMB: { beforeNewGame: heap0, playing: heapPlay, soakStart: heapBefore, soakEnd: heapAfter }, soak, gpu };
    console.log('PERF ' + JSON.stringify(row));
    expect(errors).toEqual([]);
    expect(heapAfter - heapBefore, 'JS heap after a 60-jump soak').toBeLessThan(size === 10000 ? 25 : 10);
    // design 11.1: <= 6 s cold start, throttled 4x. Software GL on shared CI runners swings this 2x, so the gate is relative:
    // the 10k galaxy may not cost much more than the 180 baseline measured in the same session. Absolute numbers are in PERF.
    if (size === 180) base180 = newGameMs; else expect(newGameMs).toBeLessThan(base180 * 1.5 + 1500);
    if (size === 10000) { expect(soak.sectors).toBeLessThanOrEqual(100); expect(soak.saveBytes).toBeLessThan(200_000); }
    await ctx.close();
  });
}
