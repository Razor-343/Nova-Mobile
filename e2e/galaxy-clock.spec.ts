import { test, expect, Page } from '@playwright/test';

// ISL-65 (Addendum D1): the galaxy clock in the real app. A save left closed for hours catches up on reopen inside a measured
// budget (perf/ "android-mid" profile: Chromium, 412x915 @2.625, 4x CPU throttle), crew are on leave, and the clock is the wall clock.
const URL = 'http://localhost:5191/?debug';
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const CATCH_UP_BUDGET_MS = 1000; // 60 capped day ticks on a 4x-throttled CPU; measured numbers are in the test output (PERF line)

test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) { await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }

test('reopening after hours away: the galaxy catches up on the wall clock, crew were on leave, the contract clock ran', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: UA });
  const page = await ctx.newPage(); const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } });
  const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await start(page);
  const before = await page.evaluate(async () => {
    const g = (window as any).__game; const P = g.P();
    const S = await import('/src/save/store.ts'); const C = await import('/src/sim/clock.ts');
    P.fleet.push({ id: 'w1', name: 'Pilot One', portrait: 0, skill: 5, wage: 50, line: '', faction: 'concord', ship: 'gnat', mods: ['pulse1'], hull: 100, xp: 0, kills: 0, level: 1, order: 'formation', hiredDay: 1 });
    P.credits = 100000;
    S.save(); return { day: C.gameDay(), credits: P.credits, lastTick: P.lastTick };
  });
  // the app stays closed for 40 real hours = 40 galaxy days: every later page load sees a wall clock 40 hours ahead
  await page.addInitScript(() => { const real = Date.now; Date.now = () => real() + 40 * 3_600_000; });
  await page.reload(); await page.getByText('Continue').click(); await page.waitForFunction(() => (window as any).__game);
  const after = await page.evaluate(async () => {
    const P = (window as any).__game.P(); const W = await import('/src/sim/game/worldTick.ts'); const C = await import('/src/sim/clock.ts');
    return { day: C.gameDay(), lastTick: P.lastTick, credits: P.credits, wing: P.fleet.length, catchUp: { ...W.lastCatchUp }, v: P.v, current: (await import('/src/sim/game/state.ts')).SAVE_VERSION, hasDay: 'day' in P };
  });
  expect(after.v).toBe(after.current); expect(after.hasDay).toBe(false);
  expect(after.lastTick).toBe(after.day); expect(after.day).toBeGreaterThanOrEqual(before.day + 40);
  expect(after.catchUp.away).toBeGreaterThanOrEqual(40); expect(after.catchUp.ticked).toBeLessThanOrEqual(60);
  expect(after.wing).toBe(1); expect(after.credits).toBe(100000 - 3 * 50); // wages capped at the last three days of the absence
  console.log(`PERF catch-up on reopen (android-mid, 4x CPU): ${after.catchUp.ticked} ticked days of ${after.catchUp.days} elapsed in ${after.catchUp.ms.toFixed(1)} ms`);
  expect(after.catchUp.ms).toBeLessThan(CATCH_UP_BUDGET_MS);
  await expect(page.locator('#toast')).toContainText('Welcome back');
  expect(errors).toEqual([]);
  await ctx.close();
});

test('the day follows the wall clock: it rolls over with no player action, and the HUD shows it', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  const d0 = await page.evaluate(async () => {
    const C = await import('/src/sim/clock.ts'); const P = (window as any).__game.P();
    P.gclock.epoch = Date.now() - (C.DAY_MS - 3000); P.gclock.seen = Date.now(); // day 1 ends in three real seconds
    return C.gameDay();
  });
  await expect.poll(async () => page.evaluate(async () => (await import('/src/sim/clock.ts')).gameDay()), { timeout: 15000 }).toBe(d0 + 1);
  await expect.poll(async () => page.evaluate(() => (window as any).__game.P().lastTick), { timeout: 5000 }).toBe(d0 + 1); // the world ticked on its own
  expect(errors).toEqual([]);
});
