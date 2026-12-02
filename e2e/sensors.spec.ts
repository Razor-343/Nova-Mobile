import { test, expect, Page } from '@playwright/test';

// ISL-62 (addendum C1): find a derelict with the active ping, see its marker, autopilot to it and investigate it. Runs against the
// dev server (window.__game). Also captures the new HUD in portrait and landscape.
const URL = `http://localhost:${process.env.E2E_PORT ?? 5191}/?debug`;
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
    await page.waitForTimeout(350);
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
    // On phones the open list collapses the rails into the dock and hides the radar (ISL-143): compare with what is on screen now.
    const nowBtns = await page.locator('#btns').boundingBox(), nowRadar = await page.locator('#radar').isVisible() ? await box('#radar') : null;
    expect(nowBtns && hit(list, nowBtns), 'contact list overlaps the button cluster').toBeFalsy(); expect(nowRadar && hit(list, nowRadar), 'contact list overlaps the radar').toBeFalsy();
    await page.screenshot({ path: info.outputPath(`${vp.name}-contact-list.png`) });
    expect(errors).toEqual([]);
  });
}

// ISL-69: marker positions come from live state every rendered frame (sensing stays at 4 Hz), and edge markers glide.
// Max single-frame marker move allowed (px). The ships below move ~25 px/frame on screen at most, so a jump is a stale-snapshot step.
const MAX_STEP_PX = 40;
async function trackMarker(page: Page, id: string, frames: number, step: { dx: number; dz: number }) {
  return page.evaluate(({ id, frames, step }) => new Promise<{ x: number; y: number; off: boolean }[]>(resolve => {
    const out: { x: number; y: number; off: boolean }[] = [];
    const a = (window as any).__game.world.arena, ship = a.ships.find((q: any) => `s:${q.id}` === id);
    const tick = () => {
      ship.x += step.dx; ship.z += step.dz; ship.vx = ship.vz = 0; // constant on-screen drift every rendered frame, whatever the sim tick does
      const m = document.querySelector(`#cmarks .cm[data-id="${id}"]`) as HTMLElement | null;
      const mt = m && /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(m.style.transform);
      if (mt) out.push({ x: +mt[1], y: +mt[2], off: m!.classList.contains('off') });
      if (out.length >= frames) resolve(out); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), { id, frames, step });
}
function stepsOf(s: { x: number; y: number }[]) { const d: number[] = []; for (let i = 1; i < s.length; i++) d.push(Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y)); return d; }

for (const where of [{ name: 'on-screen', ahead: 60, side: 0, vx: 0, vz: 0, off: false, step: { dx: 0, dz: 0.3 } }, { name: 'off-screen edge', ahead: 0, side: 3000, vx: 0, vz: 0, off: true, step: { dx: 25, dz: 0 } }]) {
  test(`moving contact marker glides every frame (${where.name})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await start(page);
    const id = await page.evaluate((w) => {
      const g = (window as any).__game; const a = g.world.arena; const p = a.player;
      for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.ambient = false; p.vx = p.vz = 0;
      const s = a.makeShip(p.def, [], 'independent', 'Mover', null);
      const c = Math.cos(p.rot), n = Math.sin(p.rot);
      s.x = p.x + c * w.ahead - n * w.side; s.z = p.z + n * w.ahead + c * w.side; s.vx = c * w.vx - n * w.vz; s.vz = n * w.vx + c * w.vz;
      a.senseNow(); return `s:${s.id}`;
    }, where);
    await page.waitForSelector(`#cmarks .cm[data-id="${id}"]`, { state: 'attached', timeout: 10_000 });
    await page.waitForTimeout(300);
    const s = await trackMarker(page, id, 30, where.step);
    if (process.env.DEBUG_MARKER) console.log(where.name, JSON.stringify(s.map(p => [p.x, p.y, p.off])), await page.evaluate(() => { const a = (window as any).__game.world.arena; return [a.player.x, a.player.z, a.player.rot, a.ships.map((q: any) => [q.name, q.x, q.z])]; }));
    expect(s.length).toBe(30);
    expect(s.every(p => p.off === where.off), 'marker is ' + (where.off ? 'on the edge' : 'in the view')).toBe(true);
    const d = stepsOf(s);
    // A frame-rate marker moves on (nearly) every frame; a 4 Hz snapshot would sit still for ~14 of every 15 frames.
    expect(d.filter(v => v > 0.01).length, `moving frames of ${d.length}`).toBeGreaterThanOrEqual(d.length - 3);
    expect(Math.max(...d), 'largest single-frame step').toBeLessThan(MAX_STEP_PX);
    expect(errors).toEqual([]);
  });
}
