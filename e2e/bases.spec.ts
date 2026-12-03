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
  await card(page, 'bclaimgo', 'orbit').click();
  expect(await P(page, 'P.bases.list.length')).toBe(1);
  // A "Your station" card with Set course appeared: the station is in orbit (ISL-120), not on the host's landing list. A body holds
  // up to two stations (ISL-147), so the claim card stays for the second.
  await expect(card(page, 'bclaim', 'orbit')).toHaveCount(1);
  await expect(page.locator('#overlay .card.yours')).toContainText('Your station:');
  await expect(page.locator('#overlay .site .tag', { hasText: 'Yours' })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('claimed.png') });
  await page.locator('#overlay .card.yours button[data-a="land"]', { hasText: 'Set course' }).click();
  await page.waitForFunction(() => { const w = (window as any).__game.world; return w.autopilot && !!w.nav?.holding; });
  // Come alongside it and dock.
  await page.evaluate(() => {
    const w = (window as any).__game.world, b = w.det.bodies.find((x: any) => x.holding), p = w.player;
    p.x = b.x + b.radius + 80; p.z = b.z; p.vx = p.vz = 0; w.autopilot = false; w.cruise = false;
  });
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.label === 'DOCK' && !!c.body?.holding; });
  await page.locator('#k-ctx').click();
  // Overview: you own it, nothing built yet.
  await expect(page.locator('#overlay')).toContainText('Owner'); await expect(page.locator('#overlay .tag', { hasText: /^You$/ })).toBeVisible();
  await expect(page.locator('#overlay')).toContainText('None yet: build the station core on the Holding tab');
  // Holding tab: the checklist, the core first, and a readable reason when it cannot be afforded yet.
  await page.evaluate(() => { (window as any).__game.P().credits = 39_265; });
  await page.locator('#overlay [data-a="tab"][data-v="base"]').click();
  await expect(page.locator('#overlay .steps li')).toHaveCount(4);
  await expect(page.locator('#overlay .steps li[data-step="1"]')).toHaveAttribute('data-state', 'current');
  await expect(page.locator('#overlay .first-step')).toContainText('Station core');
  await expect(page.locator('#overlay .first-step')).toContainText('Need 20,735 more cr (costs 60,000)');
  await expect(card(page, 'border', 'core')).toBeDisabled();
  await page.screenshot({ path: info.outputPath('holding-steps.png') });
  await page.evaluate(() => { (window as any).__game.P().credits = 2_000_000; });
  await page.locator('#overlay [data-a="tab"][data-v="storage"]').click(); await page.locator('#overlay [data-a="tab"][data-v="base"]').click();
  await expect(card(page, 'border', 'core')).toBeEnabled(); await expect(card(page, 'border', 'dock')).toBeDisabled(); // the dock needs the core ordered first
  await card(page, 'border', 'core').click();
  await expect(page.locator('#overlay .steps li[data-step="1"]')).toHaveAttribute('data-state', 'done');
  await expect(page.locator('#overlay .steps li[data-step="2"]')).toHaveAttribute('data-state', 'current');
  for (const m of ['rig', 'market']) { await card(page, 'border', m).click(); }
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
    await page.evaluate(async () => { const g = (window as any).__game; (await import('/src/sim/clock.ts')).advanceGameDays(1); g.syncWorld(); });
  }
  await page.evaluate(async () => { const g = (window as any).__game; (await import('/src/sim/clock.ts')).advanceGameDays(9); g.syncWorld(); });
  expect(await P(page, 'P.bases.list[0].modules.every((m) => m.state === "built")')).toBe(true);
  // Staff: crew aboard the ship, stationed with one click each.
  await page.evaluate(() => {
    const P = (window as any).__game.P();
    for (const role of ['engineer', 'engineer', 'quartermaster']) P.assets.crew.push({ id: 'e2e-' + P.assets.nextId++, name: role, portrait: 0, role, skill: 5, xp: 0, wage: 30, morale: 70, traits: [], ship: 'flag', at: P.bases.list[0].body + '/' + P.bases.list[0].id, hiredDay: P.lastTick, unpaid: 0 });
  });
  await page.locator('#overlay [data-a="tab"][data-v="storage"]').click(); await page.locator('#overlay [data-a="tab"][data-v="base"]').click();
  while (await card(page, 'bstaff').count()) await card(page, 'bstaff').first().click();
  await expect(page.locator('#overlay')).toContainText('Running');
  // Produce and trade.
  const before = await P(page, 'P.bases.ledger.earned') as number;
  for (let i = 0; i < 20; i++) await page.evaluate(async () => { const g = (window as any).__game; (await import('/src/sim/clock.ts')).advanceGameDays(1); g.syncWorld(); });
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

// ISL-82 (ISL-27 review): landing on a holding whose host is hot and high-gravity, on a ship with neither upgrade, in every galaxy size.
// The orbital station docks in orbit so it must be landable; the ground outpost sits on the surface so both restrictions must hold.
for (const size of [180, 600, 2000, 10000]) {
  test(`${size}-system galaxy: orbital station docks above a hot high-gravity host, ground outpost keeps both restrictions`, async ({ page }) => {
    test.setTimeout(100_000);
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(URL); await page.locator(`button[data-a="gsize"][data-v="${size}"]`).click();
    await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game?.world, undefined, { timeout: 90_000 });
    // Two claimable bodies in one system near home, both forced hot and heavy; the ship is the stock one (no thermal plating, no lift compensator).
    // Pirate-held systems refuse claims (claimBlock), so skip them as the game does: which systems qualify depends on the layout (ISL-77).
    const found = await page.evaluate(async () => {
      const { systemOwner } = await import('/src/sim/game/war.ts'), { FACTION } = await import('/src/content/tables.ts');
      const g = (window as any).__game, w = g.world, P = g.P(), n = g.galaxy().length;
      for (let k = 0; k < Math.min(n, 400); k++) {
        const i = (P.sys + k) % n; const det = g.systemDetail(i);
        const ok = det.bodies.filter((x: any) => (x.kind === 'moon' || x.kind === 'planet') && x.sub !== 'gas' && x.sub !== 'icegiant' && !x.hot && x.grav <= 1.6 && x.sites.some((s: any) => s.kind === 'wild'));
        if (ok.length < 2 || g.galaxy()[i].faction === 'none' || FACTION[systemOwner(i)]?.pirate) continue;
        if (i !== P.sys) { const from = P.sys; P.sys = i; P.pos = null; w.load(i, from); }
        P.credits = 5_000_000;
        const live = ok.map((x: any) => w.det.bodies[x.idx]);
        return { orbit: live[0].id as string, ground: live[1].id as string, wild: live[1].sites.find((x: any) => x.kind === 'wild').id as string };
      }
      return null;
    });
    expect(found, `two claimable bodies within 400 systems of home in the ${size} galaxy`).not.toBeNull();
    const open = async (id: string) => {
      await page.evaluate(id => { const w = (window as any).__game.world; const b = w.det.bodies.find((x: any) => x.id === id); w.player.x = b.x + b.radius + 60; w.player.z = b.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false; }, id);
      await page.waitForFunction(id => (window as any).__game.world.context.body?.id === id, id);
      for (let i = 0; i < 6; i++) { const h = page.locator('#overlay button[data-a="hailfight"]'); if (await h.count()) await h.click(); try { await page.locator('#k-ctx').click({ timeout: 4000 }); break; } catch (e) { if (i === 5) throw e; } }
    };
    // Landing-list button only: after a claim the "Your station" card has a second land button for the same site.
    const land = (siteId: string) => page.locator(`#overlay .card.site:not(.yours) button[data-a="land"][data-v="${siteId}"]`);
    const goTo = (siteId: string) => page.locator(`#overlay .card.yours button[data-a="land"][data-v="${siteId}"]`);
    // Ground claims are made from the wild site's own screen, which a hot or heavy host would block: stake the outpost first, then heat the hosts.
    await open(found!.ground);
    await land(found!.wild).click();
    await card(page, 'bclaim', 'ground').click();
    await card(page, 'bclaimgo', 'ground').click();
    await page.locator('#overlay button[data-a="depart"]').click();
    const brk = page.locator('#overlay button[data-a="close"]', { hasText: 'Break orbit' }); if (await brk.count()) await brk.click();
    await page.evaluate(({ a, b }) => { const w = (window as any).__game.world; for (const id of [a, b]) { const x = w.det.bodies.find((y: any) => y.id === id); x.hot = true; x.grav = 2.4; } }, { a: found!.orbit, b: found!.ground });
    // Orbit: claim a station; its landing button is enabled although the host is hot and heavy, while the surface sites there stay blocked.
    await open(found!.orbit);
    await expect(page.locator('#overlay button[data-a="land"][disabled]').first()).toContainText('Needs');
    await card(page, 'bclaim', 'orbit').click();
    await card(page, 'bclaimgo', 'orbit').click();
    const st = await P(page, 'P.bases.list.find(h => h.mode === "orbit").body + "/" + P.bases.list.find(h => h.mode === "orbit").id') as string;
    await expect(land(st)).toHaveCount(0); // the station is in orbit now (ISL-120), not on the host's landing list
    await expect(goTo(st)).toBeEnabled(); await expect(goTo(st)).toContainText('Set course');
    await page.locator('#overlay button[data-a="close"]').first().click();
    // Docking at it works although the host is hot and heavy.
    const stBody = await P(page, '(() => { const h = P.bases.list.find(h => h.mode === "orbit"); return h.sys + ":" + h.id; })()') as string;
    await open(stBody);
    await expect(page.locator('#overlay [data-a="tab"][data-v="base"]')).toBeVisible();
    await page.locator('#overlay button[data-a="depart"]').click();
    // Ground outpost: heat is checked first, then gravity.
    await open(found!.ground);
    const og = await P(page, 'P.bases.list.find(h => h.mode === "ground").body + "/" + P.bases.list.find(h => h.mode === "ground").id') as string;
    await expect(land(og)).toBeDisabled(); await expect(land(og)).toContainText('Needs Thermal Plating'); await expect(goTo(og)).toBeDisabled();
    await page.evaluate(id => { (window as any).__game.world.det.bodies.find((x: any) => x.id === id).hot = false; }, found!.ground);
    await page.locator('#overlay button[data-a="close"]').first().click(); await open(found!.ground);
    await expect(land(og)).toBeDisabled(); await expect(land(og)).toContainText('Needs Lift Compensator'); await expect(goTo(og)).toBeDisabled();
    expect(errors).toEqual([]);
  });
}

test('naming (ISL-209): claim asks for a name, cancel is free, the custom name shows on the Holding tab and the map, rename follows', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await parkAtClaimable(page);
  await page.evaluate(() => { (window as any).__game.P().credits = 2_000_000; });
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && !!c.label; });
  for (let i = 0; i < 6; i++) { const h = page.locator('#overlay button[data-a="hailfight"]'); if (await h.count()) await h.click(); try { await page.locator('#k-ctx').click({ timeout: 4000 }); break; } catch (e) { if (i === 5) throw e; } }
  // Claim opens a prompt pre-filled with a suggestion; cancel aborts with no charge.
  const credits0 = await P(page, 'P.credits');
  await card(page, 'bclaim', 'orbit').click();
  const input = page.locator('#overlay #hname');
  await expect(input).toBeVisible(); expect(await input.inputValue()).toMatch(/ Station$/);
  expect(await input.inputValue()).not.toBe('Orchard Station');
  await card(page, 'bclaimcancel').click();
  expect(await P(page, 'P.bases.list.length')).toBe(0); expect(await P(page, 'P.credits')).toBe(credits0);
  // An empty name is refused and the prompt stays open.
  await card(page, 'bclaim', 'orbit').click(); await input.fill('   '); await card(page, 'bclaimgo', 'orbit').click();
  await expect(page.locator('#overlay')).toContainText('Give it a name'); expect(await P(page, 'P.bases.list.length')).toBe(0);
  // A typed name is taken as is.
  await input.fill('Journey\'s End &copy;'); await card(page, 'bclaimgo', 'orbit').click();
  await expect(page.locator('#overlay .msg').first()).toContainText('Journey\'s End &copy; claimed'); // entity text shows literally, not as ©
  expect(await P(page, 'P.bases.list[0].name')).toBe('Journey\'s End &copy;');
  await expect(page.locator('#overlay .card.yours')).toContainText('Journey\'s End &copy;');
  await card(page, 'close').click();
  // In space the station body carries the name; dock and see it on the Holding tab.
  await page.evaluate(() => {
    const w = (window as any).__game.world, b = w.det.bodies.find((x: any) => x.holding), p = w.player;
    p.x = b.x + b.radius + 80; p.z = b.z; p.vx = p.vz = 0; w.autopilot = false; w.cruise = false;
  });
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.label === 'DOCK' && !!c.body?.holding; });
  expect(await page.evaluate(() => (window as any).__game.world.det.bodies.find((x: any) => x.holding).name)).toBe('Journey\'s End &copy;');
  await page.locator('#k-ctx').click();
  await page.locator('#overlay [data-a="tab"][data-v="base"]').click();
  await expect(page.locator('#overlay #hrename')).toHaveValue('Journey\'s End &copy;');
  // Rename: the Holding tab, the station body (system map and contacts read it) and the asset list follow.
  await page.locator('#overlay #hrename').fill('Second Wind');
  await card(page, 'brename').click();
  await expect(page.locator('#overlay #hrename')).toHaveValue('Second Wind');
  await page.locator('#overlay #hrename').fill('Dock &amp; Sons'); await card(page, 'brename').click();
  await expect(page.locator('#overlay .msg').first()).toContainText('Renamed to Dock &amp; Sons.');
  await page.locator('#overlay #hrename').fill('Second Wind'); await card(page, 'brename').click();
  expect(await P(page, 'P.bases.list[0].name')).toBe('Second Wind');
  await page.evaluate(() => (window as any).__game.systemDetail((window as any).__game.P().sys));
  expect(await page.evaluate(() => (window as any).__game.world.det.bodies.find((x: any) => x.holding).name)).toBe('Second Wind');
  await expect(page.locator('#overlay header h1')).toHaveText('Second Wind');
  await card(page, 'depart').click();
  await page.locator('#radar').click(); // the system map
  await expect(page.locator('#overlay')).toContainText('Second Wind');
  expect(errors).toEqual([]);
});
