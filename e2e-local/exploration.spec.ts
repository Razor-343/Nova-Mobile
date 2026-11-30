import { test, expect, Page } from '@playwright/test';

// ISL-60: scan-to-discovery loop in the real UI. Fly to a system with a contact and close on it (ISL-62: contacts are physical
// objects the sensors find), the Frontier tab logs it, investigating pays survey data, and the contact stays done. Runs against the dev server (window.__game).
const URL = 'http://localhost:5391/?debug';
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }); });

async function start(page: Page) {
  await page.goto(URL); await page.getByText('Skip tutorial').click(); await page.waitForFunction(() => (window as any).__game);
}

test('scan to discovery: a contact appears on the Frontier tab, investigating pays data, and it stays done', async ({ page }, info) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page);
  // Jump to the nearest system whose scan-1 contact the starting scanner can resolve (the game's own arrival path).
  const target = await page.evaluate(async () => {
    const X = await import('/src/sim/game/exploration.ts'); const g = (window as any).__game; const P = g.P();
    const c = g.galaxy().flatMap((s: any) => X.contactsIn(s.id)).find((k: any) => k.def.scan <= X.scanStrength() && k.def.kind !== 'anomaly' && k.def.pay.data);
    if (!c) return null;
    P.sys = c.sys; P.pos = null; g.world.load(c.sys, -1);
    const O = await import('/src/sim/game/sensorObjects.ts'); const a = g.world.arena; const o = O.gatherObjects(a).find((x: any) => x.contactId === c.id);
    a.player.x = o.x - 300; a.player.z = o.z; a.player.vx = a.player.vz = 0; a.senseNow(); // within sight: the contact is found
    return { id: c.id, name: c.def.name, data: P.data, sys: c.sys };
  });
  expect(target, 'a contact the starting scanner can resolve').not.toBeNull();
  await page.keyboard.press('Escape');
  const tab = page.locator('#overlay [data-a="mtab"][data-v="frontier"]');
  await expect(tab).toBeVisible(); await tab.click();
  const card = page.locator(`#overlay .contact[data-contact="${target!.id}"]`);
  await expect(card).toBeVisible(); await expect(card).toContainText(target!.name);
  await page.screenshot({ path: info.outputPath('frontier-scan.png') });
  await card.locator('button[data-a="finvest"]').click();
  await expect(page.locator('#overlay .msg').first()).toContainText(target!.name);
  await expect(page.locator(`#overlay .contact[data-contact="${target!.id}"]`)).toContainText('Done');
  await expect(page.locator(`#overlay .contact[data-contact="${target!.id}"] button[data-a="finvest"]`)).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('frontier-found.png') });
  const after = await page.evaluate(async (id) => {
    const X = await import('/src/sim/game/exploration.ts'); const P = (window as any).__game.P();
    return { data: P.data, done: X.isInvestigated(id), day: P.day };
  }, target!.id);
  expect(after.done).toBe(true); expect(after.data).toBeGreaterThan(target!.data);
  expect(errors).toEqual([]);
});

test('endgame section stays locked before the campaign ends', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await start(page); await page.keyboard.press('Escape');
  await page.locator('#overlay [data-a="mtab"][data-v="frontier"]').click();
  await expect(page.locator('#overlay')).toContainText('Finish the campaign');
  await expect(page.locator('#overlay .stronghold')).toHaveCount(0);
  expect(errors).toEqual([]);
});
