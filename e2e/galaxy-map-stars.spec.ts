// Galaxy map from real stars to the galactic view (ISL-141, Addendum E1.3). A zoom sweep of six levels at 10,000, 100,000 and
// 1,000,000 systems: at each, a screenshot, no two labels overlapping, the stars drawn (lit pixels) and never saturated (almost no
// pixel near white, so dense regions stay readable). Then a dark (gate-less) star within interstellar range is tapped on the map,
// shows as an unlit star and opens in the interstellar planner as the selected destination.
// Screenshots land in test-results (CI uploads them as playwright-results); with SHOTS=1 they are also copied to docs/screenshots/isl-141.
import { test, expect, type Page } from '@playwright/test';
import { copyFileSync, mkdirSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 6a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const LABEL: Record<number, string> = { 180: 'Cluster 180', 10000: 'Galaxy 10,000', 100000: 'Expanse 100,000', 1000000: 'Milky Way 1,000,000' };
const DOCS = 'docs/screenshots/isl-141';
/** The six levels: name, zoom (0 = the zoom-out limit) and whether the view centres on the galactic centre instead of home. */
const LEVELS: [string, number, boolean][] = [
  ['1-stars', 0.55, false], ['2-stars-lanes', 0.2, false], ['3-points-into-field', 0.08, false],
  ['4-field', 0.03, false], ['5-field-into-image', -1, true], ['6-galaxy', 0, true],
];
/** Zoom of level 5 (-1): halfway (geometric) between the field and the zoom-out limit, so it is a level of its own at every size. */
const FIELD_K = 0.03;

async function newGame(page: Page, size: number) {
  await page.goto(process.env.E2E_BASE ?? 'http://localhost:5191/');
  await page.getByRole('button', { name: LABEL[size] }).click();
  await page.getByText('Skip tutorial').click();
  await page.waitForFunction(() => (window as any).__game?.world, undefined, { timeout: 90_000 });
}
async function openMap(page: Page) {
  await page.locator('#menu-btn').click(); await page.waitForTimeout(350);
  await page.evaluate(() => (document.querySelector('[data-h="galaxy"]') as HTMLElement).click());
  await expect(page.locator('#gmap')).toBeVisible();
}
/** Sets the view, then redraws with one wheel notch (x0.87) landing exactly on zoom `k`. */
async function setView(page: Page, k: number, centre: boolean) {
  return page.evaluate(([k, centre]) => {
    const v = (window as any).__mapView, c = document.getElementById('gmap')!;
    if (centre) { v.x = 0; v.y = 0; }
    v.k = k / 0.87; const t = performance.now(); c.dispatchEvent(new WheelEvent('wheel', { deltaY: 1, cancelable: true })); return { ms: performance.now() - t, k: v.k };
  }, [k, centre] as [number, boolean]);
}
/** Share of the map's pixels that are lit (above the background) and that are near white. */
async function lightOf(page: Page) {
  return page.evaluate(() => {
    const c = document.getElementById('gmap') as HTMLCanvasElement, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let lit = 0, white = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { const m = Math.max(d[i], d[i + 1], d[i + 2]); if (m > 40) lit++; if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) white++; }
    return { lit: lit / n, white: white / n };
  });
}

for (const size of [10000, 100000, 1000000]) {
  test(`galaxy map stars at six zoom levels: ${size.toLocaleString('en-US')} systems`, async ({ browser }, info) => {
    test.setTimeout(300_000);
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA });
    const page = await ctx.newPage(); const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await newGame(page, size); await openMap(page);
    if (process.env.SHOTS) mkdirSync(DOCS, { recursive: true });
    for (const [name, k0, centre] of LEVELS) {
      let k = k0 || await page.evaluate(() => (window as any).__mapView.k * 0.001);   // below the limit: the map clamps to its zoom-out limit
      if (k0 < 0) k = Math.sqrt(FIELD_K * (await setView(page, 1e-6, centre)).k);
      const r = await setView(page, k, centre);
      await page.waitForTimeout(2500);                            // layouts, the field and the galaxy image fill in over frames
      const path = info.outputPath(`stars-${size}-${name}.png`);
      await page.locator('.panel').screenshot({ path });
      if (process.env.SHOTS) copyFileSync(path, `${DOCS}/stars-${size}-${name}.png`);
      const lab = await page.evaluate(() => { const l = (window as any).__mapLabels; return { boxes: [...l.boxes] as number[], forced: l.forced as number }; });
      const b = lab.boxes, n = b.length / 4;
      for (let i = 0; i < n; i++) for (let j = Math.max(i + 1, lab.forced); j < n; j++) {
        const hit = b[i * 4] < b[j * 4 + 2] && b[j * 4] < b[i * 4 + 2] && b[i * 4 + 1] < b[j * 4 + 3] && b[j * 4 + 1] < b[i * 4 + 3];
        expect(hit, `${name}: label ${j} overlaps label ${i}`).toBe(false);
      }
      const light = await lightOf(page);
      expect(light.lit, `${name}: stars are drawn`).toBeGreaterThan(0.002);
      expect(light.white, `${name}: the view does not saturate`).toBeLessThan(0.01);
      console.log(`MAPSTARS ${size} ${name} k=${r.k.toFixed(4)} redrawMs=${r.ms.toFixed(1)} lit=${(light.lit * 100).toFixed(1)}% white=${(light.white * 100).toFixed(2)}% labels=${n}`);
    }
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

for (const size of [180, 1000000]) {
  test(`a dark star within interstellar range is a target on the map: ${size.toLocaleString('en-US')} systems`, async ({ browser }) => {
    test.setTimeout(240_000);
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA });
    const page = await ctx.newPage(); const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await newGame(page, size); await openMap(page);
    await setView(page, 0.25, false); await page.waitForTimeout(1500);
    // every dark star within range is on the map, and the planner lists the same ones
    const marks = await page.evaluate(async () => {
      const I = await import('/src/sim/game/interstellar.ts');
      const near = I.destinations().filter(d => d.tag === 'unlit' || d.tag === 'dark').map(d => d.ref.id as number);
      const drawn = ((window as any).__mapDark as { id: number; x: number; y: number; inRange: boolean }[]).filter(d => d.inRange);
      return { near, drawn: drawn.map(d => d.id), first: drawn.find(d => d.x > 30 && d.y > 30 && d.x < 380 && d.y < 500) ?? null };
    });
    console.log(`MAPDARK ${size} inRange=${marks.near.length} drawn=${marks.drawn.length}`);
    expect(marks.near.length, 'dark stars within interstellar range').toBeGreaterThanOrEqual(4);
    expect([...marks.drawn].sort()).toEqual([...marks.near].sort());
    // centre the view on one, tap it, and plan the trip
    let target = marks.first;
    if (!target) {
      const id = marks.near[0];
      target = await page.evaluate(async id => {
        const G = await import('/src/sim/game/galaxy.ts'); const s = G.galaxy()[id], v = (window as any).__mapView; v.x = s.x; v.y = s.y;
        document.getElementById('gmap')!.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, cancelable: true }));
        return ((window as any).__mapDark as { id: number; x: number; y: number }[]).find(d => d.id === id)!;
      }, id);
    }
    const box = (await page.locator('#gmap').boundingBox())!;
    await page.mouse.click(box.x + target!.x, box.y + target!.y);
    await expect(page.locator('.ginfo')).toContainText('Unlit star');
    await expect(page.locator('.ginfo .tag', { hasText: 'Dark' })).toBeVisible();
    await page.locator('.ginfo button', { hasText: 'Interstellar' }).click();
    const sel = page.locator('button.pri', { hasText: 'uncharted' });
    await expect(sel).toHaveCount(1);
    expect(await sel.getAttribute('data-v')).toBe(`s:${target!.id}`);
    expect(errors).toEqual([]);
    await ctx.close();
  });
}
