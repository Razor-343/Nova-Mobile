// ISL-195: living stations on a real (software) WebGL context.
//  - dock -> the station screen shows owner, population and upgrade level (no overlap) -> the system keeps running behind it ->
//    walk in -> wait -> the galaxy clock and the flight sim advanced, walkers moved -> leave: GPU resource counts back at the baseline;
//  - the busiest and the emptiest profile of a station: relative frame-time gate against the exterior of the same session, draw-call budget.
// Software GL makes absolute numbers pessimistic: the frame gate is relative (as PR #44 / #51), real-phone 60 fps is ISL-28's.
import { test, expect, devices, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { hudProblems, OVERLAY_SELECTORS } from '../tests/e2e/helpers/hud-overlap';

test.use({ ...devices['Pixel 5'] });
const PORT = process.env.E2E_DEV_PORT ?? 5191;
const OUT = 'docs/screenshots/isl-195';
const counts = (page: Page) => page.evaluate(() => { const c = (window as any).__game.world.gpuCounts(); return { geometries: c.geometries, textures: c.textures, programs: c.programs }; });
async function start(page: Page) { await page.goto(`http://localhost:${PORT}/?debug`); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }
const settle = (page: Page) => page.evaluate(() => { const w = (window as any).__game.world; const key = () => { const c = w.gpuCounts(); return `${c.geometries}/${c.textures}/${c.programs}`; }; let last = '', still = 0; for (let i = 0; i < 600 && still < 8; i++) { w.render(0.016); const k = key(); still = k === last ? still + 1 : 0; last = k; } });
/** The flight sim's step count and clock, the galaxy clock (fractional days), and where the interior's figures stand.
 *  Rate: a frame feeds at most 0.25 s to the sim (main.ts), so on a slow software-GL frame the sim runs behind the wall clock, docked or
 *  in flight alike; the browser checks that it keeps stepping, the unit tests (tests/world/livingStations.test.ts) that the rate is the flight rate. */
const probe = (page: Page) => page.evaluate(async () => {
  const g = (window as any).__game, { galaxyDays } = await import('/src/sim/clock.ts'), v = g.interior.view();
  let pos: number[] = []; v?.scene.traverse((o: any) => { if (o.userData?.positions) pos = Array.from(o.userData.positions); });
  return { tick: g.world.arena.sim.tick as number, clock: g.P().clock as number, days: galaxyDays() as number, docked: !!g.world.arena.docked, pos, at: performance.now() };
});

test('dock, read the station profile, walk in, wait: time ran, walkers moved; leave: no GPU leak', async ({ page }) => {
  test.setTimeout(240_000);
  await start(page); await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
  await page.waitForFunction(() => (window as any).__game.world.context.label === 'DOCK', null, { timeout: 15_000 });
  await settle(page); const baseline = await counts(page);

  // The station screen: owner, population band and upgrade level, on the docked window, clear of its buttons.
  await page.locator('#k-ctx').click(); await expect(page.locator('#overlay.open')).toBeVisible();
  const strip = page.locator('#st-profile'); await expect(strip).toBeVisible();
  await expect(strip.locator('.tag')).toHaveCount(1);
  await expect(strip.locator('[data-k="pop"]')).toContainText(/Population: (Skeleton crew|Sparse|Settled|Busy|Teeming) · [\d,]+/);
  await expect(strip.locator('[data-k="upgrade"]')).toContainText(/Upgrade [0-3]\/3/);
  expect(await hudProblems(page, 'docked station screen', [...OVERLAY_SELECTORS, '#st-profile > *'])).toEqual([]);
  mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: `${OUT}/docked-window-phone.png`, timeout: 120_000 });

  // Behind the station screen the system keeps running.
  const a = await probe(page); expect(a.docked).toBe(true);
  await page.waitForTimeout(2000);
  const b = await probe(page);
  expect(b.tick - a.tick, 'fixed steps while docked').toBeGreaterThanOrEqual(30);
  expect(b.clock - a.clock, 'sim clock while docked').toBeGreaterThanOrEqual(0.5);
  expect(b.days).toBeGreaterThan(a.days);

  // Walk in from the window, wait, and look again.
  await page.locator('#overlay button[data-a="enterstation"]').click(); await expect(page.locator('#interior')).toBeVisible();
  await page.waitForTimeout(300);
  const c = await probe(page); expect(c.docked).toBe(true); expect(c.pos.length).toBeGreaterThan(0);
  const walkers = await page.evaluate(() => { let n = 0; (window as any).__game.interior.view().scene.traverse((o: any) => { if (o.userData?.figures) n = o.userData.figures.filter((f: any) => f.route).length; }); return n; });
  expect(walkers, 'some figures walk between rooms').toBeGreaterThan(0);
  await page.waitForTimeout(4000);
  const d = await probe(page);
  expect(d.days, 'galaxy clock advanced while inside').toBeGreaterThan(c.days);
  expect(d.tick - c.tick, 'the flight sim stepped while inside').toBeGreaterThanOrEqual(30);
  expect(d.clock - c.clock).toBeGreaterThanOrEqual(0.5);
  let moved = 0; for (let k = 0; k < c.pos.length; k += 2) if (Math.hypot(d.pos[k] - c.pos[k], d.pos[k + 1] - c.pos[k + 1]) > 0.05) moved++;
  expect(moved, 'walkers moved').toBeGreaterThan(0);
  await page.screenshot({ path: `${OUT}/interior-phone.png`, timeout: 120_000 });
  expect(await hudProblems(page, 'station interior', ['#i-exit', '#i-where', '#i-act', '#i-note', '#toast > div'])).toEqual([]);

  // Out again: the dock ends in the flight view, nothing is left on the GPU.
  await page.locator('#i-exit').click(); await expect(page.locator('#interior')).toHaveCount(0);
  await page.waitForFunction(() => !(window as any).__game.world.arena.docked);
  await page.evaluate(() => (window as any).__game.world.render(0.016));
  expect(await counts(page)).toEqual(baseline);
});

test('the busiest and the emptiest station profiles: frame time within the exterior baseline, draw calls within budget, no leak', async ({ page }, info) => {
  test.setTimeout(420_000);
  await start(page);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
  await settle(page); const baseline = await counts(page);
  const results = await page.evaluate(async () => {
    const g = (window as any).__game; const { STATION_TYPES } = await import('/src/sim/game/galaxy.ts');
    const sample = async () => { for (let i = 0; i < 6; i++) await new Promise(r => requestAnimationFrame(() => r(null))); const dts: number[] = []; let last = performance.now(); for (let i = 0; i < 40; i++) { await new Promise(r => requestAnimationFrame(() => r(null))); const n = performance.now(); dts.push(n - last); last = n; } dts.sort((a, b) => a - b); const at = (q: number) => dts[Math.min(dts.length - 1, Math.floor(q * dts.length))]; return { median: at(0.5), p95: at(0.95) }; };
    const spec = (type: string, population: number, upgrade: number) => ({ kind: 'npc', id: `perf-${type}`, type, faction: 'concord', services: STATION_TYPES[type].services, profile: { population, upgrade, security: population, wealth: population, faction: 'concord', condition: upgrade < 2 ? 'patched' : 'clean' } });
    const figures = () => { let n = 0; g.interior.view().scene.traverse((o: any) => { if (o.userData?.figures) n = o.userData.figures.length; }); return n; };
    const specs: [string, any][] = [['habitat-teeming-3', spec('habitat', 1, 3)], ['tradehub-teeming-3', spec('tradehub', 1, 3)], ['military-teeming-3', spec('military', 1, 3)], ['pirate-skeleton-0', spec('pirate', 0, 0)]];
    const out: any[] = [];
    for (const [name, input] of specs) {
      g.world.player.vx = g.world.player.vz = 0;
      const ext = await sample();
      if (!g.interior.enterSpec(input)) { out.push({ name, blocked: true }); continue; }
      const npcs = figures();
      const int = await sample(); const stats = g.interior.stats(); g.interior.exit();
      out.push({ name, npcs, median: int.median, p95: int.p95, extMedian: ext.median, extP95: ext.p95, ...stats });
    }
    return out;
  });
  console.log('living station frame time', JSON.stringify(results)); await info.attach('frame-times', { body: JSON.stringify(results), contentType: 'application/json' });
  const busy = results.find(r => r.name === 'habitat-teeming-3'), empty = results.find(r => r.name === 'pirate-skeleton-0');
  expect(busy.npcs).toBeGreaterThan(empty.npcs);
  for (const r of results) {
    expect(r.blocked, `${r.name} could not enter`).toBeUndefined();
    expect(r.bytes).toBeLessThan(150 * 1024 * 1024); expect(r.calls, r.name).toBeLessThanOrEqual(12); expect(r.triangles, r.name).toBeLessThan(60_000);
    expect(Number.isFinite(r.median) && Number.isFinite(r.p95) && Number.isFinite(r.extMedian) && Number.isFinite(r.extP95), `${r.name} frame stats finite`).toBe(true);
    expect(r.median, `${r.name} median frame ms (hang guard)`).toBeLessThan(200);
    expect(r.median, `${r.name} interior median ${r.median} vs exterior ${r.extMedian}`).toBeLessThanOrEqual(1.25 * r.extMedian + 4);
    expect(r.p95, `${r.name} interior p95 ${r.p95} vs exterior ${r.extP95}`).toBeLessThanOrEqual(1.5 * r.extP95 + 8);
  }
  await page.evaluate(() => (window as any).__game.world.render(0.016)); expect(await counts(page)).toEqual(baseline);
});

test('desktop: the docked station window shows the profile strip without overlap', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await (await page.context().newCDPSession(page)).send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await start(page); await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
  await page.waitForFunction(() => (window as any).__game.world.context.label === 'DOCK', null, { timeout: 15_000 });
  await page.locator('#k-ctx').click(); await expect(page.locator('#st-profile')).toBeVisible();
  for (const tab of ['overview', 'market', 'missions']) {
    const b = page.locator(`#overlay nav.tabs button[data-v="${tab}"]`); if (await b.count()) await b.click();
    await expect(page.locator('#st-profile')).toBeVisible();
    expect(await hudProblems(page, `desktop station screen ${tab}`, [...OVERLAY_SELECTORS, '#st-profile > *'])).toEqual([]);
  }
  mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: `${OUT}/docked-window-desktop.png`, timeout: 120_000 });
});
