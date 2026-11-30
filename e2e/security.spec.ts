import { test, expect, Page } from '@playwright/test';

// ISL-70: security status in the real game. A high-sec system stays quiet for two minutes of flight, the galaxy map shows the
// security number (coloured by band, no "Threat" bar), and the route planner warns before a route enters low-sec or null-sec.
const URL = 'http://localhost:5191/?debug';
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) {
  await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
}

test('high-sec: jump in, fly two minutes, no hostile contacts; the map shows the security value', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  const run = await page.evaluate(async () => {
    const S = await import('/src/sim/game/security.ts'); const g = (window as any).__game; const P = g.P(), gal = g.galaxy();
    const sys = gal.find((s: any) => S.bandOfSystem(s.id) === 'high' && s.links.length && !s.capital);
    const from = sys.links[0]; P.sys = sys.id; P.pos = null; P.routeTo = null; g.world.load(sys.id, from);
    const a = g.world.arena; const toasts: string[] = []; a.on.toast = (m: string) => toasts.push(m);
    let hostile = 0, maxHostile = 0;
    for (let i = 0; i < 2 * 60 * 60; i++) {
      a.step(1 / 60);
      if (i % 60 === 0) { hostile = a.ships.filter((s: any) => !s.isPlayer && !s.dead && a.hostile(a.player, s)).length; maxHostile = Math.max(maxHostile, hostile); }
    }
    return { sys: sys.id, name: sys.name, sec: S.securityOf(sys.id), maxHostile, toasts };
  });
  expect(run.sec).toBeGreaterThanOrEqual(0.5);
  expect(run.maxHostile).toBe(0);
  expect(run.toasts.filter(t => /Contacts dropping/.test(t))).toEqual([]);
  await page.keyboard.press('KeyM');
  const info1 = page.locator('#overlay .ginfo');
  await expect(info1).toBeVisible();
  await expect(info1.locator('.sec')).toHaveText(run.sec.toFixed(1));
  await expect(info1).not.toContainText('Threat'); await expect(info1).not.toContainText('threat');
  await page.screenshot({ path: info.outputPath('map-security.png') });
  expect(errors).toEqual([]);
});

test('the route planner warns before a route enters low-sec or null-sec, and not for a high-sec route', async ({ page }) => {
  await start(page);
  const picks = await page.evaluate(async () => {
    const S = await import('/src/sim/game/security.ts'); const g = (window as any).__game, gal = g.galaxy(), P = g.P();
    const risky = gal.find((s: any) => s.id !== P.sys && P.visited.length && S.securityOf(s.id) <= 0.4 && s.links.includes(P.sys));
    const safe = gal.find((s: any) => s.id !== P.sys && S.securityOf(s.id) >= 0.5 && s.links.includes(P.sys));
    return { risky: risky?.id ?? null, safe: safe?.id ?? null };
  });
  expect(picks.risky, 'a low-sec neighbour of the start').not.toBeNull(); expect(picks.safe, 'a high-sec neighbour of the start').not.toBeNull();
  for (const [id, warn] of [[picks.risky, true], [picks.safe, false]] as [number | null, boolean][]) {
    if (id === null) continue;
    await page.evaluate(async (target) => { const g = (window as any).__game; g.P().routeTo = target; }, id);
    await page.keyboard.press('KeyM');
    const panel = page.locator('#overlay .ginfo');
    await expect(panel).toBeVisible();
    if (warn) await expect(panel.locator('.warn', { hasText: /security space/ })).toBeVisible();
    else await expect(panel.locator('.warn', { hasText: /security space/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
  }
});
