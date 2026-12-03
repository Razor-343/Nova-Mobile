import { test, expect, Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// ISL-120: player stations in space. Claim an orbit -> a marker beacon appears in orbit (map, scan list, HUD) -> fly to it on
// the autopilot and dock -> order the core -> the model changes. Plus the contact sheet of one station growing from 0 to 12
// modules (docs/screenshots/isl-120/, embedded in the PR). Runs against the dev server (window.__game).
const PORT = process.env.E2E_DEV_PORT ?? 5191;
const URL = `http://localhost:${PORT}/?debug`;
const OUT = 'docs/screenshots/isl-120';
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

/** Frame intervals over `ms` from requestAnimationFrame (the galaxy-scale sampler), plus the scene's own CPU frame time (update +
 *  render, `world.stats.frameMs`, smoothed) at the end. */
async function frames(page: Page, ms: number) {
  return page.evaluate(ms => new Promise<{ d: number[]; renderMs: number }>(res => {
    const d: number[] = []; let last = performance.now(); const end = last + ms;
    const f = (t: number) => { d.push(t - last); last = t; if (t < end) requestAnimationFrame(f); else { d.shift(); res({ d, renderMs: (window as any).__game.world.stats.frameMs }); } };
    requestAnimationFrame(f);
  }), ms);
}
const r1 = (x: number) => Math.round(x * 10) / 10;
/** Pools several frame samples: p95 over all their frames, scene frame time as the mean of the samples. */
const pool = (runs: { d: number[]; renderMs: number }[]) => {
  const d = runs.flatMap(r => r.d).sort((a, b) => a - b);
  return { p95: d[Math.floor(d.length * 0.95)] ?? 0, n: d.length, renderMs: runs.reduce((a, r) => a + r.renderMs, 0) / runs.length };
};

async function start(page: Page) { await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }

/** Loads the first quiet, unpirated system with a claimable rocky world, and parks beside it. Returns its body id. */
async function parkAtClaimable(page: Page): Promise<string> {
  const id = await page.evaluate(() => {
    const g = (window as any).__game, w = g.world, gal = g.galaxy(), P = g.P();
    for (let i = 0; i < gal.length; i++) {
      if (gal[i].danger > 0.2 || gal[i].faction === 'none') continue;
      const det = g.systemDetail(i); const b = det.bodies.find((x: any) => (x.kind === 'moon' || x.kind === 'planet') && x.sub !== 'gas' && x.sub !== 'icegiant' && Object.keys(x.res).length);
      if (!b) continue;
      if (i !== P.sys) { const from = P.sys; P.sys = i; P.pos = null; w.load(i, from); }
      const live = w.det.bodies[b.idx]; w.player.x = live.x + live.radius + 60; w.player.z = live.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false;
      for (const s of w.ships) if (!s.isPlayer) s.dead = true; // no traffic or hails in the way
      return live.id as string;
    }
    return '';
  });
  expect(id, 'a claimable body').not.toBe('');
  return id;
}
const card = (page: Page, a: string, v?: string) => page.locator(`#overlay button[data-a="${a}"]${v !== undefined ? `[data-v="${v}"]` : ''}`);
async function pressContext(page: Page) {
  for (let i = 0; i < 6; i++) { const h = page.locator('#overlay button[data-a="hailfight"]'); if (await h.count()) await h.click(); try { await page.locator('#k-ctx').click({ timeout: 4000 }); return; } catch (e) { if (i === 5) throw e; } }
}
/** The player's station body in the loaded system, as the arena sees it. */
const station = (page: Page) => page.evaluate(() => {
  const w = (window as any).__game.world, h = (window as any).__game.P().bases.list[0];
  const i = w.det.bodies.findIndex((b: any) => b.holding === h?.id); if (i < 0) return null;
  const b = w.det.bodies[i], m = w.bodyMesh[i];
  return { idx: i, id: b.id, name: b.name, key: m?.userData.key as string, inScene: !!m?.parent, sites: b.sites.map((s: any) => s.id) };
});

test('gallery: one player station at 0, 1, 4 and 12 modules', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://localhost:${PORT}/e2e/gallery/gallery.html?sheet=player-stations`);
  await page.waitForFunction(() => (window as any).__gallery?.done, null, { timeout: 90_000 });
  const info = await page.evaluate(() => (window as any).__gallery);
  await page.setViewportSize({ width: info.width, height: info.height });
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: `${OUT}/player-stations.png`, fullPage: true });
  console.log('GALLERY', JSON.stringify(info));
  expect(info.tiles).toBe(8);
  expect(info.maxTileTriangles).toBeLessThan(12000);
  expect(errors).toEqual([]);
});

test('claim an orbit, see the beacon in space, fly there and dock, order the core, watch the model change', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.setViewportSize({ width: 844, height: 390 });
  await start(page); const hostId = await parkAtClaimable(page);
  await page.evaluate(() => { (window as any).__game.P().credits = 2_000_000; });
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && !!c.label; });
  await pressContext(page);
  await card(page, 'bclaim', 'orbit').click();
  await card(page, 'bclaimgo', 'orbit').click();
  await expect(page.locator('#overlay')).toContainText('dock there to order the core');
  // The orbit screen no longer lists the station as a landing site.
  const siteId = await page.evaluate(() => { const P = (window as any).__game.P(); return `${P.bases.list[0].body}/${P.bases.list[0].id}`; });
  await expect(page.locator(`#overlay .card.site:not(.yours) button[data-a="land"][data-v="${siteId}"]`)).toHaveCount(0);
  // The Your station card instead sets course for it (ISL-119 card, ISL-120 label).
  await expect(page.locator(`#overlay .card.yours button[data-a="land"][data-v="${siteId}"]`)).toHaveText('Set course');
  await card(page, 'close').click();

  // In space: a station body with the holding's site, its beacon model in the scene, on the scan list and the system map.
  await page.waitForFunction(() => { const w = (window as any).__game.world; return w.det.bodies.some((b: any) => b.holding); });
  // The model joins the scene on a later frame and the sensors list the body on their next pass (SENSE_INTERVAL of game
  // time); with slow software-GL frames no fixed real-time wait covers either, so poll for both (ISL-178).
  await expect.poll(async () => (await station(page))?.inScene, { message: 'station model in the scene', timeout: 5000 }).toBe(true);
  let st = (await station(page))!;
  expect(st.sites).toEqual([siteId]); expect(st.key).toMatch(/^beacon/);
  await expect.poll(() => page.evaluate((id) => { const w = (window as any).__game.world; return w.arena.sensors.view(w.player.x, w.player.z, false).some((v: any) => v.id === `b:${id}`); }, st.id),
    { message: 'station on the scan list', timeout: 5000 }).toBe(true);
  await page.locator('#radar').click(); // the radar opens the system map
  const row = page.locator('#overlay .card', { hasText: st.name }).filter({ hasText: 'Your station' }).first();
  await row.scrollIntoViewIfNeeded(); await expect(row).toBeVisible();
  await expect(page.locator('#overlay')).toContainText(st.name);
  await page.screenshot({ path: test.info().outputPath('system-map.png') });
  await card(page, 'close').click();

  // Fly: from a few thousand units out (on the real layout the station orbits at real altitude, possibly across the world,
  // like any NPC station: that leg is the cruise drive's, tested elsewhere), the autopilot until the context button offers DOCK.
  await page.evaluate((idx) => {
    const w = (window as any).__game.world, b = w.det.bodies[idx], p = w.player;
    p.x = b.x + 2500; p.z = b.z + 1200; p.vx = p.vz = 0; w.nav = b; w.autopilot = true;
  }, st.idx);
  await page.waitForFunction((idx) => { const w = (window as any).__game.world, c = w.context; return c.label === 'DOCK' && c.body === w.det.bodies[idx]; }, st.idx, { timeout: 150_000 });
  await page.screenshot({ path: test.info().outputPath('beacon-in-space.png') });
  await pressContext(page);
  // Docked: the station's own screen with the Holding tab; order the core.
  await page.locator('#overlay [data-a="tab"][data-v="base"]').click();
  await card(page, 'border', 'core').click();
  await expect(page.locator('#overlay')).toContainText('Materials needed');
  await page.locator('#overlay button[data-a="depart"]').click();
  await page.waitForTimeout(500);
  st = (await station(page))!;
  expect(st.key).toMatch(/^hub0\.1b/); // the core under scaffolding replaced the beacon
  await page.screenshot({ path: test.info().outputPath('core-ordered.png') });
  void hostId;
  expect(errors).toEqual([]);
});

test('8 stations x 12 modules in one view stay inside the busiest-scene budgets, and an unchanged station is never rebuilt', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.setViewportSize({ width: 844, height: 390 });
  await start(page); await parkAtClaimable(page);
  const placed = await page.evaluate(async () => {
    const g = (window as any).__game, w = g.world, P = g.P();
    const { touchBases, syncDiff } = await import('/src/sim/game/bases.ts');
    const hosts = w.det.bodies.filter((b: any) => (b.kind === 'planet' || b.kind === 'moon' || b.kind === 'field') && !b.holding).slice(0, 8);
    const ids = ['core', 'reactor', 'dock', 'habitat', 'storage', 'factory', 'shipyard', 'turret', 'sensor', 'market', 'rig', 'refinery'];
    P.bases.list = hosts.map((b: any, i: number) => ({ id: `h${i + 1}`, name: `Test ${i + 1} Station`, sys: P.sys, body: b.id, mode: 'orbit', kind: 'station', since: 1,
      modules: ids.map(id => ({ id, level: 1, state: 'built', need: {}, days: 0, downUntil: 0 })), sell: true, besiegedUntil: 0, raidsHeld: 0, raidsLost: 0, last: '' }));
    P.bases.nextId = 9; syncDiff(); touchBases();
    return hosts.length;
  });
  expect(placed, 'eight hosts in one system').toBe(8);
  await page.waitForTimeout(500);
  // Bring the eight stations into one frame: stations 2-8 ride a ring round station 1 (the orbit update places them every step),
  // and the ship sits beside station 1.
  await page.evaluate(() => {
    const w = (window as any).__game.world, pl = w.player, st = w.det.bodies.filter((b: any) => b.holding), s0 = st[0];
    for (const s of w.ships) if (!s.isPlayer) s.dead = true;
    // (test-only placement: the next holdings change re-derives these bodies on their real orbits)
    st.slice(1).forEach((b: any, i: number) => { b.parent = s0.idx; b.orbit = null; b.orbitR = 620; b.w = 0; b.a0 = i * Math.PI * 2 / 7; });
    pl.x = s0.x; pl.z = s0.z + 260; pl.vx = pl.vz = 0; w.autopilot = false; w.cruise = false; w.camH = 1100;
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const w = (window as any).__game.world, pl = w.player, s0 = w.det.bodies.find((b: any) => b.holding); pl.x = s0.x; pl.z = s0.z + 260; pl.vx = pl.vz = 0; });
  await page.waitForTimeout(1500);
  const inView = await page.evaluate(() => { const w = (window as any).__game.world; return w.det.bodies.filter((b: any) => b.holding).filter((b: any) => { const s = w.project(b.x, w.bodyY(b), b.z); return s && s.x > 0 && s.y > 0 && s.x < innerWidth && s.y < innerHeight; }).length; });
  expect(inView, 'stations on screen').toBe(8);
  const keys0 = await page.evaluate(() => { const w = (window as any).__game.world; return w.det.bodies.map((b: any, i: number) => b.holding ? w.bodyMesh[i].userData.key : null).filter(Boolean); });
  expect(keys0).toHaveLength(8);
  const calls: number[] = [], tris: number[] = [];
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(250);
    const s = await page.evaluate(() => { const w = (window as any).__game.world; return { c: w.stats.calls, t: w.stats.triangles }; });
    calls.push(s.c); tris.push(s.t);
  }
  // Frame time, A/B in the same view: the eight station meshes hidden (baseline) and shown, alternating in three rounds and pooled.
  // The scene's own CPU frame time (update + render, not capped by vsync) is gated: within 1.25x + 4 ms of the baseline, applied
  // when the runner renders at least 20 frames per side. Wall-clock frame p95 is only recorded (report + test annotation): on the CI
  // runner (software GL, vsync-quantised, ~30-100 frames) it swings by whole vsync multiples between runs, too noisy to assert.
  const showStations = (on: boolean) => page.evaluate(on => { const w = (window as any).__game.world; for (const m of w.bodyMesh) if (m?.userData.player) m.visible = on; }, on);
  const hiddenRuns: { d: number[]; renderMs: number }[] = [], shownRuns: typeof hiddenRuns = [];
  for (let round = 0; round < 3; round++) {
    await showStations(false); await page.waitForTimeout(500); hiddenRuns.push(await frames(page, 2000));
    await showStations(true); await page.waitForTimeout(500); shownRuns.push(await frames(page, 2000));
  }
  const base = pool(hiddenRuns), loaded = pool(shownRuns);
  await page.screenshot({ path: `${OUT}/eight-stations.png` });
  // a day passes (the holdings version moves) with no module change: no station is rebuilt
  const rebuilt = await page.evaluate(async () => {
    const w = (window as any).__game.world, before = w.bodyMesh.filter((m: any) => m.userData.player).map((m: any) => m.userData.spin.children[0].geometry);
    (await import('/src/sim/game/bases.ts')).touchBases(); await new Promise(r => setTimeout(r, 300));
    return w.bodyMesh.filter((m: any) => m.userData.player).filter((m: any, i: number) => m.userData.spin.children[0].geometry !== before[i]).length;
  });
  const report = { stations: 8, modules: 12, maxCalls: Math.max(...calls), maxTriangles: Math.max(...tris),
    frameP95Ms: { hidden: r1(base.p95), shown: r1(loaded.p95), frames: [base.n, loaded.n] }, sceneFrameMs: { hidden: r1(base.renderMs), shown: r1(loaded.renderMs) } };
  console.log('PLAYER STATIONS SCENE', JSON.stringify(report));
  test.info().annotations.push({ type: 'frame p95 ms (8 stations hidden vs shown, recorded only)',
    description: `${report.frameP95Ms.hidden} vs ${report.frameP95Ms.shown} over ${base.n}/${loaded.n} frames; scene frame ${report.sceneFrameMs.hidden} vs ${report.sceneFrameMs.shown} ms` });
  expect(rebuilt).toBe(0);
  expect(report.maxCalls).toBeLessThanOrEqual(150);
  expect(report.maxTriangles).toBeLessThanOrEqual(400_000);
  if (base.n >= 20 && loaded.n >= 20)
    expect(loaded.renderMs, 'scene frame time with the 8 stations vs without').toBeLessThan(base.renderMs * 1.25 + 4);
  expect(errors).toEqual([]);
});
