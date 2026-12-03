// ISL-194: interior generation v2 (layout grammar, detail pass) on a real (software) WebGL context. The first-person walkthrough lives in e2e/interior-walkthrough.spec.ts (ISL-198).
//  - enter and leave ship and station interiors with GPU resource counts back at the baseline;
//  - the interior overlay (Leave, room label) never overlaps itself or leaves the screen, portrait and landscape;
//  - frame time of the biggest interiors, gated against the exterior of the same session (as PR #44: software GL makes absolute ms meaningless);
//  - screenshots (docs/screenshots/isl-194): smallest ship, a medium ship, a capital ship, an NPC station, a player station with 6 modules, phone portrait and desktop.
import { test, expect, devices, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

test.use({ ...devices['Pixel 5'] }); // phone portrait (393x851, touch)
const PORT = process.env.E2E_DEV_PORT ?? 5191;
const OUT = 'docs/screenshots/isl-194';
const frame = (page: Page) => page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const counts = (page: Page) => page.evaluate(() => { const c = (window as any).__game.world.gpuCounts(); return { geometries: c.geometries, textures: c.textures, programs: c.programs }; });
async function start(page: Page) {
  await page.goto(`http://localhost:${PORT}/?debug`); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game, null, { timeout: 120_000 });
  await page.evaluate(() => { const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0; g.world.render(0.016); });
}
/** Render until the lazily created exterior resources stop growing, so the leak baseline is stable. */
const settle = (page: Page) => page.evaluate(() => { const w = (window as any).__game.world; const key = () => { const c = w.gpuCounts(); return `${c.geometries}/${c.textures}/${c.programs}`; }; let last = '', still = 0; for (let i = 0; i < 600 && still < 8; i++) { w.render(0.016); const k = key(); still = k === last ? still + 1 : 0; last = k; } });

test('ships and stations: enter and leave with no WebGL resource leak, within the interior budgets', async ({ page }) => {
  await start(page); await settle(page);
  const baseline = await counts(page);
  for (let i = 0; i < 4; i++) {
    expect(await page.evaluate(() => (window as any).__game.interior.enter())).toBe(true); await frame(page);
    const stats = await page.evaluate(() => (window as any).__game.interior.stats());
    expect(stats!.calls).toBeLessThanOrEqual(12); expect(stats!.triangles).toBeLessThan(60_000); expect(stats!.bytes).toBeLessThan(150 * 1024 * 1024);
    await page.evaluate(() => (window as any).__game.interior.exit()); await frame(page);
  }
  await page.evaluate(() => (window as any).__game.interior.enterSpec({ kind: 'npc', id: 'hub', type: 'tradehub', faction: 'concord', services: ['market', 'missions', 'bar', 'outfit', 'repair', 'fuel'] }));
  await frame(page); await frame(page); await page.evaluate(() => (window as any).__game.interior.exit()); await frame(page);
  await page.evaluate(() => (window as any).__game.world.render(0.016));
  expect(await counts(page)).toEqual(baseline);
  expect(await page.evaluate(() => document.getElementById('interior'))).toBeNull();
});

test.describe('interior overlay layout', () => {
  for (const [name, size] of [['phone portrait', { width: 393, height: 851 }], ['phone landscape', { width: 851, height: 393 }], ['small phone', { width: 320, height: 568 }]] as const) {
    test(`${name}: Leave and the room label stay on screen and do not overlap`, async ({ page }) => {
      await page.setViewportSize(size); await start(page);
      {
        await page.evaluate(() => (window as any).__game.interior.enterSpec({ kind: 'npc', id: 'hub', type: 'tradehub', faction: 'concord', services: ['market', 'missions', 'bar', 'outfit', 'repair', 'fuel'] }));
        await frame(page); await frame(page);
        const boxes = await page.evaluate(() => ['#i-exit', '#i-where'].map(s => { const r = document.querySelector(s)!.getBoundingClientRect(); return { s, x: r.x, y: r.y, w: r.width, h: r.height }; }));
        for (const b of boxes) { expect(b.x, b.s).toBeGreaterThanOrEqual(0); expect(b.x + b.w, b.s).toBeLessThanOrEqual(size.width + 0.5); expect(b.y + b.h, b.s).toBeLessThanOrEqual(size.height); }
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], b = boxes[j];
          expect(a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5, `${a.s} and ${b.s} overlap`).toBe(true);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal scroll').toBe(true);
        await page.evaluate(() => (window as any).__game.interior.exit()); await frame(page);
      }
    });
  }
});

test('frame time and memory of every size class stay within the exterior baseline', async ({ page }, info) => {
  test.setTimeout(540_000);
  await start(page);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const results = await page.evaluate(async () => {
    const g = (window as any).__game; const { SHIPS, MODULES } = await import('/src/data.ts'); const P = g.P();
    const own = { ship: P.ship, mods: [...P.mods] };
    const fam = new Map<string, string>(); for (const m of MODULES) if (!fam.has(m.fam)) fam.set(m.fam, m.id);
    const sample = async () => {
      for (let i = 0; i < 6; i++) await new Promise(r => requestAnimationFrame(() => r(null)));
      const dts: number[] = []; let last = performance.now();
      for (let i = 0; i < 40; i++) { await new Promise(r => requestAnimationFrame(() => r(null))); const n = performance.now(); dts.push(n - last); last = n; }
      dts.sort((a, b) => a - b); return { median: dts[20], p95: dts[38] };
    };
    const out: any[] = [];
    for (const c of [...new Set<number>(SHIPS.map((s: any) => s.sizeClass))].sort()) {
      const hull = SHIPS.filter((s: any) => s.sizeClass === c).pop(); P.ship = hull.id; P.mods = [...fam.values()];
      g.world.player.vx = g.world.player.vz = 0;
      const ext = await sample();
      if (!g.interior.enter()) { out.push({ c, hull: hull.id, blocked: g.interior.block() }); continue; }
      const int = await sample(); const stats = g.interior.stats(); g.interior.exit();
      out.push({ c, hull: hull.id, median: int.median, p95: int.p95, extMedian: ext.median, extP95: ext.p95, ...stats });
    }
    P.ship = own.ship; P.mods = own.mods; return out;
  });
  console.log('interior frame time per size class', JSON.stringify(results));
  await info.attach('frame-times', { body: JSON.stringify(results), contentType: 'application/json' });
  for (const r of results) {
    expect(r.blocked, `${r.hull} could not enter`).toBeUndefined();
    expect(r.bytes).toBeLessThan(150 * 1024 * 1024); expect(r.calls, r.hull).toBeLessThanOrEqual(12); expect(r.triangles, r.hull).toBeLessThan(60_000);
    expect(r.median, `${r.hull} interior median ${r.median} vs exterior ${r.extMedian}`).toBeLessThanOrEqual(1.25 * r.extMedian + 4);
    expect(r.p95, `${r.hull} interior p95 ${r.p95} vs exterior ${r.extP95}`).toBeLessThanOrEqual(1.5 * r.extP95 + 8);
  }
});

// ---- PR screenshots
type Scene = { name: string; ship?: { id: string; fit: 'std' | 'full' }; station?: any; room: string };
const SCENES: Scene[] = [
  { name: '1-smallest-ship', ship: { id: 'skiff', fit: 'std' }, room: 'cockpit' },
  { name: '2-medium-ship', ship: { id: 'harrow', fit: 'full' }, room: 'cargo' },
  { name: '3-capital-ship', ship: { id: 'reaverstorm', fit: 'full' }, room: 'hangar' },
  { name: '4-npc-station', station: { kind: 'npc', id: 'hub', type: 'tradehub', faction: 'concord', services: ['market', 'outfit', 'missions', 'repair', 'fuel', 'bar', 'carto'] }, room: 'concourse' },
  { name: '5-player-station-6-modules', station: { kind: 'player', id: 'p6', modules: ['core', 'dock', 'habitat', 'storage', 'market', 'factory'].map(id => ({ id, state: 'built' })), services: ['fuel', 'repair', 'bar', 'market', 'shipyard'] }, room: 'habring' },
];
for (const [label, viewport] of [['phone', devices['Pixel 5'].viewport], ['desktop', { width: 1280, height: 720 }]] as const) {
  test(`${label}: interior screenshots`, async ({ page }) => {
    await page.setViewportSize(viewport);
    if (label === 'desktop') await (await page.context().newCDPSession(page)).send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await start(page);
    for (const s of SCENES) {
      const ok = await page.evaluate(async ({ s }) => {
        const g = (window as any).__game; g.world.player.vx = g.world.player.vz = 0;
        if (s.station) return g.interior.enterSpec(s.station);
        const { SHIPS, MODULES } = await import('/src/data.ts'); const P = g.P(), hull = SHIPS.find((x: any) => x.id === s.ship.id);
        const fam = new Map<string, string>(); for (const mm of MODULES) if (!fam.has(mm.fam)) fam.set(mm.fam, mm.id);
        P.ship = hull.id; P.mods = s.ship.fit === 'full' ? [...fam.values()] : [...(hull.stdModules ?? [])]; return g.interior.enter();
      }, { s });
      expect(ok, s.name).toBe(true);
      await page.evaluate(({ room }) => {
        const v = (window as any).__game.interior.view(), l = v.layout, r = l.rooms.find((q: any) => q.type === room) ?? l.rooms[0], C = 2;
        // Stand a few metres inside the room, looking across it toward the far wall.
        const inward = r.side === 'n' ? [0, -1] : r.side === 's' ? [0, 1] : r.side === 'bow' ? [-1, 0] : [1, 0];
        const back = 3.2;
        v.avatar.x = (r.door.x + 0.5) * C + inward[0] * back; v.avatar.z = (r.door.y + 0.5) * C + inward[1] * back;
        if (r.side === 'bow' || r.side === 'stern') { v.avatar.z = (r.y + r.h / 2) * C; }
        v.avatar.yaw = Math.atan2(inward[1], inward[0]); v.pitch = 0.62; v.avatar.vx = v.avatar.vz = 0;
      }, { room: s.room });
      await frame(page); await frame(page); await frame(page);
      await page.screenshot({ path: `${OUT}/${s.name}-${label}.png` });
      await page.evaluate(() => (window as any).__game.interior.exit()); await frame(page);
    }
  });
}
