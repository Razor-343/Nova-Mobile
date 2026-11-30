import { test, expect, Page } from '@playwright/test';

// ISL-59 (M6, design 8.2): boarding a live, crippled ship through the real HUD and card. Runs against the dev server (window.__game).
const URL = 'http://localhost:5191/?debug';
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) {
  await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
}

test('boarding a crippled ship: BOARD only once disabled, clamp, choices, prize joins the fleet', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  // A quiet patch of space with one pirate drifting alongside, its AI off so it stays put.
  const id = await page.evaluate(() => {
    const w = (window as any).__game.world, a = w.arena;
    a.ambient = false; for (const s of a.ships) if (!s.isPlayer) s.dead = true;
    (window as any).__game.P().rep.redwake = 30; // not hostile while we look: nothing shoots before the clamp
    const p = a.player; p.x = 40000; p.z = 40000; p.vx = p.vz = 0; w.autopilot = false; w.cruise = false; w.nav = null;
    const s = a.spawn('pirate', 'redwake', p.x + p.radius + 70, p.z); s.ai = null; s.vx = s.vz = 0; s.name = 'Red Gull';
    return s.id;
  });
  // Able to fly: no BOARD prompt.
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as any).__game.world.context.kind)).not.toBe('board');
  await expect(page.locator('#k-ctx-l')).not.toHaveText('BOARD');

  // Knock out its drive and hardpoints (hit-location damage): now it is crippled and boardable.
  await page.evaluate((sid) => {
    const a = (window as any).__game.world.arena, s = a.ships.find((x: any) => x.id === sid);
    for (const c of s.combat.hull.components) if (c.zone === 'drive' || c.zone === 'hardpoint') c.hp = 0;
  }, id);
  await page.waitForFunction(() => (window as any).__game.world.context.kind === 'board');
  await expect(page.locator('#k-ctx-l')).toHaveText('BOARD');
  await expect(page.locator('#k-ctx-s')).toHaveText('Red Gull');
  await page.screenshot({ path: info.outputPath('board-prompt.png') });

  // An overwhelming boarding party (the ISL-27 crew hook) so the storm cannot fail and the run is repeatable.
  await page.evaluate(async () => { const { setBoardingStrengthSource } = await import('/src/sim/game/boarding.ts'); setBoardingStrengthSource(() => 1000); });
  await page.locator('#k-ctx').click();
  const card = page.locator('#overlay .panel.board');
  await expect(card).toBeVisible({ timeout: 15_000 }); // after the clamp locks (2 s of sim time)
  await expect(card).toHaveAttribute('data-step', 'approach');
  await expect(card.locator('.story')).not.toBeEmpty();
  expect(await page.evaluate(() => (window as any).__game.world.paused)).toBe(true);
  await page.screenshot({ path: info.outputPath('board-approach.png') });

  await card.locator('button[data-a="boardpick"][data-v="storm"]').click();
  await expect(card).toHaveAttribute('data-step', 'crew');
  await card.locator('button[data-a="boardpick"][data-v="release"]').click();
  await expect(card).toHaveAttribute('data-step', 'ship');
  await card.locator('button[data-a="boardpick"][data-v="capture"]').click();
  await expect(card).toHaveAttribute('data-step', 'done');
  await expect(card.locator('.board-sum')).toContainText('in your fleet');
  await page.screenshot({ path: info.outputPath('board-result.png') });

  await card.locator('button[data-a="boardend"]').click();
  await expect(page.locator('#overlay')).not.toHaveClass(/open/);
  await page.waitForFunction((sid) => {
    const g = (window as any).__game, a = g.world.arena;
    return g.P().fleet.length === 1 && !a.ships.some((s: any) => s.id === sid) && a.ships.some((s: any) => s.wing);
  }, id);
  expect(errors).toEqual([]);
});
