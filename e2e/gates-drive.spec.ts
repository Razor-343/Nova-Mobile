import { test, expect, Page } from '@playwright/test';
import { copyFileSync, mkdirSync } from 'node:fs';

// ISL-145 (Addendum E2) AC7: the home system's Antecedent gates on the system map, each on the bearing of the system it leads to, against
// the same systems on the galaxy map; then the flown interstellar drive: refused inside the habitable zone, spooled past it with the nose
// on the target, and the transit in the drive bubble (parallax starfield, target ahead). Runs against the dev server (window.__game).
const URL = `http://localhost:${process.env.E2E_DEV_PORT ?? 5191}/?debug`;
const SHOTS = 'docs/screenshots/isl-145';
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });
async function start(page: Page) { await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }
/** Saves a screenshot under docs/ and copies it into the test's output folder, which CI uploads (test-results). */
async function shot(page: Page, name: string) { const p = `${SHOTS}/${name}.png`; await page.screenshot({ path: p }); mkdirSync(test.info().outputDir, { recursive: true }); copyFileSync(p, test.info().outputPath(`${name}.png`)); }
const close = (page: Page) => page.evaluate(() => document.querySelector<HTMLElement>('#overlay [data-a="close"]')?.click());

test('gates on the system map match the galaxy map bearings; the drive is refused in the habitable zone, spools outside and flies the transit', async ({ browser }) => {
  test.setTimeout(420_000);
  mkdirSync(SHOTS, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(); const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);

  // Gates: one per gate link, its in-system bearing equal to the galactic bearing of the system it leads to.
  const gates = await page.evaluate(() => {
    const g = (window as any).__game, w = g.world, P = g.P(), gal = g.galaxy(), at = gal[P.sys];
    return w.gates.map((q: any) => { const t = gal[q.to]; return { name: q.name, inSys: q.bearing, galactic: Math.atan2(t.y - at.y, t.x - at.x) }; });
  });
  expect(gates.length).toBeGreaterThan(0);
  for (const q of gates) expect(Math.abs(Math.atan2(Math.sin(q.inSys - q.galactic), Math.cos(q.inSys - q.galactic))) * 180 / Math.PI).toBeLessThan(1);

  await page.evaluate(async () => { (await import('/src/ui/panels.ts')).systemScreen(); });
  await expect(page.locator('#overlay')).toContainText('Gates');
  await expect(page.locator('#overlay')).toContainText(gates[0].name);
  await shot(page, 'system-map-gates');
  await close(page);
  await page.evaluate(async () => { (await import('/src/ui/panels.ts')).galaxyScreen(); });
  await page.waitForTimeout(500);
  await shot(page, 'galaxy-map-bearings');
  await close(page);

  // The drive: target the first gate-less neighbour direction's star (any linked system will do), refused deep in the habitable zone.
  const target = await page.evaluate(() => {
    const g = (window as any).__game, w = g.world, a = w.arena, P = g.P();
    P.credits = 500_000; for (const m of ['rmtank3', 'rmtank3']) if (!P.mods.includes(m)) P.mods.push(m); w.refit?.();
    const to = g.galaxy()[P.sys].links[0]; w.drive.setTarget({ k: 'sys', id: to });
    const st = a.det.bodies[0]; a.player.x = st.x + 10; a.player.z = st.z + 10; a.player.vx = a.player.vz = 0;
    return { to, refused: a.engageDrive() as string };
  });
  expect(target.refused).toMatch(/habitable zone/i);
  await page.evaluate(async () => { const S = await import('/src/sim/game/state.ts'); const P = (window as any).__game.P(); P.fuel = S.stats().fuelMax; });

  // Past the gates, clear of every mass lock, nose on the target: DRIVE spools; hold the nose until it departs.
  const out = await page.evaluate(async () => {
    const J = await import('/src/sim/game/jumpGates.ts'); const g = (window as any).__game, a = g.world.arena, det = a.det, st = det.bodies[0];
    const br = a.drive.bearing(), R = J.gateRadius(det) * 1.3; const p = a.player;
    for (let k = 0; k < 24; k++) {
      const off = 0.35 + k * 0.26; p.x = st.x + Math.cos(br + off) * R; p.z = st.z + Math.sin(br + off) * R;
      if (J.driveBlock(det, det.bodies, p.x, p.z, st) === '') break;
    }
    p.rot = br; p.vx = p.vz = 0; a.autopilot = false;
    return { msg: a.engageDrive() as string, br };
  });
  expect(out.msg).toMatch(/Spooling/);
  const hold = setInterval(() => { page.evaluate((br) => { const a = (window as any).__game?.world.arena; if (a && !a.inTransit()) { a.player.rot = br; a.player.vx = a.player.vz = 0; } }, out.br).catch(() => {}); }, 100);
  try {
    // the spool runs on sim time, which a loaded software-GL runner slows several-fold: allow for it
    await page.waitForFunction(() => (window as any).__game.world.arena.drive.charge > 0.4, null, { timeout: 150_000 });
    await page.evaluate(async () => { (await import('/src/ui/panels.ts')).systemScreen(); });
    await shot(page, 'drive-spool');
    await close(page);
    await page.waitForFunction(() => (window as any).__game.world.arena.inTransit(), null, { timeout: 150_000 });
  } finally { clearInterval(hold); }

  // The transit: the bubble view with the trip panel. Move the clock to mid-trip so the parallax field has swept and the target brightened.
  await expect(page.locator('#bubble')).toBeVisible();
  await expect(page.locator('#bubble-info')).toContainText('Interstellar drive');
  // the trip panel keeps clear of the HUD that stays up in transit: the left column (status, readouts, menu buttons) and every visible button
  const hits = await page.evaluate(() => {
    const r = document.getElementById('bubble-info')!.getBoundingClientRect(), out: string[] = [];
    const els = [document.getElementById('lcol'), ...document.querySelectorAll<HTMLElement>('#hud button')];
    for (const e of els) {
      if (!e) continue; const b = e.getBoundingClientRect(), cs = getComputedStyle(e);
      if (!b.width || !b.height || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom) out.push(e.id || e.dataset.h || e.className);
    }
    return out;
  });
  expect(hits, 'HUD elements under the drive trip panel').toEqual([]);
  await shot(page, 'drive-transit-start');
  await page.evaluate(async () => {
    const C = await import('/src/sim/clock.ts'); const I = await import('/src/sim/game/interstellar.ts'); const P = (window as any).__game.P();
    const end = I.tripEnd(P.trip), base = C.wallNow(), mid = base + (end - base) * 0.8; C.setWallClock(() => mid);
  });
  await page.waitForTimeout(2500);
  if (await page.locator('#bubble').isVisible()) await shot(page, 'drive-transit-late');
  expect(errors).toEqual([]);
  await ctx.close();
});
