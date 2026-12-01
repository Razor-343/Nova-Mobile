import { test, expect, Page } from '@playwright/test';

// ISL-66 (Addendum D3): industry jobs in the real app. Queue a refining job from the Jobs tab while the ship is in cruise, move the
// wall clock forward, and collect the alloys; then close the app with a job running and find it finished on reopening.
const URL = `http://localhost:${process.env.E2E_DEV_PORT ?? 5191}/?debug`;
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) { await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }
const btn = (page: Page, a: string, v?: string) => page.locator(`#overlay button[data-a="${a}"]${v !== undefined ? `[data-v="${v}"]` : ''}`);
async function openJobs(page: Page) { await page.keyboard.press('Escape'); await btn(page, 'mtab', 'jobs').click(); }
/** Fits a refinery, loads ore and credit, and returns nothing: the job is then queued with real clicks. */
async function prepare(page: Page) {
  await page.evaluate(async () => {
    const { MODULE } = await import('/src/content/tables.ts'); const P = (window as any).__game.P();
    P.mods.push(Object.keys(MODULE).find(k => (MODULE as any)[k].s.refine !== undefined && (MODULE as any)[k].size <= 1)!);
    P.cargo.ferrous = 8;
  });
}

test('queue a refining job in cruise, advance the clock, collect the alloys', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await prepare(page);
  await page.evaluate(() => { (window as any).__game.world.cruise = true; }); // under way: the menu is still there
  await openJobs(page);
  await expect(page.locator('#overlay')).toContainText('Jobs run on the real clock');
  await btn(page, 'jqueue', 'refine-ferrous').click();
  await expect(page.locator('#overlay [data-job] [data-jstate="running"]')).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).__game.P().cargo.ferrous)).toBe(4); // the ore was taken when the job was queued
  await expect(btn(page, 'jcollect')).toBeDisabled();
  // an hour later (a real hour, wall time): the job is done and the tab shows it without any action
  await page.evaluate(async () => { const C = await import('/src/sim/clock.ts'); const real = Date.now; C.setWallClock(() => real() + 3_600_000); });
  await expect(page.locator('#overlay [data-job] [data-jstate="done"]')).toHaveCount(1, { timeout: 5000 });
  await btn(page, 'jcollect').click();
  expect(await page.evaluate(() => (window as any).__game.P().cargo.alloys)).toBe(3);
  expect(await page.evaluate(() => (window as any).__game.P().jobs.list.length)).toBe(0);
  expect(errors).toEqual([]);
});

test('a job queued before the app is closed has finished when it reopens, and the tab counts it ready', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await prepare(page);
  await openJobs(page); await btn(page, 'jqueue', 'refine-ferrous').click();
  await page.evaluate(async () => { const S = await import('/src/save/store.ts'); S.save(); });
  await page.addInitScript(() => { const real = Date.now; Date.now = () => real() + 3 * 3_600_000; }); // closed for three hours
  await page.reload(); await page.getByText('Continue').click(); await page.waitForFunction(() => (window as any).__game);
  await expect(page.locator('#toast')).toContainText('Welcome back');
  await page.keyboard.press('Escape');
  await expect(btn(page, 'mtab', 'jobs')).toContainText('1 ready');
  await btn(page, 'mtab', 'jobs').click();
  await expect(page.locator('#overlay [data-job] [data-jstate="done"]')).toHaveCount(1);
  await btn(page, 'jcollect').click();
  expect(await page.evaluate(() => (window as any).__game.P().cargo.alloys)).toBe(3);
  expect(errors).toEqual([]);
});
