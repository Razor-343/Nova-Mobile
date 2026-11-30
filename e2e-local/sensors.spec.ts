import { test, expect, Page } from '@playwright/test';

// ISL-62 (addendum C1): find a derelict with the active ping, see its marker, autopilot to it and investigate it. Runs against the
// dev server (window.__game). Also captures the new HUD in portrait and landscape.
const URL = `http://localhost:${process.env.E2E_PORT ?? 5391}/?debug`;
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) {
  await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
}

/** Loads a system with a drifting-derelict contact and puts the ship `gap` gu from it (cold: nothing passive sees it). */
async function placeNearDerelict(page: Page, gap: number) {
  return page.evaluate(async (gap) => {
    const X = await import('/src/sim/game/exploration.ts'); const O = await import('/src/sim/game/sensorObjects.ts'); const g = (window as any).__game; const P = g.P();
    const c = g.galaxy().flatMap((s: any) => X.contactsIn(s.id)).find((k: any) => k.def.kind === 'derelict' && k.def.scan === 1);
    P.sys = c.sys; P.pos = null; g.world.load(c.sys, -1);
    const a = g.world.arena; const o = O.gatherObjects(a).find((x: any) => x.contactId === c.id);
    const ang = Math.atan2(o.z, o.x) + 0.6; const p = a.player;
    p.x = o.x - Math.cos(ang) * gap; p.z = o.z - Math.sin(ang) * gap; p.vx = p.vz = 0; p.rot = ang;
    for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.ambient = false; a.energy = 1e6; p.energy = p.st.ecap;
    a.senseNow();
    return { id: c.id, name: c.def.name, markerId: 'x:' + c.id, data: P.data, x: o.x, z: o.z };
  }, gap);
}

test('ping a derelict, see its marker, autopilot to it and investigate it', async ({ page }, info) => {
  test.setTimeout(240_000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  const t = await placeNearDerelict(page, 9000);
  // Cold and far: the passive picture does not show it.
  expect(await page.evaluate((id) => (window as any).__game.world.arena.sensors.isKnown(id), t.markerId)).toBe(false);
  await expect(page.locator(`#cmarks .cm[data-id="${t.markerId}"]`)).toHaveCount(0);
  // Ping from the HUD.
  await page.locator('#k-ping').click();
  await expect(page.locator('#toast')).toContainText(/Ping/);
  const marker = page.locator(`#cmarks .cm[data-id="${t.markerId}"]`);
  await expect(marker).toBeVisible();
  const box = await marker.boundingBox(); expect(box!.width).toBeGreaterThanOrEqual(22); expect(box!.height).toBeGreaterThanOrEqual(22);
  await expect(page.locator('#k-ping')).toHaveClass(/wait/); // cooldown
  await page.screenshot({ path: info.outputPath('ping-marker.png') });
  // The contact list shows it, sorted by distance, and Go sets the autopilot.
  await page.locator('#k-cont').click();
  const row = page.locator(`#clist .crow[data-id="${t.markerId}"]`);
  await expect(row).toBeVisible(); await expect(row).toContainText(t.name);
  await page.screenshot({ path: info.outputPath('contact-list.png') });
  await row.locator('.cg').click();
  expect(await page.evaluate(() => (window as any).__game.world.arena.autopilot)).toBe(true);
  await page.locator('#clist [data-s="close"]').click();
  // Fly there and investigate it from the cockpit's context button.
  await expect(page.locator('#k-ctx')).toContainText('INVESTIGATE', { timeout: 150_000 });
  await page.screenshot({ path: info.outputPath('arrived.png') });
  await page.locator('#k-ctx').click();
  await expect(page.locator('#toast')).toContainText(t.name, { timeout: 5000 });
  const after = await page.evaluate(async (id) => { const X = await import('/src/sim/game/exploration.ts'); const P = (window as any).__game.P(); return { done: X.isInvestigated(id), data: P.data }; }, t.id);
  expect(after.done).toBe(true); expect(after.data).toBeGreaterThan(t.data);
  expect(errors).toEqual([]);
});

for (const vp of [{ name: 'portrait', width: 390, height: 844 }, { name: 'landscape', width: 844, height: 390 }]) {
  test(`sensor HUD screenshots and no overlap (${vp.name})`, async ({ page }, info) => {
    test.setTimeout(120_000);
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await start(page);
    const t = await placeNearDerelict(page, 6000);
    await page.locator('#k-ping').click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: info.outputPath(`${vp.name}-ping-ring.png`) });
    await expect(page.locator(`#cmarks .cm[data-id="${t.markerId}"]`)).toBeVisible();
    // The new buttons stay clear of the status block and the other controls.
    const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
    const hit = (a: any, b: any) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const ping = await box('#k-ping'), cont = await box('#k-cont'), stat = await box('#stat'), menu = await box('#menu-btn'), radar = await box('#radar'), btns = await box('#btns');
    for (const [n, a] of [['ping', ping], ['contacts', cont]] as const) for (const [m, b] of [['status', stat], ['menu', menu], ['radar', radar], ['buttons', btns]] as const) expect(hit(a, b), `${n} overlaps ${m}`).toBe(false);
    expect(hit(ping, cont)).toBe(false);
    await page.locator('#k-cont').click(); await expect(page.locator('#clist')).toBeVisible();
    const list = await box('#clist');
    expect(hit(list, btns), 'contact list overlaps the button cluster').toBe(false); expect(hit(list, radar), 'contact list overlaps the radar').toBe(false);
    await page.screenshot({ path: info.outputPath(`${vp.name}-contact-list.png`) });
    expect(errors).toEqual([]);
  });
}
