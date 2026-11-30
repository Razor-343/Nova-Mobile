import { test } from '@playwright/test';

// ISL-69: full updateContactsHud cost (projection, avoidance, layout, DOM writes) and allocation, for before/after comparison.
// Opt-in (HUD_PERF=1) so the normal e2e run is unchanged; the "HUD perf" workflow runs it on the baseline and on the PR.
const URL = `http://localhost:${process.env.E2E_PORT ?? 5191}/?debug`;
test.skip(!process.env.HUD_PERF, 'set HUD_PERF=1');

test('updateContactsHud frame cost and allocation', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } });
  await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
  // 24 moving ships on a ring around the player: some in view, most off-screen (edge markers); sensors swept so all are tracked.
  await page.evaluate(() => {
    const a = (window as any).__game.world.arena, p = a.player;
    for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.ambient = false; p.vx = p.vz = 0;
    for (let i = 0; i < 24; i++) {
      const s = a.makeShip(p.def, [], 'independent', 'M' + i, null), ang = i / 24 * Math.PI * 2, r = 40 + (i % 6) * 400;
      s.x = p.x + Math.cos(ang) * r; s.z = p.z + Math.sin(ang) * r; s.vx = -Math.sin(ang) * 20; s.vz = Math.cos(ang) * 20;
    }
    a.senseNow();
  });
  await page.waitForTimeout(500);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  const res = await page.evaluate(async () => {
    const H = await import('/src/ui/contactsHud.ts'); const a = (window as any).__game.world.arena;
    const inset = { l: 8, t: 60, r: 8, b: 8 };
    const move = (n: number) => { for (const s of a.ships) if (!s.isPlayer) { s.x += s.vx / 60; s.z += s.vz / 60; } void n; };
    for (let i = 0; i < 500; i++) { move(i); H.updateContactsHud(inset); }
    const batches: number[] = [], B = 100;
    for (let k = 0; k < 40; k++) { const t0 = performance.now(); for (let i = 0; i < B; i++) { move(i); H.updateContactsHud(inset); } batches.push((performance.now() - t0) / B * 1000); }
    batches.sort((x, y) => x - y);
    return { medianUs: batches[20], p90Us: batches[36], minUs: batches[0], marks: document.querySelectorAll('#cmarks .cm').length };
  });
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 64, includeObjectsCollectedByMinorGC: true, includeObjectsCollectedByMajorGC: true });
  const N = 2000;
  await page.evaluate(async (n) => {
    const H = await import('/src/ui/contactsHud.ts'); const a = (window as any).__game.world.arena;
    for (let i = 0; i < n; i++) { for (const s of a.ships) if (!s.isPlayer) { s.x += s.vx / 60; s.z += s.vz / 60; } H.updateContactsHud({ l: 8, t: 60, r: 8, b: 8 }); }
  }, N);
  const { profile } = await cdp.send('HeapProfiler.stopSampling') as { profile: { head: unknown } };
  let bytes = 0; const walk = (n: any) => { bytes += n.selfSize; for (const c of n.children) walk(c); }; walk(profile.head);
  console.log(`HUD_PERF ${process.env.HUD_LABEL ?? ''} ${JSON.stringify({ ...res, sampledAllocBytesPerCall: Math.round(bytes / N) })}`);
});
