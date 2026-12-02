// ISL-140: outside combat framing the player's ship projects to the exact viewport centre at every zoom, moving or not. Runs on the dev server (window.__game).
import { test, expect } from '@playwright/test';

const SIZES = [[390, 844], [844, 390], [1280, 800], [2552, 1351]] as const;
for (const [width, height] of SIZES) {
  test(`ship stays centred at min/mid/max zoom (${width}x${height})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto((process.env.DEV_URL ?? 'http://localhost:5191') + '/?debug');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByText('Skip tutorial').click();
    await page.waitForFunction(() => (window as any).__game);
    for (const speed of [0, 400]) for (const camH of [70, 900, 9000]) {
      const s = await page.evaluate(({ camH, speed }) => {
        const w = (window as any).__game.world, a = w.arena, p = a.player;
        for (const o of a.ships) if (o !== p) o.dead = true;
        a.target = null; w.camH = camH; p.vx = speed; p.vz = 0;
        for (let i = 0; i < 90; i++) w.render(0.05);
        return w.project(p.x, 0, p.z);
      }, { camH, speed });
      expect(Math.abs(s.x - width / 2), `x at camH ${camH}, speed ${speed}`).toBeLessThanOrEqual(2);
      expect(Math.abs(s.y - height / 2), `y at camH ${camH}, speed ${speed}`).toBeLessThanOrEqual(2);
    }
  });
}
