// ISL-186: walkable station and base interiors on a real (software) WebGL context.
//  - dock -> choose the station -> walk to the mission board -> the existing station screen opens on that tab -> Depart returns to the interior -> leave,
//    for an NPC station and for a player station; GPU resource counts return to the baseline;
//  - every station type, a naval base and a shipyard included, and the biggest player station: relative frame-time gate against the exterior of the same session, memory and draw-call budgets;
//  - screenshots (docs/screenshots/isl-186): player station with 1 and 6 modules, an NPC hub, a naval base, a shipyard, on phone portrait and desktop.
// Software GL makes absolute numbers pessimistic: the frame gate is relative (as PR #44), real-phone 60 fps is ISL-28's.
import { test, expect, devices, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

test.use({ ...devices['Pixel 5'] }); // phone portrait (393x851, touch); the desktop screenshots resize the viewport
const PORT = process.env.E2E_DEV_PORT ?? 5191;
const OUT = 'docs/screenshots/isl-186';
const frame = (page: Page) => page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const counts = (page: Page) => page.evaluate(() => { const c = (window as any).__game.world.gpuCounts(); return { geometries: c.geometries, textures: c.textures, programs: c.programs }; });
async function start(page: Page) { await page.goto(`http://localhost:${PORT}/?debug`); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }
/** Render until the lazily created exterior resources stop growing, so the leak baseline is stable. */
const settle = (page: Page) => page.evaluate(() => { const w = (window as any).__game.world; const key = () => { const c = w.gpuCounts(); return `${c.geometries}/${c.textures}/${c.programs}`; }; let last = '', still = 0; for (let i = 0; i < 600 && still < 8; i++) { w.render(0.016); const k = key(); still = k === last ? still + 1 : 0; last = k; } });

/** Puts a player station with these modules beside the ship (the claim itself is ISL-27's; this is the same direct placement the player-stations spec uses). */
async function placePlayerStation(page: Page, modules: string[], building: string[] = []) {
  await page.evaluate(async ({ modules, building }) => {
    const g = (window as any).__game, w = g.world, P = g.P();
    const { touchBases, syncDiff } = await import('/src/sim/game/bases.ts');
    const host = w.det.bodies.find((b: any) => (b.kind === 'planet' || b.kind === 'moon') && b.sub !== 'gas' && b.sub !== 'icegiant' && !b.holding);
    P.bases.list = [{ id: 'h1', name: 'Test Station', sys: P.sys, body: host.id, mode: 'orbit', kind: 'station', since: 1,
      modules: modules.map(id => ({ id, level: 1, state: building.includes(id) ? 'building' : 'built', need: {}, days: 0, downUntil: 0 })), sell: true, besiegedUntil: 0, raidsHeld: 0, raidsLost: 0, last: '' }];
    P.bases.nextId = 2; syncDiff(); touchBases();
  }, { modules, building });
  await page.waitForFunction(() => (window as any).__game.world.det.bodies.some((b: any) => b.holding));
  await page.evaluate(() => {
    const w = (window as any).__game.world, b = w.det.bodies.find((x: any) => x.holding), p = w.player;
    for (const s of w.ships) if (!s.isPlayer) s.dead = true;
    p.x = b.x + b.radius + 60; p.z = b.z; p.vx = p.vz = 0; w.autopilot = false; w.cruise = false;
  });
  await page.waitForFunction(() => { const w = (window as any).__game.world, c = w.context; return c.label === 'DOCK' && c.body?.holding; }, null, { timeout: 15_000 });
}

/** Stand at a counter (a debug teleport; walking there is covered by the unit tests' connectivity checks), then use it. */
async function walkTo(page: Page, tab: string, optional = false) {
  const found = await page.evaluate(tab => { const v = (window as any).__game.interior.view(), p = v.layout.points.find((q: any) => q.tab === tab); if (!p) return false; v.avatar.x = (p.x + 0.5) * 2; v.avatar.z = (p.y + 0.5) * 2 - 0.4; return true; }, tab);
  if (!optional) expect(found, `a ${tab} counter`).toBe(true);
  return found;
}

const dockedId = (page: Page) => page.evaluate(() => (window as any).__game.dockedSite());

async function dockEnterStationUseMissionsLeave(page: Page) {
  await expect(page.locator('#k-interior')).toBeVisible({ timeout: 8000 });
  await page.locator('#k-interior').click(); await expect(page.locator('#i-pick')).toBeVisible();
  await page.locator('#i-pick-station').click(); await expect(page.locator('#interior')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__game.interior.view().layout.kind)).toBe('station');
  await walkTo(page, 'missions');
  const act = page.locator('#i-act'); await expect(act).toBeVisible({ timeout: 20_000 }); await expect(act).toContainText(/board/i);
  await act.click();
  await expect(page.locator('#overlay.open')).toBeVisible(); await expect(page.locator('#overlay nav.tabs button.on')).toHaveAttribute('data-v', 'missions');
  await expect(page.locator('#interior')).toBeHidden(); // the station screen has the screen while it is open
  expect(await page.evaluate(() => !!(window as any).__game.interior.view())).toBe(true); // ...and the interior is still loaded
  await page.locator('#overlay button[data-a="depart"]').click(); // closing returns to the interior
  await expect(page.locator('#overlay.open')).toHaveCount(0); await expect(page.locator('#interior')).toBeVisible();
  expect(await dockedId(page), 'still docked after Depart from a counter (inventory/storage rules)').not.toBeNull();
  // The avatar moves again (from the spawn point, in the open: the counter it was standing at faces a wall).
  await page.evaluate(() => { const v = (window as any).__game.interior.view(), sp = v.layout.spawn; v.avatar.x = (sp.x + 0.5) * 2; v.avatar.z = (sp.y + 0.5) * 2; v.avatar.yaw = 0; });
  const [x0, z0] = await page.evaluate(() => { const a = (window as any).__game.interior.view().avatar; return [a.x, a.z]; });
  await page.keyboard.down('w');
  const st = () => page.evaluate(() => { const v = (window as any).__game.interior.view(); return { x: v.avatar.x, z: v.avatar.z, input: v.input, cls: document.getElementById('interior')?.className, open: document.getElementById('overlay')?.className }; });
  await page.waitForTimeout(800); const s1 = await st();
  await page.keyboard.up('w');
  expect(Math.hypot(s1.x - x0, s1.z - z0)).toBeGreaterThan(0.1);
  // A second counter does not re-run the landing: the market opens straight on its tab.
  // (a player station's market module gives its market counter only when its services include one; the NPC station always has it)
  const hasMarket = await walkTo(page, 'market', true); await frame(page); await frame(page);
  if (hasMarket && await page.locator('#i-act').isVisible()) { await page.locator('#i-act').click(); await expect(page.locator('#overlay nav.tabs button.on')).toHaveAttribute('data-v', 'market'); await page.locator('#overlay button[data-a="depart"]').click(); expect(await dockedId(page)).not.toBeNull(); }
  await page.locator('#i-exit').click(); await expect(page.locator('#interior')).toHaveCount(0);
  expect(await dockedId(page), 'exiting the interior back to flight clears the docked state').toBeNull();
  expect(await page.evaluate(() => (window as any).__game.interior.view())).toBeNull();
}

test.describe('phone portrait', () => {

  test('NPC station: dock, enter, open the mission board, close, leave: no GPU resource leak', async ({ page }) => {
    test.setTimeout(150_000);
    await start(page); await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
    await settle(page); const baseline = await counts(page);
    await dockEnterStationUseMissionsLeave(page);
    await dockEnterStationUseMissionsLeave(page).catch(() => { }); // a second round: same result (best effort; the first is the contract)
    await page.evaluate(() => (window as any).__game.world.render(0.016));
    expect(await counts(page)).toEqual(baseline);
  });

  test('player station: dock, enter, open the contract board, close, leave: no GPU resource leak', async ({ page }) => {
    test.setTimeout(150_000);
    await start(page); await placePlayerStation(page, ['core', 'dock', 'habitat', 'storage', 'market']);
    await settle(page); const baseline = await counts(page);
    await dockEnterStationUseMissionsLeave(page);
    await page.evaluate(() => (window as any).__game.world.render(0.016));
    expect(await counts(page)).toEqual(baseline);
  });

  test('docked station window: Enter station walks in from the window, Depart is still there, no overlap', async ({ page }) => {
    test.setTimeout(300_000);
    await start(page); await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
    await page.waitForFunction(() => (window as any).__game.world.context.label === 'DOCK', null, { timeout: 15_000 });
    await page.locator('#k-ctx').click(); await expect(page.locator('#overlay.open')).toBeVisible();
    const enter = page.locator('#overlay button[data-a="enterstation"]'), depart = page.locator('#overlay button[data-a="depart"]');
    await expect(enter).toBeVisible(); await expect(enter).toHaveText(/enter station/i); await expect(depart).toBeVisible();
    const a = (await enter.boundingBox())!, b = (await depart.boundingBox())!, vp = page.viewportSize()!;
    expect(a.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(vp.width); expect(a.y + a.height).toBeLessThanOrEqual(vp.height);
    expect(a.x + a.width, 'Enter station and Depart do not overlap').toBeLessThanOrEqual(b.x + 0.5);
    mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: `${OUT}/dock-window-enter-phone.png`, timeout: 120_000 });
    await enter.click();
    await expect(page.locator('#overlay.open')).toHaveCount(0); await expect(page.locator('#interior')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__game.interior.view().layout.kind)).toBe('station');
    await page.screenshot({ path: `${OUT}/dock-window-entered-phone.png`, timeout: 120_000 });
    expect(await dockedId(page), 'docked while walking the station').not.toBeNull();
    // From the interior the station window does not offer Enter again (Depart returns to the interior).
    await walkTo(page, 'missions'); await expect(page.locator('#i-act')).toBeVisible({ timeout: 20_000 }); await page.locator('#i-act').click();
    await expect(page.locator('#overlay.open')).toBeVisible(); await expect(page.locator('#overlay button[data-a="enterstation"]')).toHaveCount(0);
    await page.locator('#overlay button[data-a="depart"]').click(); await expect(page.locator('#interior')).toBeVisible();
    expect(await dockedId(page), 'Depart from a counter returns to the docked interior').not.toBeNull();
    await page.locator('#i-exit').click(); await expect(page.locator('#interior')).toHaveCount(0);
    expect(await dockedId(page), 'Exit back to flight clears the docked state').toBeNull();
  });

  test('dock window, Enter station, Exit without a counter: back in flight, not docked', async ({ page }) => {
    test.setTimeout(150_000);
    await start(page); await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
    await page.waitForFunction(() => (window as any).__game.world.context.label === 'DOCK', null, { timeout: 15_000 });
    await page.locator('#k-ctx').click(); await page.locator('#overlay button[data-a="enterstation"]').click();
    await expect(page.locator('#interior')).toBeVisible();
    expect(await dockedId(page)).not.toBeNull();
    await page.locator('#i-exit').click(); await expect(page.locator('#interior')).toHaveCount(0);
    expect(await dockedId(page), 'exit without using a counter clears the docked state').toBeNull();
  });

  test('a station still being built shows sealed sections and says so', async ({ page }) => {
    await start(page); await placePlayerStation(page, ['core', 'dock', 'habitat', 'market'], ['habitat']);
    await page.locator('#k-interior').click(); await page.locator('#i-pick-station').click(); await expect(page.locator('#interior')).toBeVisible();
    const lock = await page.evaluate(() => { const v = (window as any).__game.interior.view(), k = v.layout.locks[0]; v.avatar.x = (k.door.x + 0.5) * 2; v.avatar.z = (k.door.y + 0.5) * 2 + (k.door.y > v.layout.spine.y ? 0 : 0); return k; });
    expect(lock.kind).toBe('building');
    await frame(page); await frame(page); await expect(page.locator('#i-note')).toContainText(/under construction/i);
    await page.locator('#i-exit').click();
  });
});

test.describe('screenshots', () => {
  mkdirSync(OUT, { recursive: true });
  const shots: { name: string; room: RegExp; input: any }[] = [
    { name: 'player-1-module', room: /core/, input: { kind: 'player', id: 'p1', modules: [{ id: 'core', state: 'built' }], services: ['fuel'] } },
    { name: 'player-6-modules', room: /habring|market/, input: { kind: 'player', id: 'p6', modules: ['core', 'dock', 'habitat', 'storage', 'market', 'turret'].map(id => ({ id, state: id === 'turret' ? 'building' : 'built' })), services: ['fuel', 'repair', 'bar', 'market'] } },
    { name: 'npc-hub', room: /concourse/, input: { kind: 'npc', id: 'hub', type: 'tradehub', faction: 'concord', services: ['market', 'outfit', 'missions', 'repair', 'fuel', 'bar', 'carto'] } },
    { name: 'naval-base', room: /hangar/, input: { kind: 'npc', id: 'navy', type: 'military', faction: 'concord', services: ['outfit', 'shipyard', 'missions', 'repair', 'fuel', 'market'] } },
    { name: 'shipyard', room: /drydock|gallery/, input: { kind: 'npc', id: 'yard', type: 'shipyard', faction: 'combine', services: ['shipyard', 'outfit', 'repair', 'fuel', 'missions', 'market'] } },
  ];
  for (const [label, viewport] of [['phone', devices['Pixel 5'].viewport], ['desktop', { width: 1280, height: 720 }]] as const) {
    test(`${label}: station interior screenshots`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(viewport);
      if (label === 'desktop') await (await page.context().newCDPSession(page)).send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }); // not the phone's 2.75x pixel ratio
      await start(page);
      for (const s of shots) {
        const ok = await page.evaluate(({ input }) => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; return g.interior.enterSpec(input); }, s);
        expect(ok, s.name).toBe(true);
        await page.evaluate(({ room }) => {
          const v = (window as any).__game.interior.view(), l = v.layout, re = new RegExp(room), r = l.rooms.find((q: any) => re.test(q.type)) ?? l.rooms[0];
          // Stand just inside the room on the spine side, looking across it.
          const side = r.door.y === l.spine.y ? 0 : (r.door.y < r.y ? 1 : -1);
          v.avatar.x = (r.x + r.w / 2) * 2; v.avatar.z = side === 0 ? (r.y + r.h / 2) * 2 : (r.door.y + 0.5 + side * 1.2) * 2;
          v.avatar.yaw = side === 0 ? Math.PI * (r.x > l.spine.x1 ? 1 : 0) : side > 0 ? Math.PI / 2 : -Math.PI / 2; v.pitch = 0.95;
        }, { room: s.room.source });
        await frame(page); await frame(page); await frame(page);
        await page.screenshot({ path: `${OUT}/${s.name}-${label}.png` });
        await page.evaluate(() => (window as any).__game.interior.exit());
      }
    });
  }
});

test.describe('phone portrait budgets', () => {
  // Same approach as PR #44: the interior is gated against the exterior of the same page and throttle, because software GL makes absolute milliseconds meaningless.
  test('every station type and the biggest player station: no leak, within memory and draw budgets, frame time within the exterior baseline', async ({ page }, info) => {
    test.setTimeout(540_000);
    await start(page);
    const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
    await settle(page); const baseline = await counts(page);
    const results = await page.evaluate(async () => {
      const g = (window as any).__game; const { STATION_TYPES } = await import('/src/sim/game/galaxy.ts');
      const sample = async () => { for (let i = 0; i < 6; i++) await new Promise(r => requestAnimationFrame(() => r(null))); const dts: number[] = []; let last = performance.now(); for (let i = 0; i < 40; i++) { await new Promise(r => requestAnimationFrame(() => r(null))); const n = performance.now(); dts.push(n - last); last = n; } dts.sort((a, b) => a - b); const at = (q: number) => dts[Math.min(dts.length - 1, Math.floor(q * dts.length))]; return { median: at(0.5), p95: at(0.95) }; };
      const specs: [string, any][] = Object.entries(STATION_TYPES).map(([type, t]: [string, any]) => [type, { kind: 'npc', id: `perf-${type}`, type, faction: 'concord', services: t.services }]);
      specs.push(['player-12', { kind: 'player', id: 'perf', modules: ['core', 'reactor', 'dock', 'habitat', 'storage', 'factory', 'shipyard', 'turret', 'sensor', 'market', 'rig', 'refinery'].map(id => ({ id, state: 'built' })), services: ['fuel', 'repair', 'bar', 'market', 'shipyard'] }]);
      const out: any[] = [];
      for (const [name, input] of specs) {
        g.world.player.vx = g.world.player.vz = 0;
        const ext = await sample();
        if (!g.interior.enterSpec(input)) { out.push({ name, blocked: true }); continue; }
        const int = await sample(); const stats = g.interior.stats(); g.interior.exit();
        out.push({ name, median: int.median, p95: int.p95, extMedian: ext.median, extP95: ext.p95, ...stats });
      }
      return out;
    });
    console.log('station interior frame time', JSON.stringify(results)); await info.attach('frame-times', { body: JSON.stringify(results), contentType: 'application/json' });
    for (const r of results) {
      expect(r.blocked, `${r.name} could not enter`).toBeUndefined();
      expect(r.bytes).toBeLessThan(150 * 1024 * 1024); expect(r.calls, r.name).toBeLessThanOrEqual(12); expect(r.triangles, r.name).toBeLessThan(60_000);
      expect(Number.isFinite(r.median) && Number.isFinite(r.p95) && Number.isFinite(r.extMedian) && Number.isFinite(r.extP95), `${r.name} frame stats finite`).toBe(true);
      expect(r.median, `${r.name} median frame ms (hang guard)`).toBeLessThan(200);
      expect(r.median, `${r.name} interior median ${r.median} vs exterior ${r.extMedian}`).toBeLessThanOrEqual(1.25 * r.extMedian + 4);
      expect(r.p95, `${r.name} interior p95 ${r.p95} vs exterior ${r.extP95}`).toBeLessThanOrEqual(1.5 * r.extP95 + 8);
    }
    await page.evaluate(() => (window as any).__game.world.render(0.016)); expect(await counts(page)).toEqual(baseline); // ten interiors in, ten out: nothing left behind
  });
});
