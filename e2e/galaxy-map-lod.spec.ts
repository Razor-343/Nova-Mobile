// Zoom-aware galaxy map (ISL-83): screenshots at four zoom levels for the 180 and 10,000 galaxies, and at each level no two labels
// overlap, the player's label is on, and nothing throws. Screenshots land in test-results (CI uploads them as playwright-results).
import { test, expect } from '@playwright/test';

const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 6a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const LABEL: Record<number, string> = { 180: 'Cluster 180', 10000: 'Galaxy 10,000' };
/** Wheel notches out from the opening zoom (0.55, each notch x0.87): system band, cross-fade, region band, whole galaxy. 180 stops at 0.25. */
const LEVELS: Record<number, [string, number][]> = {
  180: [['1-system', 0], ['2-mid', 2], ['3-far', 4], ['4-min', 6]],
  10000: [['1-system', 0], ['2-crossfade', 9], ['3-region', 15], ['4-galaxy', 40]],
};

for (const size of [180, 10000]) {
  test(`galaxy map at four zoom levels: ${size} systems`, async ({ browser }, info) => {
    test.setTimeout(240_000);
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA });
    const page = await ctx.newPage(); const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto('http://localhost:5191/');
    await page.getByRole('button', { name: LABEL[size] }).click();
    await page.getByText('Skip tutorial').click();
    await page.waitForFunction(() => (window as any).__game?.world, undefined, { timeout: 60_000 });
    // a route several sectors away, so the route target and its line have to show at every zoom
    await page.evaluate(() => { const g = (window as any).__game, P = g.P(), n = g.galaxy().length; P.routeTo = n > 180 ? (P.sys + 1250) % n : (P.sys + 90) % n; });
    await page.locator('#menu-btn').click(); await page.waitForTimeout(350);
    await page.evaluate(() => (document.querySelector('[data-h="galaxy"]') as HTMLElement).click());
    await expect(page.locator('#gmap')).toBeVisible();
    let at = 0;
    for (const [name, notches] of LEVELS[size]) {
      const ms = await page.evaluate(n => {
        const c = document.getElementById('gmap')!; const t: number[] = [];
        for (let i = 0; i < n; i++) { const t0 = performance.now(); c.dispatchEvent(new WheelEvent('wheel', { deltaY: 1, cancelable: true })); t.push(performance.now() - t0); }
        return t.length ? Math.max(...t) : 0;
      }, notches - at);
      at = notches;
      await page.waitForTimeout(1500);                           // sectors and territory fill in over a few frames
      await page.locator('.panel').screenshot({ path: info.outputPath(`map-${size}-${name}.png`) });
      const lab = await page.evaluate(() => { const l = (window as any).__mapLabels; return { boxes: [...l.boxes] as number[], forced: l.forced as number }; });
      expect(lab.forced, `${name}: the player's and the route target's labels are on`).toBeGreaterThanOrEqual(1);
      const b = lab.boxes, n = b.length / 4;
      for (let i = 0; i < n; i++) for (let j = Math.max(i + 1, lab.forced); j < n; j++) {
        const hit = b[i * 4] < b[j * 4 + 2] && b[j * 4] < b[i * 4 + 2] && b[i * 4 + 1] < b[j * 4 + 3] && b[j * 4 + 1] < b[i * 4 + 3];
        expect(hit, `${name}: label ${j} overlaps label ${i}`).toBe(false);
      }
      console.log(`MAPLOD ${size} ${name} labels=${n} forced=${lab.forced} slowestWheelMs=${ms.toFixed(1)}`);
    }
    expect(errors).toEqual([]);
    await ctx.close();
  });
}
