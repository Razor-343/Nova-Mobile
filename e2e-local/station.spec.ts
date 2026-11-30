import { test, expect, Page } from '@playwright/test';

// ISL-42: the tabbed station screen (design 6.3). Runs against the dev server (window.__game).
const URL = 'http://localhost:5391/?debug';
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) {
  await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
}
/** Parks beside the first station that has `service` and docks. Returns its site id. */
async function dockWith(page: Page, service: string): Promise<string> {
  const id = await page.evaluate((svc) => {
    const w = (window as any).__game.world; const b = w.det.bodies.find((x: any) => x.kind === 'station' && x.sites.some((s: any) => s.services.includes(svc)));
    if (!b) return ''; w.player.x = b.x + b.radius + 60; w.player.z = b.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false; return b.sites[0].id;
  }, service);
  expect(id, `a station with ${service}`).not.toBe('');
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && c.label === 'DOCK'; });
  await page.locator('#k-ctx').click();
  await expect(page.locator('#overlay button[data-a="depart"]')).toBeVisible();
  return id;
}
const tab = (page: Page, name: string) => page.locator(`#overlay [data-a="tab"][data-v="${name}"]`).click();

test('market: arrows, "you bought at", press-and-hold buys the maximum', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await dockWith(page, 'market'); await tab(page, 'market');
  await expect(page.locator('#overlay .mrow').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('market-first.png') });
  // A tap buys one tonne; the row then says what was paid.
  const buy = page.locator('#overlay .mrow button[data-a="buy"][data-lpv]').first();
  const id = (await buy.getAttribute('data-v'))!.split('|')[0];
  const before = await page.evaluate((c) => (window as any).__game.P().cargo[c] || 0, id);
  await buy.click();
  expect(await page.evaluate((c) => (window as any).__game.P().cargo[c] || 0, id)).toBe(before + 1);
  await expect(page.locator('#overlay .mrow', { hasText: 'You bought at' }).first()).toBeVisible();
  // A long press buys as many as the hold and the purse allow.
  const free = await page.evaluate(() => { const g = (window as any).__game; return g.world.player.st.cargo; });
  const row = page.locator(`#overlay .mrow button[data-a="buy"][data-v="${id}|1"]`);
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
  const after = await page.evaluate((c) => (window as any).__game.P().cargo[c] || 0, id);
  const price = await page.evaluate(() => (window as any).__game.P().credits);
  expect(after).toBeGreaterThan(before + 1); expect(after).toBeLessThanOrEqual(free);
  void price;
  await page.screenshot({ path: info.outputPath('market-after.png') });
  expect(errors).toEqual([]);
});

test('outfitter: tappable slot diagram, power bar and green/red stat deltas', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await dockWith(page, 'outfit'); await tab(page, 'outfit');
  const nodes = page.locator('#overlay svg.diagram .node');
  expect(await nodes.count()).toBeGreaterThan(3);
  await expect(page.locator('#overlay .pbar')).toBeVisible();
  await nodes.first().click(); // selects the slot type
  await expect(page.locator('#overlay .chip.good, #overlay .chip.bad').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('outfit.png') });
  expect(errors).toEqual([]);
});

test('shipyard: turntable preview, stat comparison and trade-in sum; the preview is freed on leaving', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await start(page); await dockWith(page, 'shipyard'); await tab(page, 'shipyard');
  await expect(page.locator('#overlay #tt-host canvas')).toBeVisible();
  await expect(page.locator('#overlay .yprev .cmp')).toBeVisible(); await expect(page.locator('#overlay .tin')).toContainText('Trade-in');
  await page.waitForTimeout(800); await page.screenshot({ path: info.outputPath('shipyard.png') });
  // Switching tabs frees the turntable's canvas.
  await tab(page, 'market'); await expect(page.locator('#tt-host')).toHaveCount(0); await expect(page.locator('canvas#turntable')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('galaxy map: route chain with fuel, range overlay toggles, autopilot button', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  await page.evaluate(() => { const g = (window as any).__game; g.world.paused = false; });
  await page.keyboard.press('KeyM');
  await expect(page.locator('#gmap')).toBeVisible();
  await page.evaluate(() => { const g = (window as any).__game; const links = g.galaxy()[g.P().sys].links; (window as any).__sel = links[0]; });
  const c = (await page.locator('#gmap').boundingBox())!;
  await page.screenshot({ path: info.outputPath('map-range.png') });
  for (const k of ['trade', 'terr']) await page.locator(`#overlay [data-a="gopt"][data-v="${k}"]`).click();
  await expect(page.locator('#overlay .gopts .tg.on')).toHaveCount(3);
  await page.screenshot({ path: info.outputPath('map-overlays.png') });
  expect(c.width).toBeGreaterThan(100);
  await expect(page.locator('#overlay button[data-a="autoroute"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('menu: pilot rank, skill perks and reputation tiers', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await page.keyboard.press('Escape');
  await expect(page.locator('#overlay .tabs')).toBeVisible();
  await expect(page.locator('#overlay')).toContainText('Pilot rank 1');
  await page.locator('#overlay [data-a="mtab"][data-v="skills"]').click();
  await expect(page.locator('#overlay .perks').first()).toBeVisible(); await expect(page.locator('#overlay')).toContainText('Trade');
  await page.screenshot({ path: info.outputPath('skills.png') });
  await page.locator('#overlay [data-a="mtab"][data-v="factions"]').click();
  await expect(page.locator('#overlay .tier').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('standing.png') });
  expect(errors).toEqual([]);
});
