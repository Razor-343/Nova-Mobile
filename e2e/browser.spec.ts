import { test, expect } from '@playwright/test';

test('GPU resources return to baseline after 20 jumps (real WebGL)', async ({ page }) => {
  await page.goto('http://localhost:5191/?debug');
  await page.getByText('New game').click();
  await page.waitForFunction(() => (window as any).__game);
  const sample = () => page.evaluate(() => {
    const w = (window as any).__game; w.world.render(0.016); const c = w.world.gpuCounts();
    return { geometries: c.geometries, textures: c.textures, disposed: c.disposed };
  });
  const jump = (n: number) => page.evaluate((n) => {
    const g = (window as any).__game; const gal = g.galaxy(); const P = g.P(); const w = g.world;
    for (let i = 0; i < n; i++) { const from = P.sys; P.sys = gal[from].links[i % gal[from].links.length]; P.pos = null; w.load(P.sys, from); w.render(0.016); }
    return P.sys;
  }, n);
  const start = await page.evaluate(() => (window as any).__game.P().sys);
  // Settle: one round trip so persistent shared resources (glow texture, bolt geometry, caches) are already allocated.
  await jump(2); await page.evaluate((s) => { const g = (window as any).__game; g.P().sys = s; g.P().pos = null; g.world.load(s, -1); }, start);
  const baseline = await sample();
  const counts: number[] = [];
  for (let k = 0; k < 20; k++) { await jump(1); counts.push((await sample()).geometries); }
  await page.evaluate((s) => { const g = (window as any).__game; g.P().sys = s; g.P().pos = null; g.world.load(s, -1); }, start);
  const after = await sample();
  console.log('baseline', baseline, 'after20', after, 'geometry counts per jump', counts.join(','));
  expect(after.textures).toBe(baseline.textures);
  // Geometry count depends on traffic/asteroids in the system, so allow scene variation but not accumulation.
  expect(Math.abs(after.geometries - baseline.geometries)).toBeLessThanOrEqual(Math.max(40, baseline.geometries));
  expect(Math.max(...counts)).toBeLessThan(baseline.geometries * 4 + 200);
  expect(after.disposed).toBeGreaterThan(0);
});

test('offline first launch works after one online visit (production build, subpath)', async ({ browser }) => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('http://localhost:5192/driftline/');
  await page.waitForFunction(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  await page.waitForFunction(async () => (await caches.keys()).some(k => k.startsWith('driftline-')));
  expect(await page.evaluate(() => !!(window as any).__game)).toBe(false);
  await page.waitForTimeout(500);
  await page.close();
  await ctx.setOffline(true);
  const offline = await ctx.newPage(); offline.on('pageerror', e => errors.push(String(e)));
  await offline.goto('http://localhost:5192/driftline/');
  await expect(offline.getByText('New game')).toBeVisible();
  await offline.getByText('New game').click();
  await expect(offline.locator('#hud')).toBeVisible();
  await offline.waitForTimeout(1500);
  expect(await offline.locator('#i-sys').textContent()).not.toBe('');
  expect(errors).toEqual([]);
  await ctx.close();
});

for (const vp of [{ name: 'portrait', width: 390, height: 844 }, { name: 'landscape', width: 844, height: 390 }]) {
  test(`HUD speed readout does not overlap MAP button (${vp.name})`, async ({ page }, info) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:5191/');
    await page.getByText('New game').click();
    await page.waitForSelector('#i-sp', { state: 'attached' });
    await page.waitForTimeout(1000);
    const box = async (s: string) => (await page.locator(s).boundingBox())!;
    const a = await box('#info'), b = await box('[data-h="galaxy"]');
    await page.screenshot({ path: info.outputPath(`hud-${vp.name}.png`) });
    const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    console.log(vp.name, 'info', a, 'map', b);
    expect(overlap).toBe(false);
  });
}
