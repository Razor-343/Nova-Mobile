import { test, expect, Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// ISL-64 (Addendum C3 + D2): leave a system past its heliopause, cross interstellar space on the galaxy clock, meet a contact in a safe hold
// and arrive at a dark system. Two trips: an interstellar-supercruise leg with a drop-out at a contact, then a sub-light long haul whose
// sensors see a contact along the track. Trip time is moved by replacing the wall clock (sim/clock.ts setWallClock): the same module the
// game loop reads, so the game settles the trip exactly as it does after the app has been closed. Runs against the dev server (window.__game).
const URL = 'http://localhost:5191/?debug';
const SHOTS = 'docs/screenshots/isl-64';
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });
async function start(page: Page) { await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game); }

/** Puts the ship beyond the heliopause with a long-haul fit and a full tank. */
async function leaveSystem(page: Page) {
  return page.evaluate(async () => {
    const g = (window as any).__game, P = g.P(), a = g.world.arena;
    P.credits = 500_000; P.cargo = { food: 40 };
    for (const m of ['fusiontorch2', 'rmtank3', 'rmtank3', 'lifeloop2', 'telescope3', 'sigint3']) if (!P.mods.includes(m)) P.mods.push(m);
    g.world.refit?.(); const S = await import('/src/sim/game/state.ts'); P.fuel = S.stats().fuelMax;
    const R = a.det.bounds?.heliopause ?? a.jumpLimit(); const star = a.real ? a.real.star : a.det.bodies[0];
    a.player.x = star.x + R * 1.08; a.player.z = star.z; a.player.vx = a.player.vz = 0;
    return { zone: a.real ? a.real.zoneAt(a.player.x, a.player.z) : 'legacy', sys: P.sys };
  });
}
/** Moves the wall clock `ms` forward for the page (the game loop settles the trip on its next one-second tick). */
async function skip(page: Page, ms: number) { await page.evaluate(async (d) => { const C = await import('/src/sim/clock.ts'); const base = C.wallNow(); C.setWallClock(() => base + d); }, ms); }

test('supercruise leg and a sub-light long haul: a safe-hold contact each, arriving at dark systems', async ({ browser }) => {
  test.setTimeout(300_000); // two trips, each stepped through on a software GL runner
  mkdirSync(SHOTS, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(); const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  const left = await leaveSystem(page); expect(['oort', 'interstellar']).toContain(left.zone);

  // The map shows light-years and offers the interstellar drive.
  await page.evaluate(async () => { (await import('/src/ui/panels.ts')).galaxyScreen(); });
  await expect(page.locator('#overlay [data-a="istl"]')).toHaveCount(1);
  await page.screenshot({ path: `${SHOTS}/map-ly.png` });
  await page.evaluate(() => (window as any).__game && document.querySelector<HTMLElement>('#overlay [data-a="close"]')?.click());

  // ---- trip 1: interstellar supercruise to a dark system, with a drop-out at a contact
  const t1 = await page.evaluate(async () => {
    const I = await import('/src/sim/game/interstellar.ts'); const D = await import('/src/sim/game/darkSystems.ts'); const g = (window as any).__game, P = g.P();
    const at = g.galaxy()[P.sys]; const darks = D.darkSystemsNear(at.x, at.y, 40);
    for (const id of darks) for (let n = 0; n < 60; n++) {
      I.survey().trips = n; const q = I.quote('supercruise', { k: 'sys', id }, 'oort', undefined, true);   // quoted as the flown drive (ISL-145)
      if (q.ok && q.contacts.some((c: any) => !c.opt)) return { id, trips: n, ly: q.ly, legs: q.legs, contacts: q.contacts.length };   // a contact that holds (ISL-145: `opt` ones are passed)
    }
    return null;
  });
  expect(t1, 'a dark system whose supercruise has a drop-out').not.toBeNull();
  await page.evaluate(async (t) => { const I = await import('/src/sim/game/interstellar.ts'); I.survey().trips = t.trips; (await import('/src/ui/panels.ts')).interstellarScreen({ k: 'sys', id: t.id }); }, t1!);
  await expect(page.locator('#overlay')).toContainText('Interstellar');
  await expect(page.locator('#overlay')).toContainText('Legs');
  await page.screenshot({ path: `${SHOTS}/supercruise-plan.png` });
  // ISL-145: the planner sets the flown drive's target; the spool itself is covered by gates-drive.spec.ts, so depart as it does when full.
  await page.locator('#overlay [data-a="istlgo"]').click();
  expect(await page.evaluate((id) => { const t = (window as any).__game.world.drive.target; return t?.k === 'sys' && t.id === id; }, t1!.id)).toBe(true);
  expect(await page.evaluate(async (id) => {
    const I = await import('/src/sim/game/interstellar.ts'); const a = (window as any).__game.world.arena;
    const r = I.depart(I.quote('supercruise', { k: 'sys', id }, a.zoneAt(a.player.x, a.player.z), undefined, true), true); a.drive.setTarget(null); return r.ok;
  }, t1!.id)).toBe(true);
  await expect(page.locator('#bubble-info')).toContainText('Interstellar drive'); // the drive bubble
  await expect(page.locator('#bubble-info')).toContainText('arrives in');
  await page.screenshot({ path: `${SHOTS}/supercruise-underway.png` });
  // The app is "closed" until the first contact that holds is reached (ISL-145: the passing `opt` ones do not): the trip stops in a safe hold and waits.
  const c1 = await page.evaluate(async () => { const P = (window as any).__game.P(); const c = P.trip.contacts.find((x: any) => !x.opt); return { at: c.at, start: P.trip.start }; });
  await skip(page, c1.at + 3 * 3_600_000);
  await expect(page.locator('#overlay')).toContainText('Safe hold', { timeout: 8000 });
  await page.screenshot({ path: `${SHOTS}/safe-hold.png` });
  expect(await page.evaluate(() => (window as any).__game.P().trip.hold)).not.toBeNull();
  await page.locator('#overlay [data-a="istlhold"]').last().click();   // the last choice is always the way past
  await expect(page.locator('#overlay [data-a="istlok"]')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/contact-outcome.png` });
  await page.locator('#overlay [data-a="istlok"]').click();
  expect(await page.evaluate(() => (window as any).__game.P().trip.hold)).toBeNull();
  await skip(page, 10 * 3_600_000 * 24);
  await expect.poll(() => page.evaluate(() => (window as any).__game.P().trip === undefined), { timeout: 8000 }).toBe(true);
  const arrived1 = await page.evaluate(() => { const g = (window as any).__game, P = g.P(); return { sys: P.sys, dark: !!g.galaxy()[P.sys].dark, visited: P.visited.includes(P.sys), open: document.getElementById('overlay')!.classList.contains('open') }; });
  expect(arrived1.sys).toBe(t1!.id); expect(arrived1.dark).toBe(true); expect(arrived1.visited).toBe(true); expect(arrived1.open).toBe(false);
  await page.screenshot({ path: `${SHOTS}/arrived-dark.png` });

  // ---- trip 2: a sub-light long haul out of the dark system; the sensors see a contact on the track
  await leaveSystem(page);
  const t2 = await page.evaluate(async () => {
    const I = await import('/src/sim/game/interstellar.ts'); const D = await import('/src/sim/game/darkSystems.ts'); const g = (window as any).__game, P = g.P();
    const at = g.galaxy()[P.sys]; const cands = [...D.darkSystemsNear(at.x, at.y, 60), ...I.destinations(60).filter((d: any) => d.ref.k === 'sys').map((d: any) => d.ref.id)].filter((i: number) => i !== P.sys);
    for (const id of cands) { const q = I.quote('sublight', { k: 'sys', id }, 'oort'); if (q.ok && q.contacts.some((c: any) => !c.opt) && q.galaxyYears < 80) return { id, ly: q.ly, ship: q.shipYears, galaxy: q.galaxyYears, contacts: q.contacts.length }; }
    return null;
  });
  expect(t2, 'a sub-light haul with a contact the sensors see').not.toBeNull();
  await page.evaluate(async (t) => { (await import('/src/ui/panels.ts')).interstellarScreen({ k: 'sys', id: t.id }); }, t2!);
  await page.locator('#overlay [data-a="istlmode"][data-v="sublight"]').click();
  await expect(page.locator('#overlay')).toContainText('Ship time (aboard)');
  await expect(page.locator('#overlay')).toContainText('Galaxy time (everyone else)');
  await expect(page.locator('#overlay')).toContainText('Sensors show on the track');
  await page.screenshot({ path: `${SHOTS}/longhaul-plan.png` });
  await page.locator('#overlay [data-a="istlgo"]').click();
  await expect(page.locator('#overlay')).toContainText('Long haul');
  const c2 = await page.evaluate(() => { const P = (window as any).__game.P(), c = P.trip.contacts.find((x: any) => !x.opt); return { at: c.at, ms: P.trip.travelMs, kind: c.kind }; });
  await skip(page, 24 * 3_600_000 * 400 + c2.at); // far past the end: the contact still holds the ship
  await expect(page.locator('#overlay')).toContainText('Safe hold', { timeout: 8000 });
  expect(await page.evaluate(() => (window as any).__game.P().trip !== undefined)).toBe(true);
  await page.screenshot({ path: `${SHOTS}/longhaul-hold.png` });
  // Every contact on the track stops the ship; take the way past each one, and let the clock run to the end between them.
  for (let guard = 0; guard < 12; guard++) {
    if (await page.evaluate(() => (window as any).__game.P().trip === undefined)) break;
    const hold = page.locator('#overlay [data-a="istlhold"]');
    if (await hold.count()) { await hold.last().click(); const ok = page.locator('#overlay [data-a="istlok"]'); if (await ok.count()) await ok.click(); expect(await page.evaluate(() => (window as any).__game.P().trip?.hold ?? null)).toBeNull(); }
    await skip(page, 24 * 3_600_000 * 400 * 40);
    await page.waitForTimeout(1300);
  }
  await expect.poll(() => page.evaluate(() => (window as any).__game.P().trip === undefined), { timeout: 20000 }).toBe(true);
  const arrived2 = await page.evaluate(() => { const g = (window as any).__game, P = g.P(); return { sys: P.sys, ly: P.log[0] }; });
  expect(arrived2.sys).toBe(t2!.id);
  await page.screenshot({ path: `${SHOTS}/arrived-longhaul.png` });
  console.log(`E2E interstellar: supercruise ${t1!.ly.toFixed(1)} ly in ${t1!.legs} leg(s); long haul ${t2!.ly.toFixed(1)} ly, ship ${t2!.ship.toFixed(1)} y, galaxy ${t2!.galaxy.toFixed(1)} y; last log: ${arrived2.ly}`);
  expect(errors).toEqual([]);
  await ctx.close();
});
