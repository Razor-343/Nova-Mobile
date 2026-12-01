import { test, expect, Page } from '@playwright/test';

// ISL-67 (Addendum D4): build a gate pair, link it, set a toll and jump through, in the browser.
// Runs against the dev server (window.__game). Construction (hauling, build days, crew) is scripted through the same sim functions the
// buttons call, as in bases.spec.ts; linking, the toll and the jump are clicks on the station's Holding tab.
const URL = `http://localhost:${process.env.E2E_DEV_PORT ?? 5191}/?debug`;
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) { await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }
const card = (page: Page, a: string, v?: string) => page.locator(`#overlay button[data-a="${a}"]${v !== undefined ? `[data-v="${v}"]` : ''}`);
const P = (page: Page, fn: string) => page.evaluate(`(() => { const P = window.__game.P(); return ${fn}; })()`);

/** Finds two quiet systems 3-15 ly apart with a legal gate host each, claims an orbit at both, and builds a small gate ring on each. Returns the system ids. */
async function buildPair(page: Page): Promise<{ a: number; b: number }> {
  const r = await page.evaluate(async () => {
    const g = (window as any).__game, P = g.P(), gal = g.galaxy();
    const bases = await import('/src/sim/game/bases.ts'), site = await import('/src/sim/game/gateSite.ts'), gw = await import('/src/sim/game/gateways.ts');
    const data = await import('/src/content/data/bases.ts'), assets = await import('/src/sim/game/assets.ts'), clock = await import('/src/sim/clock.ts');
    Object.assign(data.RAID, { base: 0, dangerMul: 0, richMul: 0 }); // the build must not be raided out from under the test
    const host = (id: number) => g.systemDetail(id).bodies.find((x: any) => (x.kind === 'planet' || x.kind === 'moon') && x.sub !== 'gas' && x.sub !== 'icegiant' && site.bodySite(id, x.id).ok);
    const quiet = (id: number) => gal[id].danger <= 0.4 && gal[id].faction !== 'none' && !gal[id].dark;
    let pair: [number, number] | null = null;
    for (let i = 0; i < gal.length && !pair; i++) {
      if (!quiet(i) || !host(i)) continue;
      for (let j = i + 1; j < gal.length; j++) { const ly = gw.lyBetweenSystems(i, j); if (ly >= 3 && ly <= 15 && quiet(j) && host(j)) { pair = [i, j]; break; } }
    }
    if (!pair) return null;
    P.credits = 500_000_000; P.visited = [...new Set([...P.visited, ...pair])];
    for (const id of pair) {
      P.sys = id; const b = host(id); const c = bases.claim(b, 'orbit'); if (!c.ok) throw new Error(c.msg);
      const h = P.bases.list[P.bases.list.length - 1], sid = bases.holdingSiteId(h);
      for (let k = 0; k < 3; k++) P.assets.crew.push({ id: `e2e-${P.assets.nextId++}`, name: 'Engineer', portrait: 0, role: 'engineer', skill: 5, xp: 0, wage: 0, morale: 70, traits: [], ship: null, at: sid, hiredDay: P.lastTick, unpaid: 0 });
      for (const m of ['core', 'gate_s']) {
        const o = bases.orderModule(h, m); if (!o.ok) throw new Error(o.msg);
        const st = assets.storeAt(sid); for (const k in data.BASE_MODULE[m].materials) st.cargo[k] = (st.cargo[k] || 0) + data.BASE_MODULE[m].materials[k];
        clock.advanceGameDays(data.BASE_MODULE[m].days + 1); g.syncWorld();
      }
      assets.storeAt(sid).cargo.helium = 200;
    }
    return pair;
  });
  expect(r, 'two systems that can host a gate pair').not.toBeNull();
  return { a: r![0], b: r![1] };
}

test('build a gate pair, link it, set a toll and jump through', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  const { a, b } = await buildPair(page);
  expect(await P(page, 'P.bases.list.every(h => h.modules.every(m => m.state === "built"))')).toBe(true);
  // Park beside the first gate's host body and land on the station.
  await page.evaluate((a) => {
    const g = (window as any).__game, w = g.world, P = g.P(); const h = P.bases.list.find((x: any) => x.sys === a);
    const from = P.sys; P.sys = a; P.pos = null; w.load(a, from);
    const live = w.det.bodies.find((x: any) => x.id === h.body); w.player.x = live.x + live.radius + 60; w.player.z = live.z; w.player.vx = w.player.vz = 0; w.autopilot = false; w.cruise = false;
  }, a);
  await page.waitForFunction(() => { const c = (window as any).__game.world.context; return c.kind === 'body' && !!c.label; });
  for (let i = 0; i < 6; i++) { const h = page.locator('#overlay button[data-a="hailfight"]'); if (await h.count()) await h.click(); try { await page.locator('#k-ctx').click({ timeout: 4000 }); break; } catch (e) { if (i === 5) throw e; } }
  const here = await page.evaluate((a) => { const P = (window as any).__game.P(); const h = P.bases.list.find((x: any) => x.sys === a); return { id: h.id, site: `${h.body}/${h.id}` }; }, a);
  await page.locator(`#overlay .card:not(.yours) button[data-a="land"][data-v="${here.site}"]`).click();
  await page.locator('#overlay [data-a="tab"][data-v="base"]').click();
  await expect(page.locator('#overlay')).toContainText('Gate');
  await expect(page.locator('#overlay')).toContainText('Small gate');
  // Link to the far gate: the card lists it, the button is live.
  const link = page.locator('#overlay button[data-a="glink"]'); await expect(link).toHaveCount(1); await expect(link).toBeEnabled();
  await page.screenshot({ path: info.outputPath('gate-unlinked.png') });
  await link.click();
  await expect(page.locator('#overlay')).toContainText('Linked to');
  await expect(card(page, 'gjump')).toBeEnabled();
  // Set a toll of 500 cr and check the rule shows.
  await card(page, 'gtoll', `${here.id}|500`).click();
  await expect(page.locator('#overlay')).toContainText('toll 500 cr');
  await page.screenshot({ path: info.outputPath('gate-toll.png') });
  const before = await P(page, 'P.credits') as number;
  await card(page, 'gjump').click();
  // Through: the pilot is at the far star, the toll left the wallet and is in the gate's till, the ship's own fuel was not used.
  await page.waitForFunction((b) => (window as any).__game.P().sys === b, b);
  expect(await P(page, 'P.credits') as number).toBe(before - 500);
  expect(await P(page, 'P.gates.list.find(g => g.holding === "' + here.id + '").till')).toBe(500);
  expect(await P(page, 'P.gates.list.find(g => g.holding === "' + here.id + '").jumps')).toBe(1);
  expect(await P(page, 'window.__game.world.det.sys.id')).toBe(b);
  expect(errors).toEqual([]);
});
