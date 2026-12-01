import { test, expect, Page } from '@playwright/test';

// ISL-56: M5 story UI: dialogue on the mission board, the Codex tab, rival hails. Runs against the dev server (window.__game).
const URL = 'http://localhost:5191/?debug';
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) {
  await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
}
/** Lets one sim step run: after a dock the world was paused while galaxy time moved on, so body positions are stale until
 *  the next step places them (the real layout's orbits, ISL-63). Call before parking beside a body. */
async function freshStep(page: Page) {
  const t0 = await page.evaluate(() => (window as any).__game.world.arena.sim.tick);
  await page.waitForFunction((t) => (window as any).__game.world.arena.sim.tick > t, t0, { timeout: 30000 });
}
async function dockWith(page: Page, service: string) {
  await freshStep(page);
  const ok = await page.evaluate((svc) => {
    const w = (window as any).__game.world; const b = w.det.bodies.find((x: any) => x.kind === 'station' && x.sites.some((s: any) => s.services.includes(svc)));
    if (!b) return false; w.player.x = b.x + b.radius + 60; w.player.z = b.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false; return true;
  }, service);
  expect(ok, `a station with ${service}`).toBe(true);
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && c.label === 'DOCK'; });
  await page.locator('#k-ctx').click();
  await expect(page.locator('#overlay button[data-a="depart"]')).toBeVisible();
}

test('mission board: talk to the giver, take the choices, get a report, return to the station', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await dockWith(page, 'missions');
  await page.locator('#overlay [data-a="tab"][data-v="missions"]').click();
  const talkBtn = page.locator('#overlay button[data-a="cmtalk"]').first();
  await expect(talkBtn).toBeVisible();
  await page.screenshot({ path: info.outputPath('board.png') });
  await talkBtn.click();
  await expect(page.locator('#overlay .panel.dlg svg.portrait, #overlay .panel.dlg .portrait').first()).toBeVisible();
  await expect(page.locator('#overlay .panel.dlg .story')).not.toBeEmpty();
  await page.screenshot({ path: info.outputPath('dialogue.png') });
  // Take the first available choice until the result card appears (a mission result or a long chain of nodes).
  for (let i = 0; i < 40 && !(await page.locator('#overlay .panel.dlg button[data-a="dlgend"].pri').count()); i++) {
    const c = page.locator('#overlay .panel.dlg button[data-a="dlgpick"]:not([disabled])').first();
    if (!await c.count()) break; await c.click();
  }
  await expect(page.locator('#overlay .panel.dlg button[data-a="dlgend"].pri')).toBeVisible();
  await page.screenshot({ path: info.outputPath('report.png') });
  await page.locator('#overlay button[data-a="dlgend"]').click();
  await expect(page.locator('#overlay button[data-a="depart"]')).toBeVisible(); // back at the station
  expect(errors).toEqual([]);
});

test('codex tab: locked entries are withheld, unlocked ones readable, new marks clear after a visit', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  const entries = await page.evaluate(async () => {
    const { codexView, unlockCodex } = await import('/src/sim/game/codex.ts');
    const locked = codexView().find(e => !e.unlocked)!; const before = codexView().filter(e => e.unlocked).map(e => e.title);
    return { lockedId: locked.id, before, total: codexView().length, unlockLater: unlockCodex ? true : false };
  });
  expect(entries.total).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  const codexTab = page.locator('#overlay [data-a="mtab"][data-v="codex"]');
  await expect(codexTab).toBeVisible(); await codexTab.click();
  await expect(page.locator('#overlay .codex-entry').first()).toBeVisible();
  const locked = page.locator('#overlay .codex-entry.locked');
  if (entries.before.length < entries.total) { await expect(locked.first()).toBeVisible(); await expect(locked.first()).not.toContainText(/\w{12,}/); }
  await page.screenshot({ path: info.outputPath('codex.png') });
  // Unlock one more entry from outside, then reopen the tab: it carries the new mark once.
  const lockedText = await page.evaluate(async (id) => {
    const { codexView, unlockCodex } = await import('/src/sim/game/codex.ts');
    unlockCodex(id); return codexView().find(e => e.id === id)!.title;
  }, entries.lockedId);
  await page.locator('#overlay [data-a="mtab"][data-v="ship"]').click();
  await expect(page.locator('#overlay [data-a="mtab"][data-v="codex"]')).toContainText(/1 new/);
  await page.locator('#overlay [data-a="mtab"][data-v="codex"]').click();
  await expect(page.locator('#overlay .codex-entry', { hasText: lockedText }).locator('.tag.new')).toBeVisible();
  await page.locator('#overlay [data-a="mtab"][data-v="ship"]').click();
  await expect(page.locator('#overlay [data-a="mtab"][data-v="codex"]')).not.toContainText(/new/);
  expect(errors).toEqual([]);
});

test('rival hail: the card pauses the game, shows their line and lets a beaten rival go', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  const id = await page.evaluate(async () => {
    const { spawnRival } = await import('/src/sim/game/arenaStory.ts'); const { story } = await import('/src/sim/game/storyContent.ts');
    const g = (window as any).__game;
    g.world.arena.budgets.maxShips += 10; // the low tier fills the arena; leave room for the rival
    for (const r of story().rivals) if (spawnRival(g.world.arena, r.id, null)) return r.id;
    return '';
  });
  expect(id).not.toBe('');
  await expect(page.locator('#overlay .panel.hail')).toBeVisible();
  await expect(page.locator('#overlay .panel.hail .story')).not.toBeEmpty();
  expect(await page.evaluate(() => (window as any).__game.world.paused)).toBe(true);
  await page.screenshot({ path: info.outputPath('hail.png') });
  await page.locator('#overlay button[data-a="hailfight"]').click();
  await expect(page.locator('#overlay .panel.hail')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__game.world.paused)).toBe(false);
  // The rival breaks off beaten: a second card offers to let them go, which the engine records as `spared`.
  await page.evaluate(async () => {
    const { storyShips } = await import('/src/sim/game/arenaStory.ts'); const g = (window as any).__game;
    const s = storyShips(g.world.arena).find((x: any) => x.story?.rival)!; s.story.fled = true;
  });
  await expect(page.locator('#overlay .panel.hail button[data-a="hailspare"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath('hail-beaten.png') });
  await page.locator('#overlay button[data-a="hailspare"]').click();
  const spared = await page.evaluate(async (rid) => { const { rivalMemory } = await import('/src/sim/game/rivals.ts'); return rivalMemory(rid).spared; }, id);
  expect(spared).toBe(1);
  expect(errors).toEqual([]);
});

test('expedition objective: a campaign mission completes through Explore and its event chain, with no progression hooks called', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  // Park beside a derelict (searching the galaxy if this system has none), then activate Act I's expedition mission here.
  await freshStep(page);
  await page.evaluate(() => {
    const g = (window as any).__game, w = g.world, gal = g.galaxy(), P = g.P();
    const pick = () => w.det.bodies.find((b: any) => b.kind === 'derelict');
    let b = pick();
    for (let i = 0; !b && i < gal.length; i++) { const from = P.sys; P.sys = i; P.pos = null; w.load(P.sys, from); b = pick(); }
    w.player.x = b.x + b.radius + 60; w.player.z = b.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false;
    P.story.flags.push('a1_01_dead_letter_done');
    P.story.missions['a1_02_wrong_crate'] = 'active'; P.story.obj['a1_02_wrong_crate'] = { sys: P.sys, site: null, n: 0, met: false };
  });
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && c.label === 'BOARD'; });
  await page.locator('#k-ctx').click();
  for (let run = 0; run < 2; run++) {
    await page.locator('#overlay button[data-a="explore"]').click();
    // Walk the chain: take the first available choice until it ends.
    for (let i = 0; i < 20 && !(await page.locator('#overlay button[data-a="evdone"]').count()); i++) {
      const c = page.locator('#overlay button[data-a="cchoose"]:not([disabled]), #overlay button[data-a="choose"]:not([disabled])').first();
      if (!await c.count()) break; await c.click();
    }
    await expect(page.locator('#overlay button[data-a="evdone"]')).toBeVisible();
    await page.locator('#overlay button[data-a="evdone"]').click();
  }
  const st = await page.evaluate(() => { const s = (window as any).__game.P().story; return { met: s.obj['a1_02_wrong_crate'].met, n: s.obj['a1_02_wrong_crate'].n, seen: s.seen }; });
  expect(st.n).toBeGreaterThanOrEqual(2); expect(st.seen).toContain('q_wreck'); expect(st.met).toBe(true);
  expect(errors).toEqual([]);
});
