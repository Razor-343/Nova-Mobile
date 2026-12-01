// Mobile combat view (ISL-71): framing camera, fixed-size reticle and bracket, zoom stays in combat. Runs on the dev server (window.__game).
import { test, expect, Page } from '@playwright/test';

const VIEWS = [{ name: 'portrait', width: 390, height: 844 }, { name: 'landscape', width: 844, height: 390 }];

/** Put a hostile ship `sep` units from the player and select it; the combat state is then live. */
async function fight(page: Page, sep: number) {
  await page.evaluate(async (sep) => {
    const { SHIP } = await import(/* @vite-ignore */ '/src/content/tables.ts');
    const w = (window as any).__game.world, a = w.arena, p = a.player;
    for (const s of a.ships) if (s !== p) s.dead = true;
    a.step(1 / 60);
    const e = a.makeShip(SHIP['skiff'], [], 'redwake', 'Raider', null);
    e.x = p.x + sep * 0.6; e.z = p.z - sep * 0.8; e.vx = e.vz = 0; e.angry = true;
    a.shipKnown = () => true; // the sensor model is not under test here
    a.target = e; p.rot = -Math.PI / 2;
    w.camH = 150;
  }, sep);
}
const settle = async (page: Page) => { await page.evaluate(() => { const w = (window as any).__game.world; for (let i = 0; i < 60; i++) w.render(0.05); }); await page.waitForTimeout(250); };

async function start(page: Page, vp: { width: number; height: number }) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.goto((process.env.DEV_URL ?? 'http://localhost:5191') + '/?debug');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByText('Skip tutorial').click();
  await page.waitForFunction(() => (window as any).__game);
}
const proj = (page: Page, which: 'player' | 'target') => page.evaluate((which) => {
  const w = (window as any).__game.world, o = which === 'player' ? w.arena.player : w.arena.target; return w.project(o.x, 0, o.z);
}, which);
const box = (page: Page, sel: string) => page.locator(sel).evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });

for (const vp of VIEWS) {
  test(`combat view: framing, reticle, bracket and zoom (${vp.name})`, async ({ page }, info) => {
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await start(page, vp);
    const inView = (s: { x: number; y: number } | null) => !!s && s.x > 0 && s.x < vp.width && s.y > 0 && s.y < vp.height;
    const sizes: Record<string, { ring: number; bracket: number }> = {};
    for (const [label, sep] of [['near', 250], ['far', 1400]] as const) {
      await fight(page, sep); await settle(page);
      await page.screenshot({ path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/fight-${vp.name}-${label}.png` : info.outputPath(`fight-${vp.name}-${label}.png`) });
      expect(inView(await proj(page, 'player')), `player in view (${label})`).toBe(true);
      expect(inView(await proj(page, 'target')), `target in view (${label})`).toBe(true);
      await expect(page.locator('#reticle')).toBeVisible(); await expect(page.locator('#bracket')).toBeVisible();
      const ring = await box(page, '#rt-ring'), br = await box(page, '#bracket');
      sizes[label] = { ring: ring.w, bracket: br.w };
      expect(br.w).toBeGreaterThanOrEqual(34);
      // Zoom is still there in combat, and does not overlap another HUD block.
      const zi = await box(page, '[data-h="zoomin"]'), zo = await box(page, '[data-h="zoomout"]'); expect(zi.w).toBeGreaterThan(0); expect(zo.w).toBeGreaterThan(0);
      const hit = (a: typeof zi, b: typeof zi) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      for (const z of [zi, zo]) for (const sel of ['#lcol', '#radar', '#tgt', '#navbox', '#k-fire', '#k-msl', '[data-h="target"]', '[data-h="assist"]', '#k-face']) {
        const o = await page.locator(sel).evaluate(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return cs.display === 'none' || !r.width ? null : { x: r.x, y: r.y, w: r.width, h: r.height }; });
        if (o) expect(hit(z, o), `${sel} overlaps a zoom button`).toBe(false);
      }
    }
    // The reticle ring is the same pixel size at both zoom levels; the camera did change height between them.
    expect(sizes.near.ring).toBeCloseTo(sizes.far.ring, 1);
    expect(sizes.near.bracket).toBeGreaterThanOrEqual(34); expect(sizes.far.bracket).toBeGreaterThanOrEqual(34);
    // The combat HUD does not cover itself: every button that is shown stays clear of the others.
    const btns = await page.locator('#btns button').evaluateAll(els => els.filter(e => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width).map(e => { const r = e.getBoundingClientRect(); return { n: e.id || (e as HTMLElement).dataset.h || '', x: r.x, y: r.y, w: r.width, h: r.height }; }));
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) { const a = btns[i], b = btns[j]; expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${a.n} overlaps ${b.n}`).toBe(false); }
    expect(errors).toEqual([]);
  });
}

test('combat view: framing can be turned off, zoom biases the frame, face assist toggles', async ({ page }) => {
  await start(page, VIEWS[0]);
  // The camera's own height with no fight: 150, pulled back near a world (the real layout starts beside one).
  await page.evaluate(() => { (window as any).__game.world.camH = 150; }); await settle(page);
  const own = await page.evaluate(() => (window as any).__game.world.camHNow);
  await fight(page, 250); await settle(page);
  const h0 = await page.evaluate(() => (window as any).__game.world.camHNow);
  expect(await page.evaluate(() => (window as any).__game.world.framing)).toBe(true);
  await page.locator('[data-h="zoomin"]').click(); await settle(page);
  expect(await page.evaluate(() => (window as any).__game.world.camHNow)).toBeLessThan(h0 * 0.95); // the bias moves the frame; it does not replace it
  // Settings toggle (radial menu) switches framing off; the camera returns to its own height.
  await page.locator('#menu-btn').click(); await page.locator('#k-frame').click(); await settle(page);
  expect(await page.evaluate(() => (window as any).__game.world.feel.combatFraming)).toBe(false);
  expect(await page.evaluate(() => (window as any).__game.world.framing)).toBe(false);
  expect(Math.abs(await page.evaluate(() => (window as any).__game.world.camHNow) - own)).toBeLessThan(60);
  // Face assist
  await page.locator('#menu-btn').click(); await page.locator('#k-face').click();
  expect(await page.evaluate(() => (window as any).__game.world.face)).toBe(true);
});
