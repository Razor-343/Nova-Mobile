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

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const vp of [{ name: 'portrait', width: 390, height: 844 }, { name: 'landscape', width: 844, height: 390 }]) {
  // The old MAP button now lives in the radial menu (design 6.2). Closed, it must not exist on screen; open, it and its siblings must clear the status block.
  test(`HUD status block does not overlap the menu button or the radial menu (${vp.name})`, async ({ page }, info) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:5191/');
    await page.getByText('New game').click();
    await page.waitForSelector('#i-sp', { state: 'attached' });
    await page.waitForTimeout(1000);
    const box = async (s: string) => (await page.locator(s).boundingBox())!;
    const stat = await box('#stat'), info_ = await box('#info'), menuBtn = await box('#menu-btn');
    expect(await page.locator('[data-h="galaxy"]').isVisible()).toBe(false); // collapsed
    expect(overlaps(stat, menuBtn)).toBe(false);
    await page.locator('#menu-btn').click();
    await expect(page.locator('[data-h="galaxy"]')).toBeVisible();
    await page.waitForTimeout(350); // radial transition
    await page.screenshot({ path: info.outputPath(`hud-${vp.name}.png`) });
    for (const sel of ['[data-h="galaxy"]', '[data-h="system"]', '[data-h="menu"]', '#k-shake', '#k-dmg']) {
      const r = await box(sel);
      console.log(vp.name, sel, r);
      expect(overlaps(info_, r), `${sel} overlaps the speed readout`).toBe(false);
      expect(overlaps(stat, r), `${sel} overlaps the status block`).toBe(false);
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(vp.width); expect(r.y + r.height).toBeLessThanOrEqual(vp.height);
    }
    // The radial must not cover the weapon cluster either.
    const btns = await box('#btns');
    for (const sel of ['[data-h="galaxy"]', '[data-h="system"]', '[data-h="menu"]']) expect(overlaps(btns, await box(sel))).toBe(false);
    await page.keyboard.press('Escape'); // closes the radial first, then (second press) would open the ship menu
    await expect(page.locator('[data-h="galaxy"]')).toBeHidden();
  });
}

// Design 3.6 smoke sequence: fly, dock, save, reload, continue. Runs against the dev server (window.__game).
test('fly, dock, save, reload and continue restores the same game', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('http://localhost:5191/?debug');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByText('New game').click();
  await page.waitForFunction(() => (window as any).__game);
  const state = () => page.evaluate(() => { const g = (window as any).__game; const p = g.world.player; return { speed: Math.hypot(p.vx, p.vz), x: p.x, z: p.z, dv: g.world.deltaV(), tick: g.world.arena.sim.tick, assist: g.world.assist }; });
  // Fly: hold forward thrust; the fixed-step sim advances, the ship accelerates and spends reaction mass.
  const s0 = await state();
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1500); await page.keyboard.up('ArrowUp');
  const s1 = await state();
  expect(s1.tick).toBeGreaterThan(s0.tick + 30); expect(s1.speed).toBeGreaterThan(s0.speed); expect(s1.dv).toBeLessThan(s0.dv);
  // Flight assist toggle.
  await page.keyboard.press('KeyZ'); expect((await state()).assist).toBe(false);
  await page.keyboard.press('KeyZ'); expect((await state()).assist).toBe(true);
  // Dock at the nearby trade hub through the context button.
  await page.waitForFunction(() => (window as any).__game.world.context.kind === 'body', null, { timeout: 30000 }).catch(() => { });
  await page.evaluate(() => { const g = (window as any).__game; const w = g.world; const hub = w.det.bodies.find((b: any) => b.sub === 'tradehub'); w.player.x = hub.x + 120; w.player.z = hub.z; w.player.vx = w.player.vz = 0; });
  await page.waitForFunction(() => (window as any).__game.world.context.kind === 'body');
  await page.locator('#k-ctx').click();
  await expect(page.locator('#overlay button[data-a="depart"]')).toBeVisible();
  const before = await page.evaluate(() => { const P = (window as any).__game.P(); return { credits: P.credits, day: P.day, sys: P.sys, name: P.name }; });
  await page.locator('#overlay button[data-a="depart"]').click(); // saves
  await page.reload();
  await page.getByText('Continue').click();
  await page.waitForFunction(() => (window as any).__game);
  const after = await page.evaluate(() => { const P = (window as any).__game.P(); return { credits: P.credits, day: P.day, sys: P.sys, name: P.name }; });
  expect(after).toEqual(before);
  expect((await state()).tick).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
