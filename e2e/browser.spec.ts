import { test, expect } from '@playwright/test';

test('GPU resources return to baseline after 20 jumps (real WebGL)', async ({ page }) => {
  await page.goto('http://localhost:5191/?debug');
  await page.getByText('Skip tutorial').click();
  await page.waitForFunction(() => (window as any).__game);
  const sample = () => page.evaluate(() => {
    const w = (window as any).__game; w.world.render(0.016); const c = w.world.gpuCounts();
    return { geometries: c.geometries, textures: c.textures, disposed: c.disposed };
  });
  const jump = (n: number) => page.evaluate((n) => {
    const g = (window as any).__game; const gal = g.galaxy(); const P = g.P(); const w = g.world;
    for (let i = 0; i < n; i++) { const from = P.sys; P.sys = gal[from].links[i % gal[from].links.length]; P.pos = null; w.load(P.sys, from); w.render(0.016); }
    return P.sys;
  }, n);
  const start = await page.evaluate(() => (window as any).__game.P().sys);
  // Settle: one round trip so persistent shared resources (glow texture, bolt geometry, caches) are already allocated.
  await jump(2); await page.evaluate((s) => { const g = (window as any).__game; g.P().sys = s; g.P().pos = null; g.world.load(s, -1); }, start);
  const baseline = await sample();
  const counts: number[] = [];
  for (let k = 0; k < 20; k++) { await jump(1); counts.push((await sample()).geometries); }
  await page.evaluate((s) => { const g = (window as any).__game; g.P().sys = s; g.P().pos = null; g.world.load(s, -1); }, start);
  const after = await sample();
  console.log('baseline', baseline, 'after20', after, 'geometry counts per jump', counts.join(','));
  expect(after.textures).toBe(baseline.textures);
  // Geometry count depends on traffic/asteroids in the system, so allow scene variation but not accumulation.
  expect(Math.abs(after.geometries - baseline.geometries)).toBeLessThanOrEqual(Math.max(40, baseline.geometries));
  expect(Math.max(...counts)).toBeLessThan(baseline.geometries * 4 + 200);
  expect(after.disposed).toBeGreaterThan(0);
});

test('offline first launch works after one online visit (production build, subpath)', async ({ browser }) => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('http://localhost:5192/driftline/');
  await page.waitForFunction(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  await page.waitForFunction(async () => (await caches.keys()).some(k => k.startsWith('driftline-')));
  expect(await page.evaluate(() => !!(window as any).__game)).toBe(false);
  await page.waitForTimeout(500);
  await page.close();
  await ctx.setOffline(true);
  const offline = await ctx.newPage(); offline.on('pageerror', e => errors.push(String(e)));
  await offline.goto('http://localhost:5192/driftline/');
  await expect(offline.getByText('New game')).toBeVisible();
  await offline.getByText('Skip tutorial').click();
  await expect(offline.locator('#hud')).toBeVisible();
  await offline.waitForTimeout(1500);
  expect(await offline.locator('#i-sys').textContent()).not.toBe('');
  expect(errors).toEqual([]);
  await ctx.close();
});

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const vp of [{ name: 'portrait', width: 390, height: 844 }, { name: 'landscape', width: 844, height: 390 }]) {
  // The old MAP button now lives in the radial menu (design 6.2). Closed, it must not exist on screen; open, it and its siblings must clear the status block.
  test(`HUD status block does not overlap the menu button or the radial menu (${vp.name})`, async ({ page }, info) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:5191/');
    await page.getByText('Skip tutorial').click();
    await page.waitForSelector('#i-sp', { state: 'attached' });
    await page.waitForTimeout(1000);
    const box = async (s: string) => (await page.locator(s).boundingBox())!;
    const stat = await box('#stat'), info_ = await box('#info'), menuBtn = await box('#menu-btn');
    expect(await page.locator('[data-h="galaxy"]').isVisible()).toBe(false); // collapsed
    expect(overlaps(stat, menuBtn)).toBe(false);
    await page.locator('#menu-btn').click();
    await expect(page.locator('[data-h="galaxy"]')).toBeVisible();
    await page.waitForTimeout(350); // radial transition
    await page.screenshot({ path: info.outputPath(`hud-${vp.name}.png`) });
    for (const sel of ['[data-h="galaxy"]', '[data-h="system"]', '[data-h="menu"]', '#k-shake', '#k-dmg']) {
      const r = await box(sel);
      console.log(vp.name, sel, r);
      expect(overlaps(info_, r), `${sel} overlaps the speed readout`).toBe(false);
      expect(overlaps(stat, r), `${sel} overlaps the status block`).toBe(false);
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(vp.width); expect(r.y + r.height).toBeLessThanOrEqual(vp.height);
    }
    // The radial must not cover the weapon cluster either.
    const btns = await box('#btns');
    for (const sel of ['[data-h="galaxy"]', '[data-h="system"]', '[data-h="menu"]']) expect(overlaps(btns, await box(sel))).toBe(false);
    await page.keyboard.press('Escape'); // closes the radial first, then (second press) would open the ship menu
    await expect(page.locator('[data-h="galaxy"]')).toBeHidden();
  });
}

// Design 3.6 smoke sequence: fly, dock, save, reload, continue. Runs against the dev server (window.__game).
test('fly, dock, save, reload and continue restores the same game', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('http://localhost:5191/?debug');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByText('Skip tutorial').click();
  await page.waitForFunction(() => (window as any).__game);
  const state = () => page.evaluate(() => { const g = (window as any).__game; const p = g.world.player; return { speed: Math.hypot(p.vx, p.vz), x: p.x, z: p.z, dv: g.world.deltaV(), tick: g.world.arena.sim.tick, assist: g.world.assist }; });
  // Fly: hold forward thrust; the fixed-step sim advances, the ship accelerates and spends reaction mass.
  const s0 = await state();
  // Hold thrust for sim time, not wall time: on a slow software-GL runner frames exceed the 0.25 s step clamp and the sim runs slower than real time.
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(t => (window as any).__game.world.arena.sim.tick > t + 40, s0.tick, { timeout: 60000 });
  await page.keyboard.up('ArrowUp');
  const s1 = await state();
  expect(s1.tick).toBeGreaterThan(s0.tick + 30); expect(s1.speed).toBeGreaterThan(s0.speed); expect(s1.dv).toBeLessThan(s0.dv);
  // Flight assist toggle.
  await page.keyboard.press('KeyZ'); expect((await state()).assist).toBe(false);
  await page.keyboard.press('KeyZ'); expect((await state()).assist).toBe(true);
  // Dock at the nearby trade hub through the context button.
  await page.waitForFunction(() => (window as any).__game.world.context.kind === 'body', null, { timeout: 30000 }).catch(() => { });
  await page.evaluate(() => { const g = (window as any).__game; const w = g.world; const hub = w.det.bodies.find((b: any) => b.sub === 'tradehub'); w.player.x = hub.x + 120; w.player.z = hub.z; w.player.vx = w.player.vz = 0; });
  await page.waitForFunction(() => (window as any).__game.world.context.kind === 'body');
  await page.locator('#k-ctx').click();
  await expect(page.locator('#overlay button[data-a="depart"]')).toBeVisible();
  const before = await page.evaluate(() => { const P = (window as any).__game.P(); return { credits: P.credits, epoch: P.gclock.epoch, sys: P.sys, name: P.name }; });
  await page.locator('#overlay button[data-a="depart"]').click(); // saves
  await page.reload();
  await page.getByText('Continue').click();
  await page.waitForFunction(() => (window as any).__game);
  const after = await page.evaluate(() => { const P = (window as any).__game.P(); return { credits: P.credits, epoch: P.gclock.epoch, sys: P.sys, name: P.name }; });
  expect(after).toEqual(before);
  expect((await state()).tick).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

// Combat HUD (ISL-34): the fire-control panel, expanded status panel and warning banner must not overlap other HUD
// controls in either orientation, and a preset tap must reach the arena. Runs on the dev server (window.__game).
for (const vp of [{ name: 'portrait', width: 390, height: 844 }, { name: 'landscape', width: 844, height: 390 }]) {
  test(`combat HUD panels do not overlap other HUD controls (${vp.name})`, async ({ page }, info) => {
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:5191/?debug');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByText('Skip tutorial').click();
    await page.waitForFunction(() => (window as any).__game);
    // Force the panels open (no combat in a fresh game) and show the longest text the banner can carry.
    await page.evaluate(() => { document.getElementById('cmb')!.dataset.force = '1'; });
    await page.locator('#cmb-toggle').waitFor({ state: 'visible' });
    await page.locator('#cmb-toggle').click();
    await page.evaluate(() => { const w = document.getElementById('cmb-warn')!; w.style.display = 'block'; w.textContent = 'LOCK WARNING · impact 12s'; });
    await page.waitForTimeout(400);
    await page.screenshot({ path: info.outputPath(`combat-hud-${vp.name}.png`) });
    const rect = async (s: string) => page.locator(s).evaluateAll(els => els.filter(e => { const r = (e as HTMLElement).getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none'; }).map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
    const mine = [...await rect('#cmb-presets button'), ...await rect('#cmb-toggle'), ...await rect('#cmb-body'), ...await rect('#cmb-warn')];
    expect(mine.length).toBeGreaterThanOrEqual(5);
    const others = [...await rect('#info'), ...await rect('#stat .bars'), ...await rect('#topbtns button'), ...await rect('#radar'), ...await rect('#tgt'), ...await rect('#navbox'), ...await rect('#btns button')];
    const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const a of mine) for (const b of others) expect(hit(a, b), `${JSON.stringify(a)} overlaps ${JSON.stringify(b)}`).toBe(false);
    for (const a of mine) { expect(a.x).toBeGreaterThanOrEqual(0); expect(a.x + a.w).toBeLessThanOrEqual(vp.width); expect(a.y).toBeGreaterThanOrEqual(0); expect(a.y + a.h).toBeLessThanOrEqual(vp.height); }
    // one tap on a preset reaches the arena
    await page.locator('#cmb-presets button[data-preset="alpha"]').click();
    expect(await page.evaluate(() => (window as any).__game.world.arena.preset)).toBe('alpha');
    await page.locator('#cmb-presets button[data-preset="defensive"]').click();
    expect(await page.evaluate(() => (window as any).__game.world.arena.preset)).toBe('defensive');
    expect(errors).toEqual([]);
  });
}

// Wingmen (ISL-40): hire at a cantina, see the fleet chip, issue an order from the command menu, and keep the chips and menu
// clear of every other HUD control in both orientations. Runs on the dev server (window.__game).
for (const vp of [{ name: 'portrait', width: 390, height: 844 }, { name: 'landscape', width: 844, height: 390 }]) {
  test(`hire a wingman, issue an order, HUD stays clear (${vp.name})`, async ({ page }, info) => {
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:5191/?debug');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByText('New game').click();
    await page.waitForFunction(() => (window as any).__game);
    // Dock at a station with a cantina in the home system, through the real context button.
    await page.evaluate(() => {
      const w = (window as any).__game.world; const b = w.det.bodies.find((x: any) => x.kind === 'station' && x.sites[0]?.services.includes('bar'));
      w.player.x = b.x + b.radius + 60; w.player.z = b.z; w.player.vx = w.player.vz = 0; w.nav = b;
    });
    await page.waitForFunction(() => (window as any).__game.world.context.kind === 'body');
    await page.locator('#k-ctx').click();
    await page.locator('#overlay button[data-a="tab"][data-v="bar"]').click();
    await expect(page.getByText('Pilots for hire')).toBeVisible();
    await page.locator('#overlay button[data-a="whire"]:not([disabled])').first().click();
    await expect(page.getByText(/Your wingmen · 1\//)).toBeVisible();
    await page.locator('#overlay button[data-a="depart"]').click();
    if (await page.locator('#overlay button[data-a="close"]').count()) await page.locator('#overlay button[data-a="close"]').click();
    // The fleet chip appears; tapping it opens the command menu and an order reaches the wingman.
    const chip = page.locator('#fleet button[data-slot="0"]');
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(page.locator('#wingmenu')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`fleet-${vp.name}.png`) });
    const rect = async (s: string) => page.locator(s).evaluateAll(els => els.filter(e => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none'; }).map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
    const mine = [...await rect('#fleet button'), ...await rect('#wingmenu')];
    const others = [...await rect('#info'), ...await rect('#stat .bars'), ...await rect('#topbtns button'), ...await rect('#radar'), ...await rect('#tgt'), ...await rect('#navbox'), ...await rect('#btns button'), ...await rect('#cmb button')];
    const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const a of mine) for (const b of others) expect(hit(a, b), `${JSON.stringify(a)} overlaps ${JSON.stringify(b)}`).toBe(false);
    for (const a of mine) { expect(a.x).toBeGreaterThanOrEqual(0); expect(a.x + a.w).toBeLessThanOrEqual(vp.width); expect(a.y).toBeGreaterThanOrEqual(0); expect(a.y + a.h).toBeLessThanOrEqual(vp.height); }
    await page.locator('#wingmenu button[data-order="hold"]').click();
    expect(await page.evaluate(() => (window as any).__game.P().fleet[0].order)).toBe('hold');
    await expect(page.locator('#wingmenu')).toBeHidden();
    expect(await page.evaluate(() => (window as any).__game.world.arena.ships.filter((s: any) => s.wing).length)).toBe(1);
    expect(errors).toEqual([]);
  });
}
