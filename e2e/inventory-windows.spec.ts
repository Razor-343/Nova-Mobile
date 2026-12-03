import { test, expect, Page, Locator } from '@playwright/test';

// ISL-149 (Addendum E7): EVE-style inventory windows. Drag a stack from the hold to storage, split a stack, refuse an over-capacity drop,
// at desktop and phone sizes. Runs against the dev server (window.__game). The rules are tested in tests/assets/containers.test.ts;
// these check the windows really wire drag and drop to them.
const PORT = process.env.E2E_DEV_PORT ?? 5191;
const URL = `http://localhost:${PORT}/?debug`;
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) { await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }
async function dockAtMarket(page: Page): Promise<string> {
  const id = await page.evaluate(() => {
    const w = (window as any).__game.world; const b = w.det.bodies.find((x: any) => x.kind === 'station' && x.sites.some((s: any) => s.services.includes('market')));
    if (!b) return ''; w.player.x = b.x + b.radius + 60; w.player.z = b.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false; return b.sites[0].id;
  });
  expect(id, 'a station with a market').not.toBe('');
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && c.label === 'DOCK'; });
  await page.locator('#k-ctx').click();
  await expect(page.locator('#overlay button[data-a="depart"]')).toBeVisible();
  await page.locator('#overlay [data-a="tab"][data-v="storage"]').click();
  return id;
}
const setCargo = (page: Page, cargo: Record<string, number>) => page.evaluate(c => { (window as any).__game.P().cargo = c; }, cargo);
const held = (page: Page, id: string) => page.evaluate(c => (window as any).__game.P().cargo[c] || 0, id);
const stored = (page: Page, site: string, id: string) => page.evaluate(([s, c]) => ((window as any).__game.P().assets.storage[s]?.cargo ?? {})[c] || 0, [site, id]);
const pane = (page: Page, container: string) => page.locator(`.inv-win.open .inv-pane[data-container="${container}"]`);
const item = (page: Page, container: string, key: string) => pane(page, container).locator(`.inv-item[data-key="${key}"]`);
async function openWindows(page: Page, site: string) {
  const vp = page.viewportSize()!;
  // Phones open one swap sheet (storage paired with the hold); the sheet covers the station buttons, so one click is all there is.
  if (Math.min(vp.width, vp.height) >= 500) await page.locator('#overlay button[data-a="invopen"][data-v="hold"]').click();
  await page.locator(`#overlay button[data-a="invopen"][data-v="store|${site}"]`).click();
}
/** Evidence screenshot. CI's software GL times out compositing the overlay's backdrop blur over the live canvas at 1280x800, so drop the blur for the shot. */
async function shot(page: Page, path: string) {
  await page.addStyleTag({ content: '#overlay { backdrop-filter: none !important; }' });
  await page.screenshot({ path, timeout: 60_000 });
}
/** Mouse drag in small steps (the window starts a drag after a few pixels). */
async function drag(page: Page, from: Locator, to: Locator) {
  await from.scrollIntoViewIfNeeded(); // the phone lists are short, so a row can sit below the fold of its list
  const a = (await from.boundingBox())!, b = (await to.boundingBox())!;
  await page.mouse.move(a.x + 40, a.y + a.height / 2); await page.mouse.down(); // on the icon, clear of the row's move button
  await page.mouse.move(a.x + 52, a.y + a.height / 2 + 12, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 }); await page.mouse.up();
}

for (const [label, size] of [['desktop 1280x800', { width: 1280, height: 800 }], ['phone portrait 390x844', { width: 390, height: 844 }], ['phone landscape 844x390', { width: 844, height: 390 }]] as const) {
  test.describe(label, () => {
    test.use({ viewport: size });

    test('drag the hold to storage, split a stack, refuse an over-capacity drop', async ({ page }, info) => {
      const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
      await start(page); const site = await dockAtMarket(page); await setCargo(page, { food: 20 });
      await openWindows(page, site);
      await expect(pane(page, 'hold')).toBeVisible(); await expect(pane(page, `store|${site}`)).toBeVisible();
      await expect(item(page, 'hold', 'c:food')).toBeVisible();
      await shot(page, info.outputPath('windows-open.png'));

      // whole stack, hold to storage
      await drag(page, item(page, 'hold', 'c:food'), pane(page, `store|${site}`).locator('.inv-list'));
      expect(await held(page, 'food')).toBe(0); expect(await stored(page, site, 'food')).toBe(20);
      await expect(item(page, `store|${site}`, 'c:food')).toBeVisible();

      // split: move 5 of the 20 back
      await pane(page, `store|${site}`).locator('.inv-amt input').fill('5');
      await drag(page, item(page, `store|${site}`, 'c:food'), pane(page, 'hold').locator('.inv-list'));
      expect(await held(page, 'food')).toBe(5); expect(await stored(page, site, 'food')).toBe(15);

      // over capacity: 100 t of helium-3 (about 1,700 m³) is far more than 1,000 m³. The hold only carries 29 t, so the helium is added now, after the split above needed the room.
      await setCargo(page, { food: 5, helium: 100 }); await expect(item(page, 'hold', 'c:helium')).toBeVisible();
      await drag(page, item(page, 'hold', 'c:helium'), pane(page, `store|${site}`).locator('.inv-list'));
      expect(await held(page, 'helium')).toBe(100); expect(await stored(page, site, 'helium')).toBe(0);
      await expect(pane(page, `store|${site}`).locator('.inv-msg')).toContainText(/full/i);
      await shot(page, info.outputPath('windows-refused.png'));
      expect(errors).toEqual([]);
    });
  });
}

test.describe('desktop windows', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('multi-select, search, icon view, keyboard move, dock and remembered layout', async ({ page }) => {
    await start(page); const site = await dockAtMarket(page); await setCargo(page, { food: 3, water: 4, medicine: 2 });
    await openWindows(page, site);
    const hold = pane(page, 'hold');
    // search and filter
    await hold.locator('.inv-q').fill('wat'); await expect(hold.locator('.inv-item')).toHaveCount(1); await hold.locator('.inv-q').fill('');
    await hold.locator('.inv-kind').selectOption('module'); await expect(hold.locator('.inv-item')).toHaveCount(0); await hold.locator('.inv-kind').selectOption('all');
    // icon view
    await hold.locator('[data-inv="mode"]').click(); await expect(hold.locator('.inv-list')).toHaveAttribute('data-view', 'icon');
    await hold.locator('[data-inv="mode"]').click();
    // multi-select with ctrl, then drag both
    await item(page, 'hold', 'c:food').click(); await item(page, 'hold', 'c:water').click({ modifiers: ['Control'] });
    await expect(hold.locator('.inv-item[aria-selected="true"]')).toHaveCount(2);
    await drag(page, item(page, 'hold', 'c:food'), pane(page, `store|${site}`).locator('.inv-list'));
    expect(await held(page, 'food')).toBe(0); expect(await held(page, 'water')).toBe(0); expect(await held(page, 'medicine')).toBe(2);
    expect(await stored(page, site, 'water')).toBe(4);
    // keyboard: arrow to the remaining stack, Enter sends it to the other window
    await hold.locator('.inv-list').focus(); await item(page, 'hold', 'c:medicine').focus(); await page.keyboard.press('Enter');
    expect(await held(page, 'medicine')).toBe(0); expect(await stored(page, site, 'medicine')).toBe(2);
    // dock left, and the layout is remembered per orientation
    await pane(page, 'hold').locator('xpath=ancestor::div[contains(@class,"inv-win")]').locator('button[aria-label="Dock to the left"]').click();
    const saved = await page.evaluate(() => localStorage.getItem('driftline.settings.hudLayout') || '');
    expect(saved).toContain('inv-hold');
  });
});
