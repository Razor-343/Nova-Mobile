// ISL-53 turntable gallery: a contact sheet of every base hull (by size class), every station type per faction, the faction design
// language on shared hulls, and the fitted-module variants. Images go to docs/screenshots/isl-53/ and are embedded in the PR.
// Also the busiest-scene budget check (draw calls and triangles). Runs on software GL (SwiftShader): the images and counts are real, frame times are not.
import { test, expect, Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'docs/screenshots/isl-53';
const SHEETS = ['hulls-1', 'hulls-2', 'hulls-3', 'hulls-4', 'hulls-5', 'hulls-6', 'stations', 'factions', 'fits'];

for (const sheet of SHEETS) {
  test(`gallery sheet ${sheet}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`http://localhost:5191/e2e/gallery/gallery.html?sheet=${sheet}`);
    await page.waitForFunction(() => (window as any).__gallery?.done, null, { timeout: 90_000 });
    const info = await page.evaluate(() => (window as any).__gallery);
    await page.setViewportSize({ width: info.width, height: info.height });
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: `${OUT}/${sheet}.png`, fullPage: true });
    console.log('GALLERY', JSON.stringify(info));
    expect(info.tiles).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}

// ISL-146: manufacturer gallery (30 makers x 4 classes over two sheets), the Mk and size variants, and one hull per real class.
// Every tile must stay within the size-class-6 triangle budget the unit tests enforce per hull (TRI_BUDGET in tests/render/shipGrammar.test.ts).
// Sheets go to test-results/ (CI uploads that directory as the `gallery-isl-146-shard-N` artifact); the reviewed copies are committed under
// docs/screenshots/isl-146/ by hand, so a CI run never dirties the tree.
const OUT_146 = 'test-results/gallery-isl-146';
const DEV = process.env.GALLERY_BASE ?? 'http://localhost:5191'; // override to render the sheets against another dev server
for (const sheet of ['makers-1', 'makers-2', 'variants', 'classes']) {
  test(`manufacturer gallery sheet ${sheet}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${DEV}/e2e/gallery/gallery.html?sheet=${sheet}`);
    await page.waitForFunction(() => (window as any).__gallery?.done, null, { timeout: 90_000 });
    const info = await page.evaluate(() => (window as any).__gallery);
    await page.setViewportSize({ width: info.width, height: info.height });
    mkdirSync(OUT_146, { recursive: true });
    await page.screenshot({ path: `${OUT_146}/${sheet}.png`, fullPage: true });
    console.log('GALLERY', JSON.stringify(info));
    expect(info.tiles).toBe(sheet.startsWith('makers') ? 60 : sheet === 'variants' ? 10 : 18);
    expect(info.maxTileTriangles).toBeLessThanOrEqual(11_000);
    expect(errors).toEqual([]);
  });
}

async function boot(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('http://localhost:5191/?debug');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('driftline.settings.quality', 'medium'); });
  await page.reload();
  await page.getByText('Skip tutorial').click();
  await page.waitForFunction(() => (window as any).__game, null, { timeout: 60_000 });
  await page.waitForTimeout(800);
  return errors;
}

test('busiest scene: capital fleets in view stay within the draw-call and triangle budgets', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await boot(page);
  await page.evaluate(async () => {
    const { SHIP } = await import('/src/content/tables.ts');
    const w = (window as any).__game.world, a = w.arena, pl = w.player;
    w.ships.filter((s: any) => !s.isPlayer).forEach((s: any) => { s.dead = true; });
    pl.x = 0; pl.z = w.det.extent * 1.1; pl.vx = pl.vz = 0; pl.rot = 0;
    // the biggest authored hulls, fully fitted, plus escorts and raiders: every size class and four factions on screen at once
    const ids = ['tyrant', 'paramount', 'tidemother', 'stormfront', 'bonebreaker', 'sovereign', 'tribune', 'lancer', 'bulwark', 'halberd', 'gnat', 'talon', 'cutthroat', 'mule', 'drover', 'colossus', 'ironwall', 'lawgiver', 'warden', 'praetor'];
    ids.forEach((id, i) => a.spawn('patrol', SHIP[id].faction ?? 'independent', pl.x + 160 + (i % 5) * 70, pl.z + (Math.floor(i / 5) - 2) * 90, SHIP[id]));
    for (let i = 0; i < 12; i++) a.spawn('pirate', 'redwake', pl.x + 120 + Math.cos(i) * (90 + i * 12), pl.z + Math.sin(i) * (90 + i * 12));
    for (let i = 0; i < 6; i++) a.spawn('trader', 'concord', pl.x - 150 + i * 40, pl.z - 130);
    w.input.fire = true; w.input.fire2 = true; w.cycleTarget(true);
  });
  const calls: number[] = [], tris: number[] = [];
  for (let i = 0; i < 16; i++) {
    await page.waitForTimeout(300);
    const s = await page.evaluate(() => { const w = (window as any).__game.world; return { c: w.stats.calls, t: w.stats.triangles, ships: w.ships.filter((s: any) => !s.dead).length }; });
    calls.push(s.c); tris.push(s.t);
  }
  const ships = await page.evaluate(() => (window as any).__game.world.ships.filter((s: any) => !s.dead).length);
  const report = { tier: 'medium', ships, maxCalls: Math.max(...calls), maxTriangles: Math.max(...tris) };
  console.log('BUSIEST SCENE', JSON.stringify(report));
  mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/metrics-busiest-scene.json`, JSON.stringify(report, null, 2));
  expect(report.ships).toBeGreaterThanOrEqual(20);
  expect(report.maxCalls).toBeLessThanOrEqual(150);
  expect(report.maxTriangles).toBeLessThanOrEqual(400_000);
  expect(errors).toEqual([]);
});
