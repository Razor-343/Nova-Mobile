import { test, expect, Page } from '@playwright/test';

// ISL-142: the developer cheat menu. Runs against the dev server (window.__game). Opens through seven taps on the version number,
// teleports, adds credits and swaps the hull; every action goes through src/sim/game/cheats.ts.
const URL = 'http://localhost:5191/?debug';
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); localStorage.removeItem('driftline.dev'); } catch { /* ignore */ } }); });

async function start(page: Page) {
  await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
}

test('developer menu: seven taps open it; teleport, add credits, swap hull; the save is marked DEV', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  await expect(page.locator('#i-dev')).toBeHidden();
  await page.locator('#menu-btn').click(); await page.locator('#radial [data-h="menu"]').click();
  await page.locator('#overlay [data-a="mtab"][data-v="game"]').click();
  await expect(page.locator('#overlay button[data-a="cheatopen"]')).toHaveCount(0); // hidden until unlocked
  for (let i = 0; i < 7; i++) await page.locator('#overlay #ver').click();
  await page.locator('#overlay button[data-a="cheatopen"]').click();
  await expect(page.locator('#overlay h1')).toHaveText('Developer menu');

  // Teleport: search for a system by name and go to one of its bodies.
  const target = await page.evaluate(() => { const g = (window as any).__game; const h = g.galaxy().find((s: any) => s.id !== g.P().sys && !s.dark); return { id: h.id, name: h.name }; });
  await page.locator('#overlay [data-cz="q"]').fill(target.name);
  await page.locator('#overlay button[data-a="czsearch"]').click();
  await page.locator(`#overlay button[data-a="czpick"][data-v="${target.id}"]`).click();
  await page.locator('#overlay [data-cz="body"]').selectOption({ index: 1 });
  await page.locator('#overlay button[data-a="czgo"][data-v="body"]').click();
  await expect.poll(() => page.evaluate(() => (window as any).__game.P().sys)).toBe(target.id);
  await expect.poll(() => page.evaluate(() => (window as any).__game.world.det.sys.id)).toBe(target.id);

  // Credits.
  await page.locator('#overlay [data-a="czsec"][data-v="ship"]').click();
  await page.locator('#overlay [data-cz="credits"]').fill('777777');
  await page.locator('#overlay button[data-a="czcredits"]').click();
  expect(await page.evaluate(() => (window as any).__game.P().credits)).toBe(777777);

  // Hull swap.
  const hull = await page.evaluate(() => { const g = (window as any).__game; return g.P().ship === 'skiff' ? 'aegis' : 'skiff'; });
  await page.locator('#overlay [data-cz="hull"]').selectOption(hull);
  await page.locator('#overlay button[data-a="czhull"]').click();
  await expect.poll(() => page.evaluate(() => (window as any).__game.P().ship)).toBe(hull);

  // The save is marked, and the HUD says so.
  expect(await page.evaluate(() => (window as any).__game.P().dev)).toBe(true);
  await page.locator('#overlay button[data-a="cheatback"]').click();
  await page.locator('#overlay button[data-a="close"]').click();
  await expect(page.locator('#i-dev')).toBeVisible();
  expect(errors).toEqual([]);
});
