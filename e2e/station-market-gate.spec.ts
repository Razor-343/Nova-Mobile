import { test, expect, Page } from '@playwright/test';

// ISL-193: the storage tab of a player station that has no finished core. Buying is disabled with a plain reason, on a phone portrait viewport.
test.use({ viewport: { width: 390, height: 844 } });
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

test('unbuilt station: the storage tab is locked with the reason and offers no property (phone portrait)', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await parkAtClaimable(page);
  await page.evaluate(() => { (window as any).__game.P().credits = 2_000_000; });
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && !!c.label; });
  for (let i = 0; i < 6; i++) { const h = page.locator('#overlay button[data-a="hailfight"]'); if (await h.count()) await h.click(); try { await page.locator('#k-ctx').click({ timeout: 4000 }); break; } catch (e) { if (i === 5) throw e; } }
  await card(page, 'bclaim', 'orbit').click();
  await card(page, 'bclaimgo', 'orbit').click(); // main now confirms the claim in a name prompt
  await page.locator('#overlay .card.yours button[data-a="land"]', { hasText: 'Set course' }).click();
  await page.waitForFunction(() => { const w = (window as any).__game.world; return w.autopilot && !!w.nav?.holding; });
  await page.evaluate(() => {
    const w = (window as any).__game.world, b = w.det.bodies.find((x: any) => x.holding), p = w.player;
    p.x = b.x + b.radius + 80; p.z = b.z; p.vx = p.vz = 0; w.autopilot = false; w.cruise = false;
  });
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.label === 'DOCK' && !!c.body?.holding; });
  await page.locator('#k-ctx').click();
  await page.locator('#overlay [data-a="tab"][data-v="storage"]').click();
  await expect(page.locator('#overlay')).toContainText('Station under construction: the market opens when the core hub is complete.');
  await expect(page.locator('#overlay [data-locked="storage"]')).toContainText('Storage opens when the core hub is built.');
  await expect(card(page, 'slotbuy')).toHaveCount(0); // property is never sold at your own station
  await expect(page.locator('#overlay')).not.toContainText('Property here');
  await page.screenshot({ path: 'docs/screenshots/isl-193/storage-unbuilt-portrait.png' });
  expect(errors).toEqual([]);
});
