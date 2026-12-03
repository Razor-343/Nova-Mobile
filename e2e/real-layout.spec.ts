// ISL-63 (AC9 e2e): a new game flies the real star-system layout. Fly an in-system cruise trip between two planets and
// read the HUD: the zone, distances in km / AU / light-time, the cruise state and speed; arrive in orbit range. Then the
// system chart (belts, gaps, boundaries, "not to scale") and a flight through a belt, as screenshots in portrait and
// landscape for the PR (docs/screenshots/isl-63/). Cruise runs on the one galaxy clock at 1x: the trip takes real time.
import { test, expect, Page } from '@playwright/test';
import { copyFileSync, mkdirSync } from 'node:fs';

const OUT = 'docs/screenshots/isl-63';
/** Saves a PR screenshot, with a copy in the test's output folder so CI's playwright-results artifact carries it. */
async function shot(page: Page, name: string) {
  const path = `${OUT}/${name}.png`; await page.screenshot({ path }); copyFileSync(path, test.info().outputPath(`${name}.png`));
}
const VIEWS = { landscape: { width: 844, height: 390 }, portrait: { width: 390, height: 844 } } as const;

async function boot(page: Page, view: keyof typeof VIEWS) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize(VIEWS[view]);
  await page.goto('http://localhost:5191/?debug');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('driftline.settings.quality', 'medium'); });
  await page.reload();
  await page.getByText('Skip tutorial').click();
  await page.waitForFunction(() => (window as any).__game, null, { timeout: 60_000 });
  await page.waitForTimeout(800);
  return errors;
}
const hud = (page: Page) => page.evaluate(() => {
  const t = (id: string) => document.getElementById(id)?.textContent ?? '';
  return { cz: t('i-cz'), zone: t('i-zone'), sp: t('i-sp'), nav: t('n-sub'), ctx: t('k-ctx-l') };
});

test('a cruise trip between two planets shows the zone and distance readouts and arrives in orbit range', async ({ page }) => {
  test.setTimeout(480_000);
  const errors = await boot(page, 'landscape');
  expect(await page.evaluate(() => (window as any).__game.P().layout)).toBe('real');
  // The closest pair of landable planets in the galaxy (a cruise trip grows with the log of the distance), start beside the first.
  const pick = await page.evaluate(() => {
    const g = (window as any).__game; let best: { sys: number; a: string; b: string; gap: number } | null = null;
    for (const s of g.galaxy()) {
      const ws = g.systemDetail(s.id).bodies.filter((b: any) => b.realKind === 'planet' && b.sub !== 'gas' && b.sub !== 'icegiant');
      for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) {
        const gap = Math.hypot(ws[i].x - ws[j].x, ws[i].z - ws[j].z) - ws[i].radius - ws[j].radius;
        if (!best || gap < best.gap) best = { sys: s.id, a: ws[i].id, b: ws[j].id, gap };
      }
    }
    return best!;
  });
  await page.evaluate(({ sys, a, b }) => {
    const g = (window as any).__game, P = g.P(), w = g.world;
    const from = g.systemDetail(sys).bodies.find((x: any) => x.id === a);
    P.sys = sys; P.frame = a; P.pos = { x: from.radius + 600, z: 0 }; w.load(sys);
    w.ships.filter((s: any) => !s.isPlayer).forEach((s: any) => { s.dead = true; }); w.arena.ambient = false;
    w.nav = w.det.bodies.find((x: any) => x.id === b); w.autopilot = true;
  }, pick);
  const seen = { cruise: false, zone: '', sp: '', nav: '' };
  mkdirSync(OUT, { recursive: true });
  const t0 = Date.now();
  for (;;) {
    await page.waitForTimeout(1000);
    const h = await hud(page);
    if (h.cz === 'CRUISE' && !seen.cruise) {
      seen.cruise = true; seen.zone = h.zone; seen.sp = h.sp; seen.nav = h.nav;
      await page.waitForTimeout(2500); await shot(page, `cruise-landscape`);
    }
    if (!(await page.evaluate(() => (window as any).__game.world.autopilot))) break;
    expect(Date.now() - t0, 'trip still running').toBeLessThan(420_000);
  }
  console.log('TRIP', JSON.stringify({ pick, seconds: (Date.now() - t0) / 1000, seen }));
  expect(seen.cruise).toBe(true);
  expect(seen.zone).toMatch(/^(Planetary zone|Heliosphere) · .*(AU|km) · .*light/);
  expect(seen.sp).toMatch(/(km\/s| c)$/);
  expect(seen.nav).toMatch(/(km|AU)/);
  await expect(page.locator('#k-ctx-l')).toHaveText('ORBIT', { timeout: 10_000 });
  await shot(page, `arrived-landscape`);
  expect(errors).toEqual([]);
});

for (const view of ['portrait', 'landscape'] as const) test(`real-layout HUD, system chart and a belt (${view})`, async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await boot(page, view);
  mkdirSync(OUT, { recursive: true });
  // At the start: beside the capital's trade hub, the zone readout under the speed.
  await expect(page.locator('#i-zone')).toContainText(/Planetary zone · /, { timeout: 10_000 });
  await shot(page, `hud-${view}`);
  // The system chart: boundaries listed with light-time, the chart drawn.
  await page.keyboard.press('KeyN');
  await expect(page.getByText('Heliopause')).toBeVisible();
  await expect(page.getByText('Gravitational edge')).toBeVisible();
  await expect(page.getByText(/bodies drawn far larger than true scale/)).toBeVisible();
  const chart = page.locator('#smap'); await expect(chart).toBeVisible();   // the 3D system map (ISL-147)
  expect((await chart.boundingBox())!.width).toBeGreaterThan(200);
  await shot(page, `chart-${view}`);
  // ISL-147: the 3D map. A tap on empty space picks a coordinate (a tap on a body focuses it instead, so try the corners), and
  // Set course flies there.
  for (const [fx, fy] of [[0.92, 0.1], [0.08, 0.9], [0.92, 0.9], [0.08, 0.1], [0.5, 0.06]]) {
    const box = (await page.locator('#smap').boundingBox())!;
    await page.locator('#smap').click({ position: { x: box.width * fx, y: box.height * fy } });
    if (await page.locator('[data-a="smgo"]').count()) break;
  }
  await page.locator('[data-a="smgo"]').click(); await page.waitForTimeout(300);
  const picked = await page.evaluate(() => (window as any).__game.world.arena.activeNavPoint?.name ?? '');
  expect(picked).toMatch(/^(Coordinate|Point in) /);
  await page.keyboard.press('KeyN'); await expect(page.locator('#smap')).toBeVisible();
  await page.locator('[data-a="close"]').first().click(); await page.waitForTimeout(300);
  // A system with a main belt: fly into a dense patch; mineable rocks and the belt's scenery rocks show around the ship.
  const inBelt = await page.evaluate(() => {
    const g = (window as any).__game, P = g.P(), w = g.world;
    const s = g.galaxy().find((x: any) => g.systemDetail(x.id).bodies.some((b: any) => b.realKind === 'patch' && b.id.includes(':bmain')));
    const patch = g.systemDetail(s.id).bodies.find((b: any) => b.realKind === 'patch' && b.id.includes(':bmain'));
    P.sys = s.id; P.frame = patch.id; P.pos = { x: 0, z: 0 }; w.load(s.id);
    w.ships.filter((x: any) => !x.isPlayer).forEach((x: any) => { x.dead = true; }); w.arena.ambient = false;
    return patch.name;
  });
  await page.waitForTimeout(1500);
  const st = await page.evaluate(() => { const w = (window as any).__game.world; return { roids: w.roids.length, belt: w.arena.real.beltAt(w.player.x, w.player.z)?.belt.name ?? '' }; });
  expect(st.roids).toBeGreaterThanOrEqual(4); expect(st.belt).not.toBe('');
  await expect(page.locator('#i-zone')).toContainText(st.belt);
  await shot(page, `belt-${view}`);
  console.log('BELT', view, inBelt, JSON.stringify(st));
  // ISL-147: the overview lists the belts; each row flies to the belt's named entry point.
  await page.keyboard.press('KeyN'); await expect(page.getByText('Belts and rings')).toBeVisible();
  await page.locator('[data-a="bcourse"]').first().click(); await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).__game.world.arena.activeNavPoint?.name ?? '')).toMatch(/ entry$/);
  expect(errors).toEqual([]);
});
