// ISL-154: enter and leave the ship interior on a real (software) WebGL context: no GPU resource leak, within the mobile memory budget, HUD button works.
import { test, expect, devices } from '@playwright/test';

test.use({ ...devices['Pixel 5'] }); // mobile emulation profile: 393x851, touch

async function start(page: import('@playwright/test').Page) {
  await page.goto(`http://localhost:${process.env.E2E_DEV_PORT ?? 5191}/?debug`); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
}
const counts = (page: import('@playwright/test').Page) => page.evaluate(() => { const w = (window as any).__game.world; const c = w.gpuCounts(); return { geometries: c.geometries, textures: c.textures, programs: c.programs }; });

test('interior: enter and exit 10 times with no WebGL resource leak, within the memory budget', async ({ page }, info) => {
  await start(page);
  await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
  const frame = () => page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const cycle = async () => {
    const ok = await page.evaluate(() => (window as any).__game.interior.enter()); expect(ok).toBe(true);
    await frame(); await frame();
    const stats = await page.evaluate(() => (window as any).__game.interior.stats());
    await page.evaluate(() => (window as any).__game.interior.exit()); await frame();
    return stats;
  };
  const first = await cycle();
  // Settle shared caches: the world creates exterior resources lazily, a few frames at a time (a slow CI runner had only 53 of the ~85 geometries at the first render), so render until the counts hold still for 8 frames before taking the baseline.
  await page.evaluate(() => { const w = (window as any).__game.world; const key = () => { const c = w.gpuCounts(); return `${c.geometries}/${c.textures}/${c.programs}`; }; let last = '', still = 0; for (let i = 0; i < 600 && still < 8; i++) { w.render(0.016); const k = key(); still = k === last ? still + 1 : 0; last = k; } });
  const baseline = await counts(page);
  let stats = first; for (let i = 0; i < 10; i++) stats = await cycle();
  await page.evaluate(() => (window as any).__game.world.render(0.016));
  const after = await counts(page);
  console.log('baseline', baseline, 'after', after, 'interior stats', stats);
  expect(after).toEqual(baseline);
  expect(stats!.bytes).toBeLessThan(150 * 1024 * 1024); // design 11.1 GPU budget
  expect(stats!.calls).toBeLessThanOrEqual(12); expect(stats!.triangles).toBeLessThan(60_000);
  expect(await page.evaluate(() => (window as any).__game.interior.view())).toBeNull();
  expect(await page.evaluate(() => document.getElementById('interior'))).toBeNull();
  await info.attach('stats', { body: JSON.stringify({ baseline, after, stats }), contentType: 'application/json' });
});

test('interior: the HUD button enters, the avatar moves with the keyboard and the stick, and Leave returns to flight', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; });
  const btn = page.locator('#k-interior'); await expect(btn).toBeVisible({ timeout: 5000 });
  const box = (await btn.boundingBox())!; expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(393); expect(box.y + box.height).toBeLessThanOrEqual(851);
  await btn.click(); await page.locator('#i-pick-ship').click(); await expect(page.locator('#interior')).toBeVisible(); // docked at the hub: ship or station? (ISL-186)
  // Starting beside the trade hub: in dock range, so gravity. Look around, then screenshot.
  expect(await page.evaluate(() => (window as any).__game.interior.view().zeroG)).toBe(false);
  await page.keyboard.down('d'); await page.waitForTimeout(400); await page.keyboard.up('d');
  await page.screenshot({ path: 'docs/screenshots/interior-docked-mobile.png' });
  await page.keyboard.press('Escape'); await expect(page.locator('#interior')).toHaveCount(0);
  // Drift out of dock range: the drive-off interior floats.
  await page.evaluate(() => { const g = (window as any).__game; const p = g.world.player; p.x += 9000; p.z += 9000; p.vx = p.vz = 0; });
  await page.waitForTimeout(600); await page.screenshot({ path: '/tmp/isl154-dbg.png' }); console.log('paused', await page.evaluate(() => (window as any).__game.world.paused)); console.log('block:', await page.evaluate(() => (window as any).__game.interior.block()));
  await expect(btn).toBeVisible({ timeout: 5000 }); await btn.click(); await expect(page.locator('#interior')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__game.interior.view().zeroG)).toBe(true);
  const at = () => page.evaluate(() => { const a = (window as any).__game.interior.view().avatar; return { x: a.x, z: a.z, y: a.y }; });
  const p0 = await at();
  await page.keyboard.down('w'); await page.waitForTimeout(600); await page.keyboard.up('w');
  const p1 = await at(); expect(Math.hypot(p1.x - p0.x, p1.z - p0.z)).toBeGreaterThan(0.2);
  await page.keyboard.down('Space'); await page.waitForTimeout(500); await page.keyboard.up('Space'); expect((await at()).y).toBeGreaterThan(0.1); // Space rises: Q/E roll in first person (ISL-198)
  await page.screenshot({ path: 'docs/screenshots/interior-zerog-mobile.png' });
  // Touch stick: drag on the left half moves the avatar; drag on the right half turns the view.
  const yaw0 = await page.evaluate(() => (window as any).__game.interior.view().avatar.yaw);
  await page.touchscreen.tap(100, 400);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await touch('touchStart', 300, 500); await touch('touchMove', 360, 500); await touch('touchMove', 380, 500); await touch('touchEnd', 380, 500);
  expect(await page.evaluate(() => (window as any).__game.interior.view().avatar.yaw)).not.toBe(yaw0);
  await page.keyboard.press('Escape'); await expect(page.locator('#interior')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.classList.contains('interior'))).toBe(false);
  await btn.click(); await expect(page.locator('#interior')).toBeVisible(); await page.locator('#i-exit').click(); await expect(page.locator('#interior')).toHaveCount(0);
});

// Review fix (PR #44): a flight key held before entry and released inside must not stay latched after exit.
test('interior: a flight key held before entry and released inside is not latched after exit', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
  await page.keyboard.down('Space');
  expect(await page.evaluate(() => (window as any).__game.world.input.fire)).toBe(true);
  expect(await page.evaluate(() => (window as any).__game.interior.enter())).toBe(true);
  await page.keyboard.up('Space'); // swallowed by the interior's capture listener
  await page.evaluate(() => (window as any).__game.interior.exit());
  expect(await page.evaluate(() => (window as any).__game.world.input.fire)).toBe(false);
});

// Review fix (PR #44): measured frame time on the mobile profile (Pixel 5 viewport, 4x CPU throttle, software WebGL) for the largest hull with every module family fitted.
// Software GL makes absolute numbers pessimistic and not a phone result: the budget is a regression gate (design 11.1: 60 fps target is not provable here), the CPU ms/frame is the portable figure.
test('interior: frame time and memory on the mobile profile for each hull size class, largest fit included', async ({ page }, info) => {
  test.setTimeout(180_000);
  await start(page);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
  const results = await page.evaluate(async () => {
    const g = (window as any).__game; const { SHIPS, MODULES } = await import('/src/data.ts'); const P = g.P();
    const own = { ship: P.ship, mods: [...P.mods] };
    const fam = new Map<string, string>(); for (const m of MODULES) if (!fam.has(m.fam)) fam.set(m.fam, m.id);
    const out: any[] = [];
    const classes = [...new Set<number>(SHIPS.map((s: any) => s.sizeClass))].sort();
    for (const c of classes) {
      const hull = SHIPS.filter((s: any) => s.sizeClass === c).pop(); P.ship = hull.id; P.mods = [...fam.values()];
      const sample = async () => { // 10 warm-up frames, then 60 measured
        for (let i = 0; i < 10; i++) await new Promise(r => requestAnimationFrame(() => r(null)));
        const dts: number[] = []; let last = performance.now();
        for (let i = 0; i < 60; i++) { await new Promise(r => requestAnimationFrame(() => r(null))); const n = performance.now(); dts.push(n - last); last = n; }
        dts.sort((a, b) => a - b); return { median: dts[30], p95: dts[57] };
      };
      g.world.player.vx = g.world.player.vz = 0;
      const ext = await sample(); // baseline: exterior scene, same hull, ship at rest, same page and throttle
      if (!g.interior.enter()) { out.push({ c, hull: hull.id, blocked: g.interior.block() }); continue; }
      const int = await sample(); const stats = g.interior.stats(); g.interior.exit();
      out.push({ c, hull: hull.id, median: int.median, p95: int.p95, extMedian: ext.median, extP95: ext.p95, medianRatio: int.median / ext.median, p95Ratio: int.p95 / ext.p95, ...stats });
    }
    P.ship = own.ship; P.mods = own.mods; return out;
  });
  console.log('interior frame time per size class', JSON.stringify(results));
  await info.attach('frame-times', { body: JSON.stringify(results), contentType: 'application/json' });
  for (const r of results) {
    expect(r.blocked, `${r.hull} could not enter`).toBeUndefined();
    expect(r.bytes).toBeLessThan(150 * 1024 * 1024); // design 11.1 GPU budget
    expect(r.triangles).toBeLessThan(60_000);
    expect(r.median, `${r.hull} median frame ms (hang guard)`).toBeLessThan(200);
    // Relative gate: software GL makes absolute ms meaningless, so compare against the exterior baseline measured in the same run.
    expect(r.median, `${r.hull} interior median ${r.median} vs exterior ${r.extMedian}`).toBeLessThanOrEqual(1.25 * r.extMedian + 4);
    expect(r.p95, `${r.hull} interior p95 ${r.p95} vs exterior ${r.extP95}`).toBeLessThanOrEqual(1.5 * r.extP95 + 8);
  }
});
