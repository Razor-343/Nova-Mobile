// ISL-32 visual checks against the dev server (window.__game): screenshots for owner approval go to docs/m2/, plus the draw-call budget,
// quality tiers and the jump sequence. Runs on software GL (SwiftShader), so frame times here say nothing about phones; counts and images do.
import { test, expect, Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const URL = 'http://localhost:5191/?debug';
const OUT = 'docs/m2';

async function boot(page: Page, quality: 'low' | 'medium' | 'high', size = { width: 844, height: 390 }) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize(size);
  await page.goto(URL);
  await page.evaluate(q => { localStorage.clear(); localStorage.setItem('driftline.settings.quality', q); }, quality);
  await page.reload();
  await page.getByText('Skip tutorial').click();
  await page.waitForFunction(() => (window as any).__game, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  return errors;
}
const ev = <T>(page: Page, f: () => T) => page.evaluate(f);
/** Park the player in empty space far outside the system, with nothing else alive. */
const emptySpace = (page: Page) => page.evaluate(() => {
  const w = (window as any).__game.world, pl = w.player;
  w.ships.filter((s: any) => !s.isPlayer).forEach((s: any) => { s.dead = true; });
  pl.x = 0; pl.z = w.det.extent * 1.1; pl.vx = pl.vz = 0; pl.rot = 0;
});
/** Route to the first linked system and start the jump from inside the gate that leads there (ISL-145: jumps only happen at gates). Returns the system left. */
const jumpAtGate = (page: Page) => page.evaluate(() => {
  const g = (window as any).__game, w = g.world, a = w.arena, P = g.P(), to = g.galaxy()[P.sys].links[0], pl = w.player;
  P.routeTo = to; const at = a.gatePos(a.gateTo(to)); pl.x = at.x; pl.z = at.z; pl.vx = pl.vz = 0; w.startJump(); return P.sys as number;
});
const settle = async (page: Page, ms = 1200) => { await page.waitForTimeout(ms); };
const shot = async (page: Page, name: string) => { mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: `${OUT}/${name}.png` }); };

test('M2 screenshots: flight, orbit, gas skim, combat, jump, planets, HUD', async ({ page }) => {
  test.setTimeout(400_000);
  const errors = await boot(page, 'high');
  // flight: leaving the starting trade hub
  await settle(page, 2500); await shot(page, 'flight');
  // orbit: just above a populated world's limb, under the star's light
  await ev(page, () => {
    const w = (window as any).__game.world, pl = w.player;
    const b = w.det.bodies.find((b: any) => b.kind === 'planet' && ['terran', 'ocean', 'jungle'].includes(b.sub)) || w.det.bodies.find((b: any) => b.kind === 'planet' && b.sub !== 'gas');
    pl.x = b.x - b.radius - 70; pl.z = b.z; pl.vx = pl.vz = 0; pl.rot = 0;
  });
  await settle(page, 4000); await shot(page, 'orbit');
  // gas skimming
  const gas = await ev(page, () => {
    const w = (window as any).__game.world, pl = w.player; const b = w.det.bodies.find((b: any) => b.kind === 'planet' && (b.sub === 'gas' || b.sub === 'icegiant'));
    if (!b) return false; pl.x = b.x - b.radius - 60; pl.z = b.z; pl.rot = Math.PI / 2; pl.vx = 0; pl.vz = 220; return true;
  });
  if (gas) { await settle(page, 2500); await shot(page, 'gas-skim'); }
  // combat: five raiders at point-blank range, guns firing
  await emptySpace(page);
  await ev(page, () => {
    const w = (window as any).__game.world, a = w.arena, pl = w.player;
    for (let i = 0; i < 5; i++) a.spawn('pirate', 'redwake', pl.x + 140 + Math.cos(i * 1.3) * 110, pl.z + Math.sin(i * 1.3) * 110);
    w.input.fire = true;
  });
  await page.waitForFunction(() => (window as any).__game.world.vfxCounts().particles > 20, null, { timeout: 60000 }).catch(() => { });
  await settle(page, 1500); await shot(page, 'combat');
  await ev(page, () => { (window as any).__game.world.input.fire = false; });
  // jump: charge-up and tunnel, scripted to fixed phases (the countdown is held while we look)
  await emptySpace(page);
  await ev(page, () => {
    const w = (window as any).__game.world; w.arena.ships.forEach((s: any) => { if (!s.isPlayer) s.dead = true; });
  });
  await jumpAtGate(page);
  await ev(page, () => { const w = (window as any).__game.world; w.jump.total = 100; w.arena.jumping = 62; }); // progress 0.38: charge-up
  await settle(page, 1500); await shot(page, 'jump-charge');
  await ev(page, () => { (window as any).__game.world.arena.jumping = 12; }); // progress 0.88: streak tunnel
  await settle(page, 1500); await shot(page, 'jump-tunnel');
  await ev(page, () => { const w = (window as any).__game.world; w.arena.jumping = 0.02; });
  await page.waitForFunction(() => (window as any).__game.P().sys !== undefined, null, { timeout: 10000 });
  await settle(page, 300); await shot(page, 'jump-arrival');
  // all ten world types side by side (the shader replaces the old canvas texture)
  await emptySpace(page);
  const subs = ['terran', 'ocean', 'jungle', 'desert', 'toxic', 'lava', 'barren', 'ice', 'gas', 'icegiant'];
  for (let half = 0; half < 2; half++) {
    await page.evaluate(async ([subs, half]) => {
      const w = (window as any).__game.world; const { planetMesh } = await import(/* @vite-ignore */ '/src/render/planet.ts');
      for (const g of (window as any).__gal || []) g.removeFromParent(); (window as any).__gal = [];
      const sun = w.scene.position.clone().set(0.9, 0.16, -0.4).normalize();
      (subs as string[]).slice(half * 5, half * 5 + 5).forEach((sub, i) => {
        const g = planetMesh({ id: 'gal' + sub, sub, radius: 220, seed: 100 + i * 17 + half * 5, ring: sub === 'gas', sites: [{ kind: 'city' }, { kind: 'city' }] });
        g.position.set((i - 2) * 560, -300, w.player.z); g.userData.planet.tick(5, sun); w.scene.add(g); (window as any).__gal.push(g);
      });
      w.player.x = 0; w.camH = 1500; w.camHNow = 1500;
    }, [subs, half] as const);
    await settle(page, 1500); await shot(page, `planets-${half + 1}`);
  }
  expect(errors).toEqual([]);
});

test('M2 HUD screenshots: radial menu and combat declutter (landscape and portrait)', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = await boot(page, 'medium');
  await page.locator('#menu-btn').click(); await settle(page, 700); await shot(page, 'hud-radial-landscape');
  await page.keyboard.press('Escape');
  await emptySpace(page);
  await ev(page, () => { const w = (window as any).__game.world, pl = w.player; for (let i = 0; i < 3; i++) w.arena.spawn('pirate', 'redwake', pl.x + 500 * Math.cos(i * 2.1), pl.z + 500 * Math.sin(i * 2.1)); });
  await page.waitForFunction(() => document.getElementById('hud')!.classList.contains('combat'), null, { timeout: 30000 });
  await settle(page, 800); await shot(page, 'hud-combat-landscape');
  await page.setViewportSize({ width: 390, height: 844 }); await settle(page, 1200); await shot(page, 'hud-combat-portrait');
  expect(errors).toEqual([]);
});

for (const tier of ['low', 'medium', 'high'] as const) {
  test(`busy combat stays within 150 draw calls and runs clean (${tier})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = await boot(page, tier);
    await emptySpace(page);
    await ev(page, () => {
      const w = (window as any).__game.world, a = w.arena, pl = w.player;
      for (let i = 0; i < 10; i++) a.spawn('pirate', 'redwake', pl.x + 120 + Math.cos(i * 0.9) * (90 + i * 14), pl.z + Math.sin(i * 0.9) * (90 + i * 14));
      for (let i = 0; i < 4; i++) a.spawn('trader', 'concord', pl.x - 150 + i * 40, pl.z - 130);
      w.input.fire = true; w.input.fire2 = true; w.cycleTarget(true);
    });
    const calls: number[] = [], tris: number[] = [], particles: number[] = [];
    for (let i = 0; i < 24; i++) {
      await page.waitForTimeout(300);
      const s = await page.evaluate(() => { const w = (window as any).__game.world; return { c: w.stats.calls, t: w.stats.triangles, p: w.vfxCounts().particles, ships: w.ships.length }; });
      calls.push(s.c); tris.push(s.t); particles.push(s.p);
    }
    const sum = await page.evaluate(() => { const w = (window as any).__game.world; return { ships: w.ships.length, cap: w.vfxCounts().cap, tier: (window as any).__game.world.post ? 'post' : 'direct' }; });
    const report = { tier, maxCalls: Math.max(...calls), maxTriangles: Math.max(...tris), maxParticles: Math.max(...particles), budgetParticles: sum.cap, ships: sum.ships, pipeline: sum.tier };
    console.log('BUSY COMBAT', JSON.stringify(report));
    mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/metrics-${tier}.json`, JSON.stringify(report, null, 2));
    expect(report.maxCalls).toBeLessThanOrEqual(150);
    expect(report.maxParticles).toBeLessThanOrEqual(report.budgetParticles);
    expect(errors).toEqual([]);
  });
}

test('quality tiers: Low renders directly, Medium and High use the post stack', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const tier of ['low', 'medium', 'high'] as const) {
    const context = await browser.newContext(); // fresh storage: New game on an existing save raises a confirm dialog
    const page = await context.newPage();
    const errors = await boot(page, tier);
    const info = await page.evaluate(() => { const w = (window as any).__game.world; return { post: !!w.post, composer: !!w.post?.composer, smaa: !!w.post?.plan?.smaa, scale: w.post?.plan?.bloomScale ?? 0, tone: w.renderer.toneMapping }; });
    console.log(tier, JSON.stringify(info));
    if (tier === 'low') expect(info.composer).toBe(false); else expect(info.composer).toBe(true);
    expect(info.smaa).toBe(tier === 'high');
    expect(info.scale).toBe(tier === 'low' ? 0 : tier === 'medium' ? 0.5 : 1);
    expect(errors).toEqual([]);
    await context.close();
  }
});

test('jump: tunnel strengthens through the countdown, hides the load and the arrival flash fades', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = await boot(page, 'medium');
  await emptySpace(page);
  const sys0 = await jumpAtGate(page);
  const phases: { charge: number; tunnel: number }[] = [];
  for (let i = 0; i < 480; i++) { // bounded by sim progress, not a short wall-clock window: a slow CI runner steps the sim slower than real time
    await page.waitForTimeout(250);
    const r = await page.evaluate(() => { const g = (window as any).__game; return { sys: g.P().sys, ph: { ...g.world.jump.phase } }; });
    phases.push(r.ph);
    if (r.sys !== sys0) break;
  }
  expect(await page.evaluate(() => (window as any).__game.P().sys)).not.toBe(sys0);
  expect(Math.max(...phases.map(p => p.charge))).toBeGreaterThan(0.1);
  expect(Math.max(...phases.map(p => p.tunnel))).toBeGreaterThan(0.5);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => (window as any).__game.world.jump.phase.flash)).toBe(0); // the flash has played out
  expect(errors).toEqual([]);
});
