import { test, expect, Page } from '@playwright/test';

// ISL-42: the first hour (design 7.1). Runs against the dev server (window.__game).
const URL = `http://localhost:${process.env.E2E_DEV_PORT ?? 5191}/?debug`;
const coachText = (page: Page) => page.locator('#coach-t').textContent();
const state = (page: Page) => page.evaluate(() => { const P = (window as any).__game.P(); return { sys: P.sys, step: P.tut.step, credits: P.credits, missions: P.missions.map((m: any) => m.id), ship: P.ship, picked: P.tut.picked, intro: P.tut.intro.length }; });
const waitStep = (page: Page, step: string, timeout = 30000) => page.waitForFunction((s) => (window as any).__game.P().tut.step === s, step, { timeout });

/** Parks the player beside a site's station and presses the context button. */
async function dockAt(page: Page, siteId: string) {
  await page.evaluate((id) => {
    const w = (window as any).__game.world; const b = w.det.bodies.find((x: any) => x.sites.some((s: any) => s.id === id));
    w.player.x = b.x + b.radius + 60; w.player.z = b.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false;
  }, siteId);
  try { await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && c.label === 'DOCK'; }, null, { timeout: 30000 }); }
  catch (e) { console.log('NODOCK', JSON.stringify(await page.evaluate((id) => { const g = (window as any).__game, w = g.world; const b = w.det.bodies.find((x: any) => x.sites.some((s: any) => s.id === id)); return { id, sys: g.P().sys, ctx: w.context.label + '/' + w.context.kind, body: b && [b.kind, b.name, b.x, b.z], player: [w.player.x, w.player.z], paused: w.paused, ov: document.getElementById('overlay')!.innerText.slice(0, 100) }; }, siteId))); throw e; }
  await page.locator('#k-ctx').click();
  await expect(page.locator('#overlay button[data-a="depart"]')).toBeVisible();
}

/** Holds a key until the tutorial leaves `step` (the headless renderer is slow, so fixed hold times are unreliable). */
async function holdUntilNext(page: Page, key: string, step: string) {
  await waitStep(page, step); await page.keyboard.down(key);
  try { await page.waitForFunction((s) => (window as any).__game.P().tut.step !== s, step, { timeout: 60000 }); } finally { await page.keyboard.up(key); }
}

async function jumpOut(page: Page) {
  const from = (await state(page)).sys;
  // Jumps leave from gates (ISL-145): park just outside the capture range of the gate to the next hop, so the button sets a short course into it.
  await page.evaluate(() => {
    const w = (window as any).__game.world, a = w.arena, at = a.gatePos(a.gateTo(w.nextHop())), s = a.det.bodies[0], d = Math.hypot(at.x - s.x, at.z - s.z) || 1;
    let off = 1; while (a.gateAt(at.x + (at.x - s.x) / d * off, at.z + (at.z - s.z) / d * off)) off *= 1.5;
    w.player.x = at.x + (at.x - s.x) / d * off * 1.5; w.player.z = at.z + (at.z - s.z) / d * off * 1.5; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false;
  });
  await page.waitForFunction(() => (window as any).__game.world.context.kind === 'jump');
  await page.locator('#k-ctx').click();
  await page.waitForFunction((f) => (window as any).__game.P().sys !== f, from, { timeout: 30000 });
}

test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

test('a fresh profile completes the cold open and the mentor flow without errors', async ({ page }) => {
  test.setTimeout(420_000); // the headless software renderer runs the sim at a fraction of real time
  const t0 = Date.now(); const lap = (what: string) => { if (process.env.DBG) console.log(`[${Math.round((Date.now() - t0) / 1000)}s]`, what); };
  const errors: string[] = []; page.on('pageerror', e => { errors.push(String(e)); if (process.env.DBG) console.log('[pageerror]', String(e).slice(0, 300)); }); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); if (process.env.DBG) console.log('[console]', m.type(), m.text()); }); if (process.env.DBG) page.on('framenavigated', f => console.log('[nav]', f.url()));
  await page.goto(URL);
  await page.getByText('New game').click();
  await page.waitForFunction(() => (window as any).__game);
  if (process.env.DBG) await page.evaluate(() => { const w = (window as any).__game.world; let v = w.paused; Object.defineProperty(w, 'paused', { get: () => v, set: (x) => { if (x && !v) console.log('PAUSE', new Error().stack); v = x; } }); });
  // Cold open: steer, then thrust, then fire, one input at a time.
  expect(await coachText(page)).toContain('Turn the ship');
  await holdUntilNext(page, 'ArrowLeft', 'steer');
  await waitStep(page, 'thrust'); expect(await coachText(page)).toContain('thrust');
  await holdUntilNext(page, 'ArrowUp', 'thrust');
  await waitStep(page, 'drift'); expect(await coachText(page)).toContain('drifting'); expect(await page.evaluate(() => (window as any).__game.world.assist)).toBe(false);
  await waitStep(page, 'fire'); expect(await coachText(page)).toContain('FIRE'); expect(await page.evaluate(() => (window as any).__game.world.assist)).toBe(true);
  await holdUntilNext(page, 'Space', 'fire');
  await waitStep(page, 'pd'); expect(await coachText(page)).toContain('point defence');
  await waitStep(page, 'escape'); expect(await coachText(page)).toContain('jump out');
  // The software renderer is slow, so clear the raiders ourselves rather than waiting out the scripted timer.
  await page.evaluate(() => { const w = (window as any).__game.world; for (const s of w.ships) if (!s.isPlayer && s.faction === 'redwake') w.arena.damage(s, 1e9, null, null); });
  // The forced escape jump lands in the mentor's system.
  const home = (await state(page)).sys;
  try { await waitStep(page, 'dock', 60000); } catch (e) { console.log('STUCK', JSON.stringify(await page.evaluate(() => { const g = (window as any).__game, w = g.world; return { step: g.P().tut.step, sys: g.P().sys, paused: w.paused, jumping: w.arena.jumping, tick: w.arena.sim.tick, hop: w.nextHop(), hostile: !!w.hostileNear(1200), ov: document.getElementById('overlay')!.innerText.slice(0, 200), hull: w.player.hull, ships: w.ships.map((s: any) => s.faction + ':' + s.ai?.role).join(',') }; }))); throw e; }
  lap('dock');
  expect((await state(page)).sys).not.toBe(home);
  const mentor = await page.evaluate(() => (window as any).__game.P().tut.mentor);
  // Dock, market, first trade.
  await dockAt(page, mentor.site);
  await expect(page.locator('#overlay .mentor')).toContainText(mentor.name);
  await waitStep(page, 'buy'); lap('buy');
  await page.locator('#overlay [data-a="tab"][data-v="market"]').click();
  await page.locator('#overlay button[data-a="buy"]').first().click();
  await waitStep(page, 'sell'); lap('sell');
  await page.locator('#overlay button[data-a="sell"]').first().click();
  await waitStep(page, 'contract'); lap('contract');
  // First contract: accept the parcel, open the map, jump, deliver.
  await page.locator('#overlay [data-a="tab"][data-v="missions"]').click();
  await page.locator('#overlay button[data-a="accept"]').first().click();
  await waitStep(page, 'map'); lap('map');
  const first = await page.evaluate(() => { const P = (window as any).__game.P(); return P.missions.find((m: any) => m.id === P.tut.first); });
  await page.locator('#overlay button[data-a="depart"]').click();
  await page.locator('#menu-btn').click(); await page.locator('[data-h="galaxy"]').click();
  await waitStep(page, 'jump'); lap('jump');
  await page.locator('#overlay button[data-a="close"]').click();
  await page.evaluate((to) => { (window as any).__game.P().routeTo = to; }, first.destSys);
  await jumpOut(page);
  await waitStep(page, 'deliver'); lap('deliver');
  await dockAt(page, first.destSite);
  await waitStep(page, 'branch'); lap('branch');
  // Branch: three introductory contracts, pick one; the others stay available.
  await expect(page.locator('#overlay .mentor')).toBeVisible();
  await expect(page.locator('#overlay button[data-a="accept"]')).toHaveCount(3);
  await page.locator('#overlay button[data-a="accept"]').nth(2).click();
  await waitStep(page, 'done'); lap('done');
  const end = await state(page);
  expect(end.picked).toBeTruthy(); expect(end.intro).toBe(2);
  await expect(page.locator('#coach')).toBeHidden();
  expect(errors).toEqual([]);
});

test('Skip tutorial from the title opens the sandbox at once', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => { errors.push(String(e)); if (process.env.DBG) console.log('[pageerror]', String(e).slice(0, 300)); });
  await page.goto(URL);
  await page.getByText('Skip tutorial').click();
  await page.waitForFunction(() => (window as any).__game);
  expect((await state(page)).step).toBe('done');
  await expect(page.locator('#coach')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__game.world.arena.ambient)).toBe(true);
  expect(errors).toEqual([]);
});

test('Skip tutorial during the cold open ends it and restores traffic', async ({ page }) => {
  await page.goto(URL);
  await page.getByText('New game').click();
  await page.waitForFunction(() => (window as any).__game);
  await expect(page.locator('#coach')).toBeVisible();
  await page.locator('#coach-skip').click();
  expect((await state(page)).step).toBe('done');
  await expect(page.locator('#coach')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__game.world.arena.ambient)).toBe(true);
});

test('contextual tips appear once, then stay quiet; the Tips toggle turns them off', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
  // Find a system with an asteroid field, a derelict or a gas giant and park beside it.
  const kind = await page.evaluate(() => {
    const g = (window as any).__game, w = g.world, gal = g.galaxy();
    const pick = () => w.det.bodies.find((b: any) => b.kind === 'field' || b.kind === 'derelict' || (b.kind === 'planet' && (b.sub === 'gas' || b.sub === 'icegiant')));
    let b = pick(); const P = g.P();
    for (let i = 0; !b && i < gal.length; i++) { const from = P.sys; P.sys = gal[from].links[0]; P.pos = null; w.load(P.sys, from); b = pick(); }
    w.player.x = b.x + b.radius + 60; w.player.z = b.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false;
    return b.kind;
  });
  const tip = { field: 'Lock a rock', derelict: 'Derelicts hide salvage', planet: 'Gas giants hold free fuel' }[kind as 'field' | 'derelict' | 'planet'];
  await expect(page.locator('#toast')).toContainText(tip, { timeout: 30000 });
  expect(await page.evaluate(() => (window as any).__game.P().tut.seen.length)).toBe(1);
  // Not again: leave and come back.
  await page.evaluate(() => { const w = (window as any).__game.world; w.player.x += 5000; });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { document.getElementById('toast')!.innerHTML = ''; });
  await page.evaluate(() => { const w = (window as any).__game.world; const b = w.det.bodies.find((x: any) => x.kind === 'field' || x.kind === 'derelict' || (x.kind === 'planet' && (x.sub === 'gas' || x.sub === 'icegiant'))); w.player.x = b.x + b.radius + 60; w.player.z = b.z; });
  await page.waitForTimeout(2500);
  await expect(page.locator('#toast')).not.toContainText(tip);
  // The toggle lives in the menu and persists in the save.
  await page.keyboard.press('Escape'); await page.locator('#overlay [data-a="mtab"][data-v="game"]').click();
  await page.locator('#overlay [data-a="tips"]').click();
  expect(await page.evaluate(() => (window as any).__game.P().tut.tips)).toBe(false);
  await expect(page.locator('#overlay [data-a="tips"]')).toContainText('Tips off');
  expect(errors).toEqual([]);
});
