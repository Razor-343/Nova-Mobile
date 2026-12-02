import { test, expect, Page } from '@playwright/test';
import { evidence } from './evidence';

// ISL-55: station storage, the global assets window and the crew tab. Runs against the dev server (window.__game).
// The screenshots are records for the PR, not assertions: they go through `evidence()` (bounded, logged), because on the CI runner's
// software GL `page.screenshot` stalls for 30 s now and then with the page healthy (seen here, in campaign-flow and on other branches).
const URL = `http://localhost:${process.env.E2E_DEV_PORT ?? 5191}/?debug`;
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) {
  await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
}
async function dockWith(page: Page, service: string) {
  const id = await page.evaluate((svc) => {
    const w = (window as any).__game.world; const b = w.det.bodies.find((x: any) => x.kind === 'station' && x.sites.some((s: any) => s.services.includes(svc)));
    if (!b) return ''; w.player.x = b.x + b.radius + 60; w.player.z = b.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false; return b.sites[0].id;
  }, service);
  expect(id, `a station with ${service}`).not.toBe('');
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && c.label === 'DOCK'; });
  await page.locator('#k-ctx').click();
  await expect(page.locator('#overlay button[data-a="depart"]')).toBeVisible();
  return id as string;
}
const tab = (page: Page, name: string) => page.locator(`#overlay [data-a="tab"][data-v="${name}"]`).click();

test('unfitting stores the module (no auto-sell) and the assets window lists it by location', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await dockWith(page, 'outfit'); await tab(page, 'outfit');
  const before = await page.evaluate(() => { const P = (window as any).__game.P(); return { credits: P.credits, mods: P.mods.length }; });
  await page.locator('#overlay button[data-a="unfit"]').first().click();
  const after = await page.evaluate(() => { const P = (window as any).__game.P(); return { credits: P.credits, mods: P.mods.length, stored: Object.values(P.assets.storage).flatMap((s: any) => s.mods).length }; });
  expect(after.credits).toBe(before.credits); expect(after.mods).toBe(before.mods - 1); expect(after.stored).toBe(1);
  await tab(page, 'storage'); await expect(page.locator('#overlay')).toContainText('Modules in storage');
  await expect(page.locator('#overlay button[data-a="sfit"]').first()).toBeVisible();
  await evidence(page, info, 'storage');
  // The same station's storage shows up in the global assets window, opened from the main menu while docked or in flight.
  await page.locator('#overlay button[data-a="depart"]').click(); await page.keyboard.press('Escape');
  await page.locator('#overlay [data-a="mtab"][data-v="assets"]').click();
  await expect(page.locator('#overlay .asset').first()).toBeVisible(); await expect(page.locator('#overlay')).toContainText('Stored modules');
  await expect(page.locator('#overlay')).toContainText('Estimated total');
  await page.locator('#overlay [data-a="akind"][data-v="storage"]').click();
  await expect(page.locator('#overlay .asset')).toHaveCount(1);
  await evidence(page, info, 'assets');
  expect(errors).toEqual([]);
});

test('crew tab: hire, board and see the crew in the assets window', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await dockWith(page, 'bar'); await tab(page, 'crew');
  await page.evaluate(() => { (window as any).__game.P().credits = 1e6; });
  await page.locator('#overlay button[data-a="chire"]').first().click();
  expect(await page.evaluate(() => (window as any).__game.P().assets.crew.length)).toBe(1);
  await page.locator('#overlay button[data-a="cboard"]').first().click();
  expect(await page.evaluate(() => (window as any).__game.P().assets.crew[0].ship)).toBe('flag');
  await evidence(page, info, 'crew');
  await page.locator('#overlay button[data-a="depart"]').click(); await page.keyboard.press('Escape');
  await page.locator('#overlay [data-a="mtab"][data-v="assets"]').click();
  await page.locator('#overlay [data-a="akind"][data-v="crew"]').click();
  await expect(page.locator('#overlay .asset .row').first()).toContainText('aboard');
  expect(errors).toEqual([]);
});

test('storage is by volume: the free 1,000 m³ fills, then buying a hangar lot makes room', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); const siteId = await dockWith(page, 'outfit');
  await page.evaluate(() => { const P = (window as any).__game.P(); P.credits = 1e7; P.cargo = { food: 900 }; });
  await tab(page, 'outfit'); await tab(page, 'storage'); // re-render after seeding so the buttons reflect the new cargo
  const stored = () => page.evaluate((id) => (window as any).__game.P().assets.storage[id]?.cargo?.food ?? 0, siteId);
  await expect(page.locator('#overlay')).toContainText('1,000');
  await page.locator('#overlay button[data-a="sstash"]').first().click();
  const first = await stored();
  expect(first).toBeGreaterThan(0); expect(first).toBeLessThan(900); // 900 t of food is more than 1,000 m³
  expect(await page.evaluate(() => (window as any).__game.P().cargo.food)).toBe(900 - first);
  const credits = await page.evaluate(() => (window as any).__game.P().credits);
  await page.locator('#overlay button[data-a="slotbuy"][data-v="hangar"]').click();
  expect(await page.evaluate(() => (window as any).__game.P().credits)).toBeLessThan(credits);
  expect(await page.evaluate((id) => (window as any).__game.P().assets.storage[id].lots.length, siteId)).toBe(1);
  await page.locator('#overlay button[data-a="sstash"]').first().click();
  expect(await stored()).toBe(900);
  await page.screenshot({ path: info.outputPath('storage-lot.png') });
  expect(errors).toEqual([]);
});
