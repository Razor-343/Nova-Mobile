import { test, expect, Page } from '@playwright/test';

// ISL-72: HUD windows (Contacts, fleet orders) are movable and resizable within limits. Mouse and touch drag, min-size enforcement,
// clamping to the screen and the free area, docked sheets on phones, persistence per orientation in local settings (not the save file).
const URL = `http://localhost:${process.env.E2E_DEV_PORT ?? 5191}/?debug`;
type WinInfo = { id: string; mode: string; rect: { l: number; t: number; r: number; b: number } | null; min: { w: number; h: number } };

async function boot(page: Page, vp: { width: number; height: number }, clear = true) {
  await page.addInitScript((c) => { try { if (c && !sessionStorage.getItem('isl72.booted')) { localStorage.clear(); sessionStorage.setItem('isl72.booted', '1'); } localStorage.setItem('driftline.settings.quality', 'low'); } catch { /* ignore */ } }, clear);
  await page.setViewportSize(vp);
  await page.goto(URL); await page.getByText('Skip tutorial').click();
  await page.waitForFunction(() => (window as any).__game);
  await page.evaluate(() => { const a = (window as any).__game.world.arena; a.ambient = false; for (const s of [...a.ships]) if (!s.isPlayer && !s.wing) s.dead = true; });
}
const wins = (page: Page) => page.evaluate(() => (window as any).__hud.windows() as WinInfo[]);
const win = async (page: Page, id = 'contacts') => { const w = (await wins(page)).find(x => x.id === id); expect(w, `window ${id} is open`).toBeTruthy(); return w!; };
const size = (w: WinInfo) => ({ w: w.rect!.r - w.rect!.l, h: w.rect!.b - w.rect!.t });
const openContacts = async (page: Page) => { await page.locator('#k-cont').click(); await expect(page.locator('[data-hud-window="contacts"]')).toBeVisible(); await page.waitForFunction(() => (window as any).__hud.windows().some((w: any) => w.id === 'contacts' && w.rect)); };
const center = async (page: Page, sel: string) => { const b = (await page.locator(sel).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(150);
}
const overlapsFixed = (page: Page, id = 'contacts') => page.evaluate((id) => {
  const w = (window as any).__hud.windows().find((x: any) => x.id === id).rect;
  return ['#lcol', '#radar', '#btns', '#cmb', '#toast'].filter(s => { const e = document.querySelector(s) as HTMLElement | null; if (!e || !e.getClientRects().length) return false; const r = e.getBoundingClientRect(); return w.l < r.right - 0.5 && r.left < w.r - 0.5 && w.t < r.bottom - 0.5 && r.top < w.b - 0.5; });
}, id);
const noHorizontalScroll = (page: Page) => page.evaluate(() => [...document.querySelectorAll('[data-hud-window], [data-hud-window] *')].filter(e => getComputedStyle(e).display !== 'none' && !(e instanceof SVGElement) && (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 0.5).map(e => e.tagName + '.' + e.className));

test.describe('desktop windows', () => {
  test.beforeEach(async ({ page }) => { await boot(page, { width: 1280, height: 720 }); await openContacts(page); });

  test('the window has a title bar, close button, resize grip and a scrolling body; it opens inside the screen', async ({ page }) => {
    const root = page.locator('[data-hud-window="contacts"]');
    await expect(root.locator('.win-title')).toBeVisible(); await expect(root.locator('.win-grip')).toBeVisible(); await expect(root.locator('.win-body')).toBeVisible();
    await expect(root.locator('.win-close')).toHaveAttribute('aria-label', /Close/);
    expect(await root.getAttribute('data-win-mode')).toBe('float');
    const w = await win(page); expect(w.rect!.l).toBeGreaterThanOrEqual(0); expect(w.rect!.r).toBeLessThanOrEqual(1280); expect(w.rect!.b).toBeLessThanOrEqual(720);
    expect(await overlapsFixed(page)).toEqual([]);
    await root.locator('.win-close').click(); await expect(root).toBeHidden();
  });

  test('mouse: dragging the title bar moves the window', async ({ page }) => {
    const before = await win(page), t = await center(page, '[data-hud-window="contacts"] .win-title');
    await drag(page, t, { x: 700, y: 260 });
    const after = await win(page);
    expect(Math.abs(after.rect!.l - (before.rect!.l + (700 - t.x)))).toBeLessThan(3); expect(Math.abs(after.rect!.t - (before.rect!.t + (260 - t.y)))).toBeLessThan(3);
    expect(size(after)).toEqual(size(before));
    expect(await overlapsFixed(page)).toEqual([]);
  });

  test('dragging past the edges clamps to the screen; dragging over a fixed cluster slides around it', async ({ page }) => {
    const t = await center(page, '[data-hud-window="contacts"] .win-title');
    await drag(page, t, { x: 5000 > 1279 ? 1279 : 5000, y: 719 });
    let w = await win(page); expect(w.rect!.r).toBeLessThanOrEqual(1280 - 8 + 0.5); expect(w.rect!.b).toBeLessThanOrEqual(720 - 8 + 0.5);
    expect(await overlapsFixed(page)).toEqual([]);
    const t2 = await center(page, '[data-hud-window="contacts"] .win-title');
    await drag(page, t2, { x: 30, y: 20 }); // onto the status block / menu buttons
    w = await win(page); expect(w.rect!.l).toBeGreaterThanOrEqual(8 - 0.5); expect(w.rect!.t).toBeGreaterThanOrEqual(8 - 0.5);
    expect(await overlapsFixed(page)).toEqual([]);
  });

  test('resize: the grip enlarges the window, never below the content minimum, never past the screen, no horizontal scrolling', async ({ page }) => {
    // The initial size may already be the content minimum, so first make the window clearly larger than it.
    const g0 = await center(page, '[data-hud-window="contacts"] .win-grip');
    await drag(page, g0, { x: g0.x + 120, y: g0.y + 120 });
    const w0 = await win(page);
    expect(size(w0).w).toBeGreaterThan(w0.min.w + 20); expect(size(w0).h).toBeGreaterThan(w0.min.h + 20);
    const g = await center(page, '[data-hud-window="contacts"] .win-grip');
    await drag(page, g, { x: g.x - 900, y: g.y - 900 });
    const small = await win(page);
    expect(size(small).w).toBeGreaterThanOrEqual(small.min.w - 0.5); expect(size(small).h).toBeGreaterThanOrEqual(small.min.h - 0.5);
    expect(Math.abs(size(small).w - small.min.w)).toBeLessThan(1.5); expect(Math.abs(size(small).h - small.min.h)).toBeLessThan(1.5); // pinned at the minimum
    expect(size(small).w).toBeLessThan(size(w0).w);
    expect(await noHorizontalScroll(page)).toEqual([]);
    const g2 = await center(page, '[data-hud-window="contacts"] .win-grip');
    await drag(page, g2, { x: 1279, y: 719 });
    const big = await win(page); expect(big.rect!.r).toBeLessThanOrEqual(1272.5); expect(big.rect!.b).toBeLessThanOrEqual(712.5);
    expect(size(big).w).toBeGreaterThan(size(small).w);
    expect(await overlapsFixed(page)).toEqual([]); expect(await noHorizontalScroll(page)).toEqual([]);
  });

  test('tapping a window brings it to the front', async ({ page }) => {
    await page.evaluate(async () => { const X = await import('/src/sim/game/fleet.ts'); const g = (window as any).__game; g.P().credits = 1e7; for (const c of X.candidates({ id: 'x', faction: 'concord', tech: 3 }, g.P().day, 2)) X.hire(c); });
    await page.locator('#fleet .fl-chip:not(.fl-all)').first().click(); await expect(page.locator('[data-hud-window="fleet"]')).toBeVisible();
    await page.waitForFunction(() => (window as any).__hud.windows().length === 2);
    const front = async () => page.evaluate(() => [...document.querySelectorAll('[data-hud-window][data-front]')].map(e => (e as HTMLElement).dataset.hudWindow));
    expect(await front()).toEqual(['fleet']);
    await page.locator('[data-hud-window="contacts"] .win-title').click({ position: { x: 20, y: 10 } });
    await page.waitForFunction(() => document.querySelector('[data-hud-window="contacts"][data-front]') !== null);
    expect(await front()).toEqual(['contacts']);
    const w = await wins(page);
    for (const a of w) for (const b of w) if (a.id < b.id) expect(a.rect!.r <= b.rect!.l + 0.5 || b.rect!.r <= a.rect!.l + 0.5 || a.rect!.b <= b.rect!.t + 0.5 || b.rect!.b <= a.rect!.t + 0.5, `${a.id} and ${b.id} overlap`).toBe(true);
  });

  test('the position and size persist per orientation in local settings (not the save file) and survive a reload; Reset HUD layout restores the default', async ({ page }) => {
    const def = await win(page);
    const t = await center(page, '[data-hud-window="contacts"] .win-title'); await drag(page, t, { x: 760, y: 300 });
    const g = await center(page, '[data-hud-window="contacts"] .win-grip'); await drag(page, g, { x: g.x + 60, y: g.y + 40 });
    const moved = await win(page); expect(moved.rect!.l).not.toBe(def.rect!.l);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('driftline.settings.hudLayout') || 'null'));
    expect(stored?.landscape?.contacts).toBeTruthy(); expect(stored?.portrait?.contacts).toBeUndefined();
    const saveKeys = await page.evaluate(() => Object.keys(localStorage).filter(k => /save/i.test(k)).map(k => localStorage.getItem(k) || ''));
    for (const s of saveKeys) expect(s).not.toContain('hudLayout');
    await page.reload(); await page.getByText('Continue').click();
    await page.waitForFunction(() => (window as any).__game); await openContacts(page);
    const again = await win(page);
    for (const k of ['l', 't', 'r', 'b'] as const) expect(Math.abs(again.rect![k] - moved.rect![k])).toBeLessThan(2);
    // a different screen size re-clamps the stored fractions into the new viewport
    await page.setViewportSize({ width: 900, height: 600 }); await page.waitForTimeout(400);
    const small = await win(page); expect(small.rect!.r).toBeLessThanOrEqual(900); expect(small.rect!.b).toBeLessThanOrEqual(600); expect(await overlapsFixed(page)).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(400);
    // Settings > Reset HUD layout
    await page.keyboard.press('Escape'); await expect(page.locator('#overlay.open')).toBeVisible();
    const tabs = page.locator('#overlay .tabs button');
    for (let i = (await tabs.count()) - 1; i >= 0 && !(await page.locator('#overlay [data-a="resethud"]').count()); i--) await tabs.nth(i).click();
    await expect(page.locator('#overlay [data-a="resethud"]')).toContainText('Reset HUD layout');
    await page.locator('#overlay [data-a="resethud"]').click();
    expect(await page.evaluate(() => localStorage.getItem('driftline.settings.hudLayout'))).toBeNull();
  });
});

test('touch: dragging a window title with a finger moves the window and does not steer the ship', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true, isMobile: false });
  const page = await ctx.newPage();
  try {
    await boot(page, { width: 1280, height: 720 }); await openContacts(page);
    const cdp = await ctx.newCDPSession(page);
    const before = await win(page), t = await center(page, '[data-hud-window="contacts"] .win-title');
    const touch = (type: string, x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touch('touchStart', t.x, t.y);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', t.x + i * 40, t.y + i * 20); await page.waitForTimeout(16); }
    const steering = await page.evaluate(() => ({ jmag: (window as any).__game.world.input.jmag, stick: getComputedStyle(document.getElementById('stick')!).display }));
    await touch('touchEnd', 0, 0); await page.waitForTimeout(200);
    const after = await win(page);
    expect(after.rect!.l - before.rect!.l).toBeGreaterThan(100); expect(after.rect!.t - before.rect!.t).toBeGreaterThan(50);
    expect(steering.jmag).toBe(0); expect(steering.stick).toBe('none');
    expect(await overlapsFixed(page)).toEqual([]);
    // resize with the finger too
    const g = await center(page, '[data-hud-window="contacts"] .win-grip');
    await touch('touchStart', g.x, g.y); for (let i = 1; i <= 6; i++) { await touch('touchMove', g.x - i * 80, g.y - i * 80); await page.waitForTimeout(16); } await touch('touchEnd', 0, 0); await page.waitForTimeout(200);
    const small = await win(page); expect(Math.abs(size(small).w - small.min.w)).toBeLessThan(1.5);
  } finally { await ctx.close(); }
});

test.describe('phone: windows dock as sheets (ISL-143)', () => {
  test('portrait 390x844: a bottom sheet from half the screen, dragged by its title between half and the free height; one panel at a time', async ({ page }) => {
    await boot(page, { width: 390, height: 844 }); await openContacts(page);
    const root = page.locator('[data-hud-window="contacts"]');
    expect(await root.getAttribute('data-win-mode')).toBe('sheet');
    const w0 = await win(page); expect(size(w0).w).toBeCloseTo(390 - 16, 0); expect(size(w0).h).toBeGreaterThanOrEqual(844 * 0.5 - 1); expect(await overlapsFixed(page)).toEqual([]);
    // drag the title up: the sheet grows upward (bottom edge stays), and its width and left edge stay
    const t = await center(page, '[data-hud-window="contacts"] .win-title'); await drag(page, t, { x: t.x + 50, y: t.y - 120 });
    const w1 = await win(page); expect(Math.abs(w1.rect!.l - w0.rect!.l)).toBeLessThan(1); expect(Math.abs(w1.rect!.b - w0.rect!.b)).toBeLessThan(1);
    expect(size(w1).h).toBeGreaterThan(size(w0).h + 40); expect(size(w1).w).toBeCloseTo(size(w0).w, 0);
    // drag far down: never below half the screen
    const t2 = await center(page, '[data-hud-window="contacts"] .win-title'); await drag(page, t2, { x: t2.x, y: t2.y + 700 });
    const w2 = await win(page); expect(size(w2).h).toBeGreaterThanOrEqual(844 * 0.5 - 1); expect(size(w2).h).toBeLessThan(size(w1).h);
    // drag far up: never taller than the free area under the status block
    const t3 = await center(page, '[data-hud-window="contacts"] .win-title'); await drag(page, t3, { x: t3.x, y: 0 });
    const w3 = await win(page); expect(size(w3).h).toBeGreaterThan(size(w1).h); expect(await overlapsFixed(page)).toEqual([]); expect(await noHorizontalScroll(page)).toEqual([]);
    // one panel at a time: opening the context menu closes the sheet
    await page.locator('#menu-btn').click(); await expect(page.locator('#menu.open')).toHaveCount(1); await expect(root).toBeHidden();
    // and the dock: with a panel open the rails collapse into one button; tapping it closes the panel and brings the rails back
    await openContacts(page); await expect(page.locator('#menu.open')).toHaveCount(0);
    await expect(page.locator('#k-dock')).toBeVisible(); await expect(page.locator('#k-fire')).toBeHidden();
    const d = (await page.locator('#k-dock').boundingBox())!; expect(Math.min(d.width, d.height)).toBeGreaterThanOrEqual(44);
    await page.locator('#k-dock').click(); await expect(root).toBeHidden(); await expect(page.locator('#k-fire')).toBeVisible(); await expect(page.locator('#k-dock')).toBeHidden();
  });
  test('landscape 844x390: a side sheet on the right, fixed width, no drag; the game keeps well over a third of the screen', async ({ page }) => {
    await boot(page, { width: 844, height: 390 }); await openContacts(page);
    const root = page.locator('[data-hud-window="contacts"]');
    expect(await root.getAttribute('data-win-mode')).toBe('side');
    const w0 = await win(page); expect(size(w0).w).toBeLessThanOrEqual(844 * 0.5); expect(w0.rect!.r).toBeGreaterThan(844 - 16); expect(size(w0).h).toBeGreaterThan(390 - 24);
    const t = await center(page, '[data-hud-window="contacts"] .win-title'); await drag(page, t, { x: t.x - 200, y: t.y + 50 });
    const w1 = await win(page); expect(w1.rect).toEqual(w0.rect);
    expect(await overlapsFixed(page)).toEqual([]); expect(await noHorizontalScroll(page)).toEqual([]);
    await expect(page.locator('#radar')).toBeHidden(); await expect(page.locator('#k-dock')).toBeVisible();
    const dock = (await page.locator('#k-dock').boundingBox())!; expect(dock.x + dock.width).toBeLessThan(w0.rect!.l);
  });
  test('touch on the sheet title does not steer the ship', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    try {
      await boot(page, { width: 390, height: 844 }); await openContacts(page);
      const cdp = await ctx.newCDPSession(page), t = await center(page, '[data-hud-window="contacts"] .win-title');
      const touch = (type: string, x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      await touch('touchStart', t.x, t.y); for (let i = 1; i <= 6; i++) { await touch('touchMove', t.x + i * 15, t.y + i * 25); await page.waitForTimeout(16); }
      const s = await page.evaluate(() => ({ jmag: (window as any).__game.world.input.jmag, stick: getComputedStyle(document.getElementById('stick')!).display }));
      await touch('touchEnd', 0, 0); expect(s.jmag).toBe(0); expect(s.stick).toBe('none');
    } finally { await ctx.close(); }
  });
});
