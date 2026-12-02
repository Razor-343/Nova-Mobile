import { test as base, expect, chromium, Page } from '@playwright/test';
import { hudProblems, HUD_SELECTORS, MENU_SHEET, OVERLAY_SELECTORS } from './helpers/hud-overlap';

// ISL-73 (for ISL-72): no two visible HUD elements overlap and nothing scrolls horizontally, in every HUD state at four viewports.
// Runs against the dev server (window.__game). Each state/viewport saves a screenshot as a test artifact.
const URL = `http://localhost:${process.env.E2E_DEV_PORT ?? 5191}/?debug`;
const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 }, { name: '844x390', width: 844, height: 390 },
  { name: '1280x720', width: 1280, height: 720 }, { name: '2552x1351', width: 2552, height: 1351 },
];
// The 2552x1351 states run in a dedicated browser process, not the shared fixture: a hung SwiftShader GPU process hung browserContext.close (ISL-105, ISL-127) and
// held the fixture past the test timeout. A launched server lets teardown kill the process if a graceful close does not finish in time. Other viewports use the shared page.
const CLOSE_MS = 15_000;
const test = base.extend<{ hudPage: Page }>({
  hudPage: async ({ browser }, use, info) => {
    if (!info.title.includes('2552x1351')) { const ctx = await browser.newContext(); try { await use(await ctx.newPage()); } finally { await ctx.close().catch(() => { }); } return; }
    const server = await chromium.launchServer(info.project.use.launchOptions);
    const own = await chromium.connect(server.wsEndpoint());
    try { await use(await (await own.newContext()).newPage()); } finally {
      // own.close() only drops the client connection; server.close() is the graceful process shutdown, so that is what the deadline bounds.
      const deadline = new Promise<string>(r => setTimeout(() => r('timeout'), CLOSE_MS).unref());
      const graceful = (async () => { await Promise.race([own.close().catch(() => { }), deadline]); await server.close().catch(() => { }); return 'closed'; })();
      if (await Promise.race([graceful, deadline]) === 'timeout') server.process().kill('SIGKILL');
    }
  },
});
type Game = { world: any; P: () => any };
const ev = <T>(page: Page, fn: (g: Game) => T) => page.evaluate(`(${fn.toString()})(window.__game)`) as Promise<T>;

async function boot(page: Page, vp: { width: number; height: number }, tutorial = false) {
  await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } });
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.goto(URL); await page.getByText(tutorial ? 'New game' : 'Skip tutorial').click();
  await page.waitForFunction(() => (window as any).__game);
  // Deterministic scene: no ambient traffic, nothing else in the system shooting at us, and no ship takes damage in the fights the combat states
  // start, so the combat HUD holds for the whole test. On a slow software renderer the pirates killed the player mid-test (the camera then stopped
  // framing and the reticle froze where the ship died), or fled hurt out of range and the combat HUD left (ISL-161).
  await ev(page, g => {
    const a = g.world.arena; a.ambient = false; for (const s of [...a.ships]) if (!s.isPlayer && !s.wing) s.dead = true;
    a.damage = a.hitShip = () => { }; // every hull loss (weapon hits, star heat) goes through these two
  });
}
async function dock(page: Page) {
  await ev(page, g => {
    const w = g.world; const b = w.det.bodies.find((x: any) => x.kind === 'station'); const p = w.player;
    p.x = b.x + b.radius + 60; p.z = b.z; p.vx = p.vz = 0; w.autopilot = false; w.cruise = false;
  });
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && c.label === 'DOCK'; });
  await page.locator('#k-ctx').click(); await expect(page.locator('#overlay button[data-a="depart"]')).toBeVisible();
}
/** A derelict the ping can reveal, so Ping produces markers and a toast like the owner's scene. */
async function nearDerelict(page: Page) {
  await page.evaluate(async () => {
    const X = await import('/src/sim/game/exploration.ts'); const O = await import('/src/sim/game/sensorObjects.ts'); const g = (window as any).__game; const P = g.P();
    const c = g.galaxy().flatMap((s: any) => X.contactsIn(s.id)).find((k: any) => k.def.kind === 'derelict' && k.def.scan === 1);
    P.sys = c.sys; P.pos = null; g.world.load(c.sys, -1);
    const a = g.world.arena; const o = O.gatherObjects(a).find((x: any) => x.contactId === c.id); const p = a.player;
    p.x = o.x - 6000; p.z = o.z; p.vx = p.vz = 0; for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.ambient = false; a.energy = 1e6; p.energy = p.st.ecap; a.senseNow();
  });
}
const hireWingmen = (page: Page) => page.evaluate(async () => { const X = await import('/src/sim/game/fleet.ts'); const g = (window as any).__game; g.P().credits = 1e7; for (const c of X.candidates({ id: 'x', faction: 'concord', tech: 3 }, g.P().day, 2)) X.hire(c); });
const openFleet = async (page: Page) => { await hireWingmen(page); await page.locator('#fleet .fl-chip:not(.fl-all)').first().click(); await expect(page.locator('#wingmenu.open')).toBeVisible(); };
const openContacts = async (page: Page) => { await page.locator('#k-cont').click(); await expect(page.locator('#clist')).toBeVisible(); };
const openMenu = async (page: Page) => { await page.locator('#menu-btn').click(); await expect(page.locator('#menu.open')).toHaveCount(1); await page.waitForFunction(() => getComputedStyle(document.querySelector('#radial button')!).visibility === 'visible'); };
const pingToast = async (page: Page) => { await page.locator('#k-ping').click(); await expect(page.locator('#toast')).toContainText(/Ping/); };

type State = { name: string; setup: (page: Page) => Promise<void>; selectors?: readonly string[]; tutorial?: boolean };
const STATES: State[] = [
  { name: 'idle', setup: async () => { } },
  { name: 'combat', setup: async page => {
    await ev(page, g => { const pl = g.world.player; for (let i = 0; i < 3; i++) g.world.arena.spawn('pirate', 'redwake', pl.x + 500 * Math.cos(i * 2.1), pl.z + 500 * Math.sin(i * 2.1)); g.world.cycleTarget(true); });
    await page.waitForFunction(() => document.getElementById('hud')!.classList.contains('combat'), null, { timeout: 30000 });
  } },
  // Combat with panels and toasts open: the layout reserves the reticle ring and target bracket, so nothing is placed over them.
  { name: 'combat-panels-toasts', setup: async page => {
    await ev(page, g => { const pl = g.world.player; for (let i = 0; i < 3; i++) g.world.arena.spawn('pirate', 'redwake', pl.x + 500 * Math.cos(i * 2.1), pl.z + 500 * Math.sin(i * 2.1)); g.world.cycleTarget(true); });
    await page.waitForFunction(() => document.getElementById('hud')!.classList.contains('combat'), null, { timeout: 30000 });
    await ev(page, g => { for (const m of ['Assist on', 'Target locked', 'Shield low']) g.world.on.toast(m); });
    await openContacts(page); await openMenu(page);
  } },
  { name: 'contacts-open', setup: async page => { await nearDerelict(page); await page.locator('#k-ping').click(); await openContacts(page); } },
  // Mid-flight ping ripple: it grows far past the screen edge and must be clipped, not scroll the HUD (CI caught it only when the sample landed mid-animation).
  { name: 'ping-ripple-midflight', setup: async page => {
    await nearDerelict(page); await page.locator('#k-ping').click();
    await page.evaluate(() => { const a = document.getAnimations().filter(x => (x as any).animationName === 'pingout'); if (!a.length) throw new Error('no ripple animation'); for (const x of a) { x.pause(); x.currentTime = 1000; } });
  } },
  { name: 'context-menu-open', setup: openMenu },
  { name: 'toast', setup: async page => { await ev(page, g => { for (const m of ['Autopilot engaged: heading for the nearest station.', 'Assist on', 'Target lost', 'Ping: nothing new in range']) g.world.on.toast(m); }); await expect(page.locator('#toast > div').first()).toBeVisible(); /* toasts expire on their own: under a slow software renderer fewer than four may remain */ } },
  { name: 'tutorial-coach', tutorial: true, setup: async page => { await expect(page.locator('#coach')).toBeVisible(); } },
  { name: 'docked', selectors: OVERLAY_SELECTORS, setup: dock },
  { name: 'docked-mentor', tutorial: true, selectors: OVERLAY_SELECTORS, setup: async page => { await ev(page, g => { g.P().tut.step = 'dock'; }); await dock(page); await expect(page.locator('#overlay .mentor')).toBeVisible(); } },
  { name: 'fleet-open', setup: openFleet },
  { name: 'contacts-and-fleet-open', setup: async page => { await nearDerelict(page); await page.locator('#k-ping').click(); await openContacts(page); await openFleet(page); } },
  { name: 'contacts-fleet-menu-toast', setup: async page => { await nearDerelict(page); await pingToast(page); await openContacts(page); await openFleet(page); await openMenu(page); } },
  // The owner's scene: Contacts list + context (radial) menu + a ping toast, landscape desktop.
  { name: 'owner-contacts-menu-toast', setup: async page => { await nearDerelict(page); await pingToast(page); await openContacts(page); await openMenu(page); } },
];

// The software (swiftshader) renderer keeps drawing a big canvas until its page is closed. Blank it, then close it before the next test's browser.newContext, which
// otherwise starved and hit the fixture timeout twice at 2552x1351 in CI.
// Before that, stop the render loop and drop the WebGL context so the GPU process has nothing left to tear down (it hung in browserContext.close at 2552x1351).
test.afterEach(async ({ hudPage: page }) => {
  await page.evaluate(() => (window as any).__game?.stop?.()).catch(() => { });
  await page.goto('about:blank').catch(() => { }); await page.close().catch(() => { });
});

for (const vp of VIEWPORTS) for (const st of STATES) {
  test(`HUD layout: ${st.name} @ ${vp.name}`, async ({ hudPage: page }, info) => {
    test.setTimeout(180_000);
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await boot(page, vp, st.tutorial);
    await st.setup(page);
    // Let transitions (radial menu, toasts, panel slides) finish: wait for two animation frames after styles settle, not a fixed sleep.
    await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    await page.screenshot({ path: info.outputPath(`${st.name}-${vp.name}.png`) });
    // World-anchored overlays (reticle ring, target bracket) reach their place as the combat camera glides the ship into the free area, and off-screen
    // contact markers ease toward their slots; a slow machine takes longer than two frames. Poll until the layout is clean; a real overlap persists and fails with the last report.
    let problems = await hudProblems(page, `${st.name} @ ${vp.name}`, st.selectors ?? HUD_SELECTORS);
    for (let i = 0; i < 40 && problems.length; i++) { await page.waitForTimeout(250); problems = await hudProblems(page, `${st.name} @ ${vp.name}`, st.selectors ?? HUD_SELECTORS); }
    expect(problems, problems.join('\n')).toEqual([]);
    expect(errors).toEqual([]);
  });
}
// Drag/resize/persistence of the windows is covered in hud-windows.spec.ts.

// ISL-143: phone density. At each phone size every panel (Contacts, Fleet orders, the context menu) is opened on its own, with the combat HUD and toasts present:
// nothing overlaps, one panel at a time, every control is at least 44 px, the game keeps at least 35% of the screen, a portrait sheet starts at half height.
const PHONES = [{ name: '390x844', width: 390, height: 844 }, { name: '360x780', width: 360, height: 780 }, { name: '844x390', width: 844, height: 390 }];
const PANELS: { name: string; open: (page: Page) => Promise<void>; root: string }[] = [
  { name: 'contacts', open: openContacts, root: '#clist' },
  { name: 'fleet', open: openFleet, root: '#wingmenu' },
  { name: 'menu', open: openMenu, root: '#radial' },
];
const TOUCH = '#btns button, #menu-btn, #radial button, #sens button, #fleet button, #wingmenu button, #clist button, .win-close, #tgt .tx';
for (const vp of PHONES) for (const panel of PANELS) {
  test(`HUD phone panel: ${panel.name} @ ${vp.name}`, async ({ hudPage: page }, info) => {
    test.setTimeout(180_000);
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await boot(page, vp);
    await hireWingmen(page);
    await ev(page, g => { const pl = g.world.player; for (let i = 0; i < 3; i++) g.world.arena.spawn('pirate', 'redwake', pl.x + 500 * Math.cos(i * 2.1), pl.z + 500 * Math.sin(i * 2.1)); g.world.cycleTarget(true); });
    await page.waitForFunction(() => document.getElementById('hud')!.classList.contains('combat'), null, { timeout: 30000 });
    await ev(page, g => { for (const m of ['Assist on', 'Target locked', 'Shield low']) g.world.on.toast(m); });
    await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    await page.screenshot({ path: info.outputPath(`closed-${panel.name}-${vp.name}.png`) });
    await panel.open(page);
    await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    await page.screenshot({ path: info.outputPath(`panel-open-${panel.name}-${vp.name}.png`) });
    const label = `${panel.name} @ ${vp.name}`;
    // The crowded state must still be present while overlaps are measured: toasts re-posted, combat HUD up, panel open. A retry can only wait for the
    // layout to settle, never for the crowd to leave.
    const crowded = async () => {
      await ev(page, g => { for (const m of ['Assist on', 'Target locked', 'Shield low']) g.world.on.toast(m); });
      await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
      return page.evaluate(root => {
        const shown = (e: Element | null) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
        return { toast: shown(document.getElementById('toast')) && !!document.querySelector('#toast > *'), combat: document.getElementById('hud')!.classList.contains('combat') && shown(document.getElementById('cmb')), panel: shown(document.querySelector(root)) };
      }, panel.root);
    };
    let problems: string[] = [];
    for (let i = 0; i < 8; i++) {
      expect(await crowded(), 'toasts, combat HUD and the panel are all present while measuring').toEqual({ toast: true, combat: true, panel: true });
      problems = await hudProblems(page, label, [...HUD_SELECTORS, MENU_SHEET]);
      if (!problems.length) break;
      await page.waitForTimeout(250);
    }
    expect(problems, problems.join('\n')).toEqual([]);
    // Dock: with any panel open the rails collapse into the one dock button and the radar steps aside.
    const dock = await page.evaluate(() => {
      const shown = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden'; };
      return { sheet: document.getElementById('hud')!.hasAttribute('data-sheet'), rails: [...document.querySelectorAll('#btns > *')].filter(shown).map(e => e.id || e.tagName), radar: shown(document.getElementById('radar')!) };
    });
    expect(dock, 'rails collapsed into the dock').toEqual({ sheet: true, rails: ['k-dock'], radar: false });
    const m = await page.evaluate(({ touch, root }) => {
      const shown = (e: Element) => { const r = e.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; for (let n: Element | null = e; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden') return false; } return true; };
      const open = ['#clist', '#wingmenu', '#menu.open #radial'].filter(s => { const e = document.querySelector(s); return !!e && shown(e); });
      const small = [...document.querySelectorAll(touch)].filter(shown).map(e => ({ n: (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + [...e.classList].join('.')), r: e.getBoundingClientRect() }))
        .filter(x => Math.min(x.r.width, x.r.height) < 43.5).map(x => `${x.n} ${x.r.width.toFixed(1)}x${x.r.height.toFixed(1)}`);
      // Share of the screen not under the open panel, the status block or the dock/rails, sampled on a 10 px grid.
      const cover = [root, '#lcol', '#btns', '#radar'].map(s => document.querySelector(s)).filter((e): e is Element => !!e && shown(e)).map(e => e.getBoundingClientRect());
      let free = 0, n = 0;
      for (let x = 5; x < innerWidth; x += 10) for (let y = 5; y < innerHeight; y += 10) { n++; if (!cover.some(r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) free++; }
      const rr = document.querySelector(root)!.getBoundingClientRect();
      return { open, small, game: free / n, panelH: rr.height, panelW: rr.width, panelR: rr.right };
    }, { touch: TOUCH, root: panel.root });
    expect(m.open, 'one panel at a time').toEqual([panel.root === '#radial' ? '#menu.open #radial' : panel.root]);
    expect(m.small, 'touch targets under 44 px').toEqual([]);
    expect(m.game, 'share of the screen that still shows the game').toBeGreaterThanOrEqual(0.35);
    // Every panel, the radial menu included, is a sheet: portrait spans the width from half height up; landscape is a right-hand side sheet under half the width.
    if (vp.height > vp.width) { expect(m.panelH).toBeGreaterThanOrEqual(vp.height * 0.5 - 1); expect(m.panelW).toBeGreaterThanOrEqual(vp.width - 20); }
    else { expect(m.panelW).toBeLessThanOrEqual(vp.width * 0.45 + 1); expect(m.panelR).toBeGreaterThanOrEqual(vp.width - 12); }
    expect(errors).toEqual([]);
  });
}
// ISL-161: the portrait menu sheet is dragged by its top handle from half height to full (capped at 55% of the screen so a band stays clear for the reticle) and back, like the window sheets, with no overlap in any state.
for (const vp of PHONES.filter(v => v.height > v.width)) {
  test(`HUD phone panel: the menu sheet drags half -> full -> half @ ${vp.name}`, async ({ hudPage: page }, info) => {
    test.setTimeout(180_000);
    await boot(page, vp);
    await ev(page, g => { const pl = g.world.player; for (let i = 0; i < 3; i++) g.world.arena.spawn('pirate', 'redwake', pl.x + 500 * Math.cos(i * 2.1), pl.z + 500 * Math.sin(i * 2.1)); g.world.cycleTarget(true); });
    await page.waitForFunction(() => document.getElementById('hud')!.classList.contains('combat'), null, { timeout: 30000 });
    await openMenu(page);
    const settle = () => page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    const sheet = async () => (await page.locator('#radial').boundingBox())!;
    const grip = async () => { const b = (await page.locator('#radial .sheet-grip').boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const dragTo = async (to: number) => {
      const g = await grip(); await page.mouse.move(g.x, g.y); await page.mouse.down();
      await page.mouse.move(g.x, (g.y + to) / 2, { steps: 4 }); await page.mouse.move(g.x, to, { steps: 4 }); await page.mouse.up(); await settle();
    };
    const check = async (state: string) => {
      let problems: string[] = [];
      for (let i = 0; i < 20; i++) { problems = await hudProblems(page, `menu sheet ${state} @ ${vp.name}`, [...HUD_SELECTORS, MENU_SHEET]); if (!problems.length) break; await page.waitForTimeout(250); }
      expect(problems, problems.join('\n')).toEqual([]);
      // The player's reticle stays visible, inside the screen and clear of the sheet (overlap above skips hidden elements, so assert visibility explicitly).
      // The camera eases toward the new free area after the sheet resizes, so poll until the ring has settled.
      await expect.poll(async () => {
        const ring = await page.locator('#rt-ring').boundingBox(), sh = await sheet();
        const hidden = await page.evaluate(() => getComputedStyle(document.getElementById('reticle')!).visibility !== 'visible');
        if (!ring) return 'reticle not visible'; if (hidden) return 'reticle hidden';
        if (ring.x < 0 || ring.y < 0 || ring.x + ring.width > vp.width) return `reticle outside the screen (${ring.x.toFixed(0)},${ring.y.toFixed(0)})`;
        if (ring.y + ring.height > sh.y + 1) return `reticle bottom ${ring.y + ring.height} below sheet top ${sh.y}`;
        return 'ok';
      }, { message: `reticle visible, inside the screen and above the sheet (${state} @ ${vp.name})`, timeout: 8000 }).toBe('ok');
    };
    await settle();
    const half = await sheet(); expect(half.height).toBeGreaterThanOrEqual(vp.height * 0.5 - 1); expect(half.height).toBeLessThanOrEqual(vp.height * 0.5 + 1);
    await check('half');
    await dragTo(0);
    const full = await sheet(); expect(full.height, 'dragging the handle up grows the sheet').toBeGreaterThan(half.height + 20);
    expect(full.y + full.height, 'the bottom edge stays above the dock').toBeCloseTo(half.y + half.height, 0);
    await check('full');
    await page.screenshot({ path: info.outputPath(`menu-sheet-full-${vp.name}.png`) });
    await dragTo(vp.height);
    const back = await sheet(); expect(Math.abs(back.height - half.height), 'dragging back down returns to half height').toBeLessThanOrEqual(1);
    await check('half again');
  });
}
// One panel at a time on phones: opening a second panel closes the first.
for (const vp of PHONES) {
  test(`HUD phone panel: opening another panel closes the first @ ${vp.name}`, async ({ hudPage: page }) => {
    test.setTimeout(180_000);
    await boot(page, vp);
    await openContacts(page); await openFleet(page);
    await expect(page.locator('#clist')).toBeHidden(); await expect(page.locator('#wingmenu.open')).toBeVisible();
    await openMenu(page); await expect(page.locator('#wingmenu.open')).toHaveCount(0);
    await openContacts(page); await expect(page.locator('#menu.open')).toHaveCount(0);
  });
}
