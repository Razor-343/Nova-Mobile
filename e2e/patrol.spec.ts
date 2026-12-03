import { test, expect, Page } from '@playwright/test';

// ISL-70 / ISL-197: patrol coverage in the real game. A Patrolled system stays quiet for two minutes of flight, the galaxy map shows the
// coverage percentage (coloured by band, with a key), and the route planner warns before a route leaves Patrolled space.
const URL = 'http://localhost:5191/?debug';
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'frontier'); } catch { /* ignore */ } }); });

async function start(page: Page) {
  await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
}

test('Patrolled: jump in, fly two minutes, no hostile contacts; the map shows the coverage value', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  const run = await page.evaluate(async () => {
    const S = await import('/src/sim/game/patrol.ts'); const g = (window as any).__game; const P = g.P(), gal = g.galaxy();
    const sys = gal.find((s: any) => S.bandOfSystem(s.id) === 'patrolled' && s.links.length && !s.capital);
    const from = sys.links[0]; P.sys = sys.id; P.pos = null; P.routeTo = null; g.world.load(sys.id, from);
    const a = g.world.arena; const toasts: string[] = []; a.on.toast = (m: string) => toasts.push(m);
    let hostile = 0, maxHostile = 0;
    for (let i = 0; i < 2 * 60 * 60; i++) {
      a.step(1 / 60);
      if (i % 60 === 0) { hostile = a.ships.filter((s: any) => !s.isPlayer && !s.dead && a.hostile(a.player, s)).length; maxHostile = Math.max(maxHostile, hostile); }
    }
    return { sys: sys.id, name: sys.name, sec: S.coverageOf(sys.id), maxHostile, toasts };
  });
  expect(run.sec).toBeGreaterThanOrEqual(0.6);
  expect(run.maxHostile).toBe(0);
  expect(run.toasts.filter(t => /Contacts dropping/.test(t))).toEqual([]);
  await page.keyboard.press('KeyM');
  const info1 = page.locator('#overlay .ginfo');
  await expect(info1).toBeVisible();
  await expect(info1.locator('.cov')).toHaveText(`${Math.round(run.sec * 100)}%`);
  await expect(info1).not.toContainText('Threat'); await expect(info1).not.toContainText('threat');
  await page.setViewportSize({ width: 390, height: 844 }); // phone portrait, for the PR evidence
  await info.attach('map-legend-and-system-panel', { body: await page.screenshot({ path: info.outputPath('map-coverage.png') }), contentType: 'image/png' });
  await info.attach('system-panel', { body: await info1.screenshot({ path: info.outputPath('system-panel.png') }), contentType: 'image/png' });
  expect(errors).toEqual([]);
});

test('the route planner warns before a route leaves Patrolled space, and not for a Patrolled route', async ({ page }, info) => {
  await start(page);
  // Fixture: the galaxy is seeded, so pick a system that has both a Frontier/Lawless and a Patrolled neighbour and stand the player there.
  const picks = await page.evaluate(async () => {
    const S = await import('/src/sim/game/patrol.ts'); const g = (window as any).__game, gal = g.galaxy(), P = g.P();
    for (const s of gal) {
      const risky = s.links.find((l: number) => S.coverageOf(l) < 0.6), safe = s.links.find((l: number) => S.coverageOf(l) >= 0.6);
      if (risky !== undefined && safe !== undefined) { P.sys = s.id; return { risky, safe }; }
    }
    return { risky: null, safe: null };
  });
  expect(picks.risky, 'a system with a Frontier/Lawless neighbour').not.toBeNull(); expect(picks.safe, 'a system with a Patrolled neighbour').not.toBeNull();
  for (const [id, warn] of [[picks.risky, true], [picks.safe, false]] as [number | null, boolean][]) {
    if (id === null) continue;
    await page.evaluate(async (target) => { const g = (window as any).__game; g.P().routeTo = target; }, id);
    await page.keyboard.press('KeyM');
    const panel = page.locator('#overlay .ginfo');
    await expect(panel).toBeVisible();
    if (warn) await page.setViewportSize({ width: 390, height: 844 });
    if (warn) await info.attach('route-warning', { body: await page.screenshot({ path: info.outputPath('route-warning.png') }), contentType: 'image/png' });
    if (warn) await expect(panel.locator('.warn', { hasText: /Route enters/ })).toHaveCount(1); // present in the panel (this box has no fonts, so text boxes have no height)
    else await expect(panel.locator('.warn', { hasText: /Route enters/ })).toHaveCount(0);
    await page.locator('#overlay button[data-a="close"]').click({ force: true }); await expect(page.locator('#overlay .ginfo')).toHaveCount(0); // closed, so the next target re-selects
  }
});
