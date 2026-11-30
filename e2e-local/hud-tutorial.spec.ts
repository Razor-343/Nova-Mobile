import { test, expect, Page } from '@playwright/test';

// ISL-42: the tutorial coach line must not collide with the HUD in portrait or landscape, at any cold-open step.
type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const waitStep = (page: Page, step: string) => page.waitForFunction((s) => (window as any).__game.P().tut.step === s, step, { timeout: 60000 });
async function holdUntilNext(page: Page, key: string, step: string) {
  await waitStep(page, step); await page.keyboard.down(key);
  try { await page.waitForFunction((s) => (window as any).__game.P().tut.step !== s, step, { timeout: 60000 }); } finally { await page.keyboard.up(key); }
}

for (const vp of [{ name: 'portrait', width: 390, height: 844 }, { name: 'landscape', width: 844, height: 390 }, { name: 'landscape-small', width: 667, height: 375 }, { name: 'desktop', width: 1280, height: 720 }]) {
  test(`coach line clears the HUD during the cold open (${vp.name})`, async ({ page }, info) => {
    test.setTimeout(240_000);
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } });
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:5391/?debug');
    await page.getByText('New game').click();
    await page.waitForFunction(() => (window as any).__game);
    const visible = async (sel: string) => (await page.locator(sel).count()) > 0 && (await page.locator(sel).first().isVisible());
    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
    const check = async (label: string) => {
      await expect(page.locator('#coach')).toBeVisible();
      const coach = await box('#coach');
      expect(coach.x, `${label}: inside the screen`).toBeGreaterThanOrEqual(0); expect(coach.x + coach.width).toBeLessThanOrEqual(vp.width);
      expect(coach.y).toBeGreaterThanOrEqual(0); expect(coach.y + coach.height).toBeLessThanOrEqual(vp.height);
      for (const sel of ['#stat', '#menu-btn', '#radar', '#btns', '#tgt', '#navbox', '#cmb']) {
        if (!(await visible(sel))) continue;
        expect(overlaps(coach, await box(sel)), `${label}: coach overlaps ${sel}`).toBe(false);
      }
      await page.screenshot({ path: info.outputPath(`coach-${vp.name}-${label}.png`) });
    };
    await check('steer');
    await holdUntilNext(page, 'ArrowLeft', 'steer'); await waitStep(page, 'thrust'); await check('thrust');
    await holdUntilNext(page, 'ArrowUp', 'thrust'); await waitStep(page, 'drift'); await waitStep(page, 'fire');
    await page.waitForTimeout(1500); await check('fire'); // raiders are in: target and combat panels are up
    expect(errors).toEqual([]);
  });
}
