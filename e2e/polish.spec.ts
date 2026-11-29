import { test, expect, Page } from '@playwright/test';

// ISL-49: labelled HUD bars, ammo and power without a target, an untarget control, and no overlap at 360x640.
type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Spawns an inert dummy ship 400 gu ahead and locks it: NPC traffic comes and goes, so a real ship is not a stable target. */
const lockSomething = (page: Page) => page.evaluate(() => {
  const w = (window as any).__game.world, a = w.arena, p = w.player;
  const def = w.ships.find((x: any) => !x.isPlayer).def;
  const d = a.makeShip(def, [], 'independent', 'Dummy', null); d.x = p.x + 400; d.z = p.z; d.vx = d.vz = 0;
  a.target = d; return !!w.target;
});
const lockAndShow = async (page: Page) => { expect(await lockSomething(page)).toBe(true); await expect(page.locator('#tgt')).toBeVisible(); };

async function start(page: Page, vp: { width: number; height: number }, touch: boolean) {
  await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); localStorage.setItem('driftline.hudkey.seen', '1'); } catch { /* ignore */ } });
  await page.setViewportSize(vp);
  await page.goto('http://localhost:5191/?debug');
  await page.getByText('New game').click();
  await page.waitForFunction(() => (window as any).__game);
  if (touch) await page.evaluate(() => { (window as any).__game.world.input.touchAim = true; });
}

for (const vp of [{ name: 'portrait', width: 360, height: 640 }, { name: 'desktop', width: 1280, height: 720 }]) {
  test(`HUD bars are labelled, ammo shows with no target, untarget works, nothing overlaps (${vp.name})`, async ({ page }, info) => {
    test.setTimeout(240_000);
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await start(page, vp, vp.name === 'portrait');
    await page.waitForTimeout(1500);
    // every status bar carries a text label
    const labels = await page.locator('#stat .hb .bl').allTextContents();
    expect(labels).toEqual(['SHLD', 'HULL', 'PWR', 'FUEL', 'DV']);
    // ammo and power are up before anything is targeted
    expect(await page.evaluate(() => (window as any).__game.world.target)).toBeNull();
    await expect(page.locator('#cmb-sum')).toBeVisible();
    await expect(page.locator('#cmb-sum')).toContainText('AMMO');
    await expect(page.locator('#cmb-sum')).toContainText('PWR');
    // target something, then clear it with the on-screen button
    await lockAndShow(page);
    await expect(page.locator('#tgt')).toBeVisible();
    // #btns is a right-aligned column whose container box spans the screen, so test its buttons, not the container.
    const sels = ['#stat', '#menu-btn', '#radar', '#cmb', '#tgt', '#navbox'];
    const boxes: Record<string, Box> = {};
    for (const s of sels) { const l = page.locator(s).first(); if (await l.isVisible()) boxes[s] = (await l.boundingBox())!; }
    for (const [i, l] of (await page.locator('#btns button').all()).entries()) if (await l.isVisible()) boxes[`#btns button ${i}`] = (await l.boundingBox())!;
    const ks = Object.keys(boxes);
    for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) expect(overlaps(boxes[ks[i]], boxes[ks[j]]), `${ks[i]} overlaps ${ks[j]}`).toBe(false);
    await page.screenshot({ path: info.outputPath(`polish-${vp.name}-target.png`) });
    await page.locator('#t-x').click();
    expect(await page.evaluate(() => (window as any).__game.world.target)).toBeNull();
    await expect(page.locator('#tgt')).toBeHidden();
    // keyboard: X also clears
    await lockAndShow(page);
    await page.keyboard.press('x');
    expect(await page.evaluate(() => (window as any).__game.world.target)).toBeNull();
    expect(errors).toEqual([]);
  });
}

test('first-run key toast does not cover the combat HUD at 360x640', async ({ page }, info) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); localStorage.removeItem('driftline.hudkey.seen'); } catch { /* ignore */ } });
  await page.goto('http://localhost:5191/?debug');
  await page.getByText('New game').click();
  // the key toast waits for the tutorial coach line to clear; first show the overlap-prone state, then skip the tutorial
  await expect(page.locator('#coach')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(3500);
  await expect(page.locator('#toast div', { hasText: 'SHLD shield' })).toHaveCount(0);
  await page.locator('#coach-skip').click();
  const toast = page.locator('#toast div', { hasText: 'SHLD shield' });
  await expect(toast).toBeVisible({ timeout: 10_000 });
  // let the tutorial-skip toasts fade, then tapping the bars shows the key toast alone, as a player sees it
  await expect(page.locator('#toast div')).toHaveCount(0, { timeout: 30_000 });
  await page.locator('#stat').click();
  await expect(toast).toBeVisible();
  const tb = (await toast.boundingBox())!;
  await page.screenshot({ path: info.outputPath('after-portrait-flight.png') });
  const others = ['#cmb', '#radar', '#navbox', '#menu-btn', '#stat', '#btns button'];
  for (const s of others) for (const l of await page.locator(s).all()) if (await l.isVisible()) expect(overlaps(tb, (await l.boundingBox())!), `toast overlaps ${s}`).toBe(false);
});

test('mouse input after touch turns aim assist back off', async ({ page }) => {
  test.setTimeout(240_000);
  await start(page, { width: 1280, height: 720 }, true);
  expect(await page.evaluate(() => (window as any).__game.world.input.touchAim)).toBe(true);
  await page.mouse.move(600, 300); await page.mouse.down(); await page.mouse.up();
  expect(await page.evaluate(() => (window as any).__game.world.input.touchAim)).toBe(false);
});
