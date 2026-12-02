import { test, expect, Page } from '@playwright/test';
import { evidence } from './evidence';

// ISL-61: Act I missions 1 and 2 played through the UI, the way the owner got stuck in ISL-16: accept at a station,
// travel, finish the objective (deliver; search the wreck), see "Ready to report" and press Report in. Runs against the
// dev server (window.__game). Travel is scripted (the sim's own load, as the other specs do); everything else is clicks.
const URL = `http://localhost:${process.env.E2E_DEV_PORT ?? 5191}/?debug`;
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) { await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }

/** Loads system `sys` and parks beside the first body matching `kind` (a station with `service`, a derelict, or the one holding `siteId`). */
async function park(page: Page, spec: { sys?: number; service?: string; derelict?: boolean; siteId?: string }) {
  // Body positions are placed each sim step; after a dock the world has been paused while galaxy time moved on (the real
  // layout's orbits, ISL-63), so let one step run before reading where a body is.
  const t0 = await page.evaluate(() => (window as any).__game.world.arena.sim.tick);
  await page.waitForFunction((t) => (window as any).__game.world.arena.sim.tick > t, t0, { timeout: 30000 });
  const ok = await page.evaluate((s) => {
    const g = (window as any).__game, w = g.world, gal = g.galaxy(), P = g.P();
    const pick = () => w.det.bodies.find((b: any) => s.siteId ? b.sites.some((x: any) => x.id === s.siteId)
      : s.derelict ? b.kind === 'derelict' : b.kind === 'station' && b.sites.some((x: any) => x.services.includes(s.service)));
    const go = (id: number) => { if (id !== P.sys) { const from = P.sys; P.sys = id; P.pos = null; w.load(id, from); } };
    if (s.sys !== undefined) go(s.sys);
    let b = pick();
    for (let i = 0; !b && s.sys === undefined && i < gal.length; i++) { go(i); b = pick(); }
    if (!b) return false;
    w.player.x = b.x + b.radius + 60; w.player.z = b.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false; return true;
  }, spec);
  expect(ok, `somewhere to park: ${JSON.stringify(spec)}`).toBe(true);
}
/** Presses the context button beside the parked body (dock, board or orbit); from orbit, lands on `siteId`. */
async function enter(page: Page, siteId?: string) {
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && !!c.label; });
  // A system can greet the player with a hail on arrival; it pauses the game over the context button. Close it.
  for (let i = 0; i < 6; i++) {
    const h = page.locator('#overlay button[data-a="hailfight"]'); if (await h.count()) await h.click();
    try { await page.locator('#k-ctx').click({ timeout: 4000 }); break; } catch (e) {
      // On the CI runner's software GL the compositor can stall for seconds (the same stall that times out page.screenshot across
      // branches). The click is then delivered but its acknowledgement is late, so Playwright reports a timeout for a press that landed:
      // the context button holds focus and the screen it opens is up. Accept that as the press, instead of retrying into the overlay.
      const landed = await page.evaluate(() => document.activeElement?.id === 'k-ctx' && !!document.querySelector('#overlay.open'));
      if (landed) break;
      if (i === 5) throw e;
    }
  }
  if (siteId) { const land = page.locator(`#overlay button[data-a="land"][data-v="${siteId}"]`).last(); if (await land.count()) await land.click(); }
}
/** Takes the first available dialogue choice until the result card appears, then presses its button. */
async function finishTalk(page: Page) {
  for (let i = 0; i < 40 && !(await page.locator('#overlay .panel.dlg button[data-a="dlgend"].pri').count()); i++) {
    const c = page.locator('#overlay .panel.dlg button[data-a="dlgpick"]:not([disabled])').first();
    if (!await c.count()) break; await c.click();
  }
  await expect(page.locator('#overlay .panel.dlg button[data-a="dlgend"].pri')).toBeVisible();
  await page.locator('#overlay button[data-a="dlgend"]').click();
}
const story = (page: Page) => page.evaluate(() => { const s = (window as any).__game.P().story; return JSON.parse(JSON.stringify(s)); });
/** The in-flight menu's Missions tab. */
async function openMissions(page: Page) {
  await page.keyboard.press('Escape'); // the ship menu
  await page.locator('#overlay [data-a="mtab"][data-v="missions"]').click();
}
/** Takes off: from a planet's site the next screen is the orbit view, which Break orbit closes. */
async function depart(page: Page) {
  await page.locator('#overlay button[data-a="depart"]').click();
  const orbit = page.locator('#overlay button[data-a="close"]', { hasText: 'Break orbit' });
  if (await orbit.count()) await orbit.click();
  await expect(page.locator('#overlay.open')).toHaveCount(0);
}
const closeMenu = async (page: Page) => { await page.locator('#overlay button[data-a="close"]').first().click(); };

test('Act I missions 1 and 2 play through the UI: deliver, then search the wreck and Report in', async ({ page }, info) => {
  test.setTimeout(150_000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);

  // ---- Mission 1: accept at a station's board.
  await park(page, { service: 'missions' }); await enter(page);
  await page.locator('#overlay [data-a="tab"][data-v="missions"]').click();
  await page.locator('#overlay button[data-a="cmtalk"]').first().click(); await finishTalk(page);
  expect((await story(page)).missions['a1_01_dead_letter']).toBe('active');
  await depart(page);

  // ---- Travel to the delivery site and land: the objective is met on arrival.
  const o1 = (await story(page)).obj['a1_01_dead_letter'];
  await park(page, { sys: o1.sys, siteId: o1.site }); await enter(page, o1.site);
  expect((await story(page)).obj['a1_01_dead_letter'].met).toBe(true);
  await depart(page);
  await openMissions(page);
  await expect(page.locator('#overlay .story-active .tag')).toHaveText('Ready to report');
  await page.locator('#overlay button[data-a="cmtalk"]').click(); await finishTalk(page);
  expect((await story(page)).missions['a1_01_dead_letter']).toBe('done');
  await closeMenu(page);

  // ---- Mission 2: accept; the objective names the place and the action.
  await park(page, { service: 'missions' }); await enter(page);
  await page.locator('#overlay [data-a="tab"][data-v="missions"]').click();
  await page.locator('#overlay button[data-a="cmtalk"]').first().click(); await finishTalk(page);
  const s2 = await story(page); expect(s2.missions['a1_02_wrong_crate']).toBe('active');
  const o2 = s2.obj['a1_02_wrong_crate'];
  await depart(page);
  await openMissions(page);
  const card = page.locator('#overlay .story-active');
  await expect(card).toContainText('Search the wreck'); await expect(card).toContainText('stage 1 of 2');
  await expect(card.locator('.tag')).toHaveText('In progress'); await expect(card.locator('button[data-a="cmtalk"]')).toHaveCount(0);
  await evidence(page, info, 'wrong-crate-active');
  await closeMenu(page);

  // ---- Travel to the wreck's system and search it: the campaign chain runs, however many other chains are about.
  await park(page, { sys: o2.sys, derelict: true }); await enter(page);
  await page.locator('#overlay button[data-a="explore"]').click();
  await expect(page.locator('#overlay .story').first()).toContainText(/courier|wreck|cargo bay/i); // the Courier's Wreck, not a stray event
  for (let i = 0; i < 20 && !(await page.locator('#overlay button[data-a="evdone"]').count()); i++) {
    const c = page.locator('#overlay button[data-a="cchoose"]:not([disabled])').first();
    if (!await c.count()) break; await c.click();
  }
  await expect(page.locator('#overlay button[data-a="evdone"]')).toBeVisible();
  await expect(page.locator('#overlay')).toContainText('Report back');
  // Evidence, not an assertion: at 95116f1 this capture stalled on the runner's compositor twice (page responsive, assertions green).
  await evidence(page, info, 'wrong-crate-searched');
  await page.locator('#overlay button[data-a="evdone"]').click();
  await closeMenu(page);

  // ---- Ready to report, with the giver named; Report in completes it.
  await openMissions(page);
  const ready = page.locator('#overlay .story-active');
  await expect(ready.locator('.tag')).toHaveText('Ready to report'); await expect(ready).toContainText('Report to Ilse');
  await evidence(page, info, 'wrong-crate-ready');
  await ready.locator('button[data-a="cmtalk"]').click(); await finishTalk(page);
  const done = await story(page);
  expect(done.missions['a1_02_wrong_crate']).toBe('done'); expect(done.flags).toContain('a1_relic');
  expect(errors).toEqual([]);
});

// ISL-68: a branch the player did not take is not shown locked ("Needs flag a1_defied"); it is not shown at all.
test('Customs Hold debrief with the logs shared offers only the logs line and "Good day."', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__game.P().story;
    s.act = 1; s.flags = ['a1_relic', 'a1_02_wrong_crate_done', 'a1_scan_shared'];
    for (const id of ['a1_01_dead_letter', 'a1_02_wrong_crate']) s.missions[id] = 'done';
    s.missions['a1_03_customs'] = 'active'; s.obj['a1_03_customs'] = { met: true, stage: 0 };
  });
  await openMissions(page);
  await page.locator('#overlay .story-active button[data-a="cmtalk"]').click();
  const dlg = page.locator('#overlay .panel.dlg');
  await expect(dlg.locator('.story')).toContainText('relic is a hazard');
  const picks = dlg.locator('button[data-a="dlgpick"]');
  await expect(picks).toHaveText(['You have my logs. Remember that.', 'Good day.']);
  await expect(dlg).not.toContainText(/Write that down too|Needs|flag|a1_/);
  expect(errors).toEqual([]);
});
