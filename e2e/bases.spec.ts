import { test, expect, Page } from '@playwright/test';

// ISL-27 (Addendum B5): the build-to-trade loop in the browser. Claim an orbit, build a core, a rig and a market from hauled
// materials, station crew, let the days run, see goods produced and sold, and find the station in the assets window.
// Runs against the dev server (window.__game). Travel and day skips are scripted; everything else is clicks.
const URL = `http://localhost:${process.env.E2E_DEV_PORT ?? 5191}/?debug`;
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) { await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }

/** Loads the first quiet, unpirated system with a claimable moon or planet, and parks beside that body. Returns its id. */
async function parkAtClaimable(page: Page): Promise<string> {
  const id = await page.evaluate(() => {
    const g = (window as any).__game, w = g.world, gal = g.galaxy(), P = g.P();
    for (let i = 0; i < gal.length; i++) {
      if (gal[i].danger > 0.2 || gal[i].faction === 'none') continue;
      const det = g.systemDetail(i); const b = det.bodies.find((x: any) => (x.kind === 'moon' || x.kind === 'planet') && x.sub !== 'gas' && x.sub !== 'icegiant' && Object.keys(x.res).length);
      if (!b) continue;
      if (i !== P.sys) { const from = P.sys; P.sys = i; P.pos = null; w.load(i, from); }
      const live = w.det.bodies[b.idx]; w.player.x = live.x + live.radius + 60; w.player.z = live.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false;
      return live.id as string;
    }
    return '';
  });
  expect(id, 'a claimable body').not.toBe('');
  return id;
}
const card = (page: Page, a: string, v?: string) => page.locator(`#overlay button[data-a="${a}"]${v !== undefined ? `[data-v="${v}"]` : ''}`);
const P = (page: Page, fn: string) => page.evaluate(`(() => { const P = window.__game.P(); return ${fn}; })()`);

test('claim, build, haul, staff, produce and sell: the station loop through the UI', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await parkAtClaimable(page);
  await page.evaluate(() => { (window as any).__game.P().credits = 2_000_000; });
  // Orbit screen: claim the orbit.
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && !!c.label; });
  for (let i = 0; i < 6; i++) { const h = page.locator('#overlay button[data-a="hailfight"]'); if (await h.count()) await h.click(); try { await page.locator('#k-ctx').click({ timeout: 4000 }); break; } catch (e) { if (i === 5) throw e; } }
  await expect(card(page, 'bclaim', 'orbit')).toBeVisible();
  await page.screenshot({ path: info.outputPath('claim.png') });
  await card(page, 'bclaim', 'orbit').click();
  expect(await P(page, 'P.bases.list.length')).toBe(1);
  // Land on the new station and open the Holding tab.
  const siteId = await P(page, 'P.bases.list[0].body + "/" + P.bases.list[0].id') as string;
  await page.locator(`#overlay button[data-a="land"][data-v="${siteId}"]`).click();
  await page.locator('#overlay [data-a="tab"][data-v="base"]').click();
  await expect(card(page, 'border', 'core')).toBeEnabled(); await expect(card(page, 'border', 'dock')).toBeDisabled();
  for (const m of ['core', 'rig', 'market']) { await card(page, 'border', m).click(); }
  await expect(page.locator('#overlay')).toContainText('Materials needed');
  await page.screenshot({ path: info.outputPath('holding-building.png') });
  // Haul: put each needed material in the hold (hauling trips are scripted), press Deliver, let a day pass.
  for (let trip = 0; trip < 20; trip++) {
    const left = await P(page, 'JSON.stringify(P.bases.list[0].modules.reduce((n, m) => { for (const k in m.need) n[k] = (n[k] || 0) + m.need[k]; return n; }, {}))') as string;
    const need = JSON.parse(left); const ids = Object.keys(need).sort(); if (!ids.length) break;
    const id = ids[0];
    await page.evaluate(({ id, q }) => { (window as any).__game.P().cargo = { [id]: q }; }, { id, q: Math.min(20, need[id]) });
    await page.locator('#overlay [data-a="tab"][data-v="storage"]').click(); await page.locator('#overlay [data-a="tab"][data-v="base"]').click();
    await card(page, 'bdeliver').first().click();
    await page.evaluate(() => { const g = (window as any).__game; g.P().day += 1; g.syncWorld(); });
  }
  await page.evaluate(() => { const g = (window as any).__game; g.P().day += 9; g.syncWorld(); });
  expect(await P(page, 'P.bases.list[0].modules.every((m) => m.state === "built")')).toBe(true);
  // Staff: crew aboard the ship, stationed with one click each.
  await page.evaluate(() => {
    const P = (window as any).__game.P();
    for (const role of ['engineer', 'engineer', 'quartermaster']) P.assets.crew.push({ id: 'e2e-' + P.assets.nextId++, name: role, portrait: 0, role, skill: 5, xp: 0, wage: 30, morale: 70, traits: [], ship: 'flag', at: P.bases.list[0].body + '/' + P.bases.list[0].id, hiredDay: P.day, unpaid: 0 });
  });
  await page.locator('#overlay [data-a="tab"][data-v="storage"]').click(); await page.locator('#overlay [data-a="tab"][data-v="base"]').click();
  while (await card(page, 'bstaff').count()) await card(page, 'bstaff').first().click();
  await expect(page.locator('#overlay')).toContainText('Running');
  // Produce and trade.
  const before = await P(page, 'P.bases.ledger.earned') as number;
  for (let i = 0; i < 20; i++) await page.evaluate(() => { const g = (window as any).__game; g.P().day += 1; g.syncWorld(); });
  expect(await P(page, 'P.bases.ledger.earned') as number).toBeGreaterThan(before);
  await page.locator('#overlay [data-a="tab"][data-v="storage"]').click(); await page.locator('#overlay [data-a="tab"][data-v="base"]').click();
  await page.screenshot({ path: info.outputPath('holding-running.png') });
  // The station is in the assets window, which opens from the main menu.
  await page.locator('#overlay button[data-a="depart"]').click();
  const orbit = page.locator('#overlay button[data-a="close"]', { hasText: 'Break orbit' }); if (await orbit.count()) await orbit.click();
  await page.keyboard.press('Escape'); await page.locator('#overlay [data-a="mtab"][data-v="assets"]').click();
  await page.locator('#overlay [data-a="akind"][data-v="outpost"]').click();
  await expect(page.locator('#overlay .asset').first()).toContainText('Station');
  await page.screenshot({ path: info.outputPath('assets-station.png') });
  expect(errors).toEqual([]);
});
