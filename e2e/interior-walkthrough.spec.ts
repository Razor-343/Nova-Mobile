// ISL-198: first-person interiors on a real (software) WebGL context.
//  - dock -> your ship in first person -> walk to the airlock -> cross into the station -> open the mission board -> leave;
//    GPU resource counts return to the baseline and the galaxy clock advanced during the visit;
//  - screenshots (docs/screenshots/isl-198), phone portrait and desktop: frigate, hauler and carrier interiors in first person, a sparse frontier station
//    and a busy core-world station.
import { test, expect, devices, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

test.use({ ...devices['Pixel 5'] }); // phone portrait (393x851, touch); the desktop screenshots resize the viewport
const PORT = process.env.E2E_DEV_PORT ?? 5191;
const OUT = 'docs/screenshots/isl-198';
const frame = (page: Page) => page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const counts = (page: Page) => page.evaluate(() => { const c = (window as any).__game.world.gpuCounts(); return { geometries: c.geometries, textures: c.textures, programs: c.programs }; });
const days = (page: Page) => page.evaluate(async () => (await import('/src/sim/clock.ts')).galaxyDays());
async function start(page: Page) { await page.goto(`http://localhost:${PORT}/?debug`); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }
/** Render until the lazily created exterior resources stop growing, so the leak baseline is stable. */
const settle = (page: Page) => page.evaluate(() => { const w = (window as any).__game.world; const key = () => { const c = w.gpuCounts(); return `${c.geometries}/${c.textures}/${c.programs}`; }; let last = '', still = 0; for (let i = 0; i < 600 && still < 8; i++) { w.render(0.016); const k = key(); still = k === last ? still + 1 : 0; last = k; } });

test('dock, first person aboard, walk to the airlock, cross into the station, mission board, leave: no leak, the clock ran', async ({ page }, info) => {
  test.setTimeout(240_000);
  await start(page);
  await page.evaluate(() => { const g = (window as any).__game; g.interior.viewMode('first'); g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
  await page.waitForFunction(() => (window as any).__game.world.context.label === 'DOCK', null, { timeout: 15_000 });
  await settle(page); const baseline = await counts(page), day0 = await days(page);

  // Aboard, in first person: the camera is at the eye, the reticle is up, the body is not drawn.
  await expect(page.locator('#k-interior')).toBeVisible({ timeout: 8000 });
  await page.locator('#k-interior').click(); await page.locator('#i-pick-ship').click(); await expect(page.locator('#interior')).toBeVisible();
  expect(await page.evaluate(() => { const v = (window as any).__game.interior.view(); return [v.layout.kind, v.firstPerson, v.zeroG]; })).toEqual(['ship', true, false]);
  await expect(page.locator('#i-reticle')).toBeVisible();

  // Walk to the airlock: face it and hold W until the use button offers it.
  await page.evaluate(async () => {
    const v = (window as any).__game.interior.view(), { airlockOf } = await import('/src/interior/aim.ts'), a = airlockOf(v.layout);
    v.avatar.yaw = Math.atan2((a.y + 0.5) * 2 - v.avatar.z, (a.x + 0.5) * 2 - v.avatar.x); v.avatar.pitch = -0.1;
  });
  const act = page.locator('#i-act');
  await page.keyboard.down('w'); await expect(act).toContainText(/airlock/i, { timeout: 20_000 }); await page.keyboard.up('w');
  const walked = await page.evaluate(() => { const v = (window as any).__game.interior.view(), s = v.layout.spawn; return Math.hypot(v.avatar.x - (s.x + 0.5) * 2, v.avatar.z - (s.y + 0.5) * 2); });
  expect(walked, 'the avatar walked, it was not teleported').toBeGreaterThan(0.5);
  await page.screenshot({ path: `${OUT}/airlock-phone.png` }).catch(() => { }); // diagnostic only
  await act.click();

  // Across: the station interior, the ship's view disposed (one interior at a time).
  await expect.poll(() => page.evaluate(() => (window as any).__game.interior.view()?.layout.kind)).toBe('station');
  expect(await page.evaluate(() => document.querySelectorAll('#interior').length)).toBe(1);
  // The mission board, by the reticle: stand back from the counter and look at it.
  await page.evaluate(() => {
    const v = (window as any).__game.interior.view(), l = v.layout, p = l.points.find((q: any) => q.tab === 'missions');
    const cy = l.walk[(p.y + 1) * l.w + p.x] ? p.y + 1 : p.y - 1, z = (cy + 0.5) * 2, tz = (p.y + 0.5) * 2;
    v.avatar.x = (p.x + 0.5) * 2; v.avatar.z = z; v.avatar.yaw = Math.atan2(tz - z, 0); v.avatar.pitch = Math.atan2(1.2 - 1.6, Math.abs(tz - z));
  });
  await expect(page.locator('#i-reticle.on')).toBeVisible({ timeout: 10_000 }); await expect(act).toContainText(/board/i);
  await act.click();
  await expect(page.locator('#overlay.open')).toBeVisible(); await expect(page.locator('#overlay nav.tabs button.on')).toHaveAttribute('data-v', 'missions');
  await page.locator('#overlay button[data-a="depart"]').click(); await expect(page.locator('#interior')).toBeVisible();

  // Leave.
  await page.locator('#i-exit').click(); await expect(page.locator('#interior')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__game.interior.view())).toBeNull();
  await settle(page); const after = await counts(page), day1 = await days(page);
  console.log('baseline', baseline, 'after', after, 'galaxy days', day0, '->', day1);
  expect(after).toEqual(baseline);
  expect(day1, 'the galaxy clock kept running while inside').toBeGreaterThan(day0);
  await info.attach('walkthrough', { body: JSON.stringify({ baseline, after, day0, day1 }), contentType: 'application/json' });
});

test('third person stays available from settings', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { const g = (window as any).__game; g.interior.viewMode('third'); g.world.player.vx = g.world.player.vz = 0; });
  expect(await page.evaluate(() => (window as any).__game.interior.enter('ship'))).toBe(true);
  expect(await page.evaluate(() => (window as any).__game.interior.view().firstPerson)).toBe(false);
  await expect(page.locator('#i-reticle')).toHaveCount(0);
  await page.evaluate(() => { const g = (window as any).__game; g.interior.exit(); g.interior.viewMode('first'); });
});

test.describe('screenshots', () => {
  mkdirSync(OUT, { recursive: true });
  const ships = [['frigate', 'warden'], ['hauler', 'colossus'], ['carrier', 'paramount']] as const;
  // Station profiles (ISL-195 fills these from the world model; here they are fixed so the two ends of the range are on screen).
  const stations = [
    { name: 'frontier-sparse', input: { kind: 'npc', id: 'rim', type: 'miningstation', faction: 'concord', services: ['market', 'repair', 'fuel', 'missions'], profile: { population: 0.08, upgrade: 0, security: 0.1, wealth: 0.1, faction: 'concord', condition: 'patched' } } },
    { name: 'core-busy', input: { kind: 'npc', id: 'core', type: 'tradehub', faction: 'concord', services: ['market', 'outfit', 'missions', 'repair', 'fuel', 'bar', 'carto'], profile: { population: 0.95, upgrade: 3, security: 0.95, wealth: 0.95, faction: 'concord', condition: 'clean' } } },
  ];
  for (const [label, viewport] of [['phone', devices['Pixel 5'].viewport], ['desktop', { width: 1280, height: 720 }]] as const) {
    test(`${label}: first-person ship and station screenshots`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(viewport);
      if (label === 'desktop') await (await page.context().newCDPSession(page)).send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
      await start(page); await page.waitForTimeout(8500); // the start-of-game toasts (welcome, dock hint) have faded
      for (const [name, hull] of ships) {
        const ok = await page.evaluate(async hull => {
          const g = (window as any).__game, P = g.P(), { SHIP } = await import('/src/data.ts'), { autoFit } = await import('/src/content/data/autofit.ts');
          (window as any).__keep ??= { ship: P.ship, mods: P.mods }; P.ship = hull; P.mods = autoFit(SHIP[hull], 3);
          g.world.player.vx = g.world.player.vz = 0; if (!g.interior.enter('ship')) return false;
          const v = g.interior.view(), l = v.layout; // on the spine, looking forward toward the bridge
          v.avatar.x = (l.spine.x0 + Math.min(4, l.spine.x1 - l.spine.x0)) * 2 + 1; v.avatar.z = (l.spine.y + 0.5) * 2; v.avatar.yaw = Math.PI; v.avatar.pitch = 0;
          return true;
        }, hull);
        expect(ok, name).toBe(true);
        await frame(page); await frame(page); await frame(page);
        await page.screenshot({ path: `${OUT}/${name}-${label}.png` });
        await page.evaluate(() => (window as any).__game.interior.exit());
      }
      await page.evaluate(() => { const k = (window as any).__keep, P = (window as any).__game.P(); if (k) { P.ship = k.ship; P.mods = k.mods; } });
      for (const s of stations) {
        expect(await page.evaluate(input => (window as any).__game.interior.enterSpec(input), s.input as any), s.name).toBe(true);
        await page.evaluate(() => { const v = (window as any).__game.interior.view(), l = v.layout; v.avatar.x = (l.spine.x1 - 1.5) * 2; v.avatar.z = (l.spine.y + 0.5) * 2; v.avatar.yaw = Math.PI; v.avatar.pitch = 0; });
        for (let i = 0; i < 20; i++) await frame(page); // let the crowd walk a little
        await page.screenshot({ path: `${OUT}/${s.name}-${label}.png` });
        await page.evaluate(() => (window as any).__game.interior.exit());
      }
    });
  }
});
