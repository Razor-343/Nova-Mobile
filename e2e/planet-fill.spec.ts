// ISL-76 (owner report: black flicker when a planet or station fills the screen). Two defects sat behind it:
//  1. The planet surface and atmosphere shaders took pow() of (1 - dot(N, V)); where N and V are parallel (the middle of the disc) the
//     dot of two unit vectors rounds above 1.0, the base goes negative and GPUs return NaN. One NaN texel spreads through the bloom's
//     mip chain and blacks out the frame, so the screen flickered black whenever the disc centre was on screen. Software GL (this
//     runner) returns a finite pow() for a negative base and flushes NaN * 0 to 0, so it never showed the symptom; the fix is at the
//     source (tests/render/shaderHygiene.test.ts) and the bloom input is clamped as a backstop. This spec guards the parts a browser
//     check can see: the frame with a planet filling a phone's portrait screen stays lit on every tier, and the scene render has no
//     NaN or infinite texel.
//  2. On Medium the composer's last pass (chromatic aberration, disabled except during a hit pulse) owned "render to screen", so the
//     composed frame never reached the canvas and the 3D view froze. The pass that renders to screen must always be enabled.
import { test, expect, Page } from '@playwright/test';

const URL = 'http://localhost:5191/?debug';
const PORTRAIT = { width: 390, height: 844 };

async function boot(page: Page, quality: 'low' | 'medium' | 'high') {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize(PORTRAIT);
  await page.goto(URL);
  await page.evaluate(q => { localStorage.clear(); localStorage.setItem('driftline.settings.quality', q); }, quality);
  await page.reload();
  await page.getByText('Skip tutorial').click();
  await page.waitForFunction(() => (window as any).__game, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  return errors;
}

/** Mean luminance (0..255) of a screenshot and the fraction of near-black pixels, measured in the page. */
async function frameStats(page: Page): Promise<{ mean: number; dark: number }> {
  const png = await page.screenshot();
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0, dark = 0;
    for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; s += l; if (l < 4) dark++; }
    return { mean: s / (d.length / 4), dark: dark / (d.length / 4) };
  }, png.toString('base64'));
}

/** Park the player on the limb of the largest planet with air, zoomed fully in, so the lean camera fills the portrait view with the disc. */
const fillWithPlanet = (page: Page) => page.evaluate(() => {
  const w = (window as any).__game.world, pl = w.player;
  w.ships.filter((s: any) => !s.isPlayer).forEach((s: any) => { s.dead = true; });
  const ps = w.det.bodies.filter((b: any) => b.kind === 'planet').sort((a: any, b: any) => b.radius - a.radius);
  const b = ps.find((b: any) => b.sub !== 'barren') || ps[0];
  pl.x = b.x - b.radius - 40; pl.z = b.z; pl.vx = 0; pl.vz = 0; pl.rot = Math.PI / 2;
  w.camH = 70;
  return { sub: b.sub, radius: b.radius };
});

for (const tier of ['medium', 'high', 'low'] as const) {
  test(`a planet filling the portrait screen stays lit, with no NaN in the scene render (${tier})`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors = await boot(page, tier);
    const planet = await fillWithPlanet(page);
    await page.waitForTimeout(3000); // the lean camera eases in over ~2 s
    const frames: { mean: number; dark: number }[] = [];
    for (let i = 0; i < 10; i++) { await page.waitForTimeout(80); frames.push(await frameStats(page)); }
    const cam = await page.evaluate(() => { const w = (window as any).__game.world; return { camHNow: Math.round(w.camHNow) }; });
    console.log(tier, JSON.stringify(planet), JSON.stringify(cam), 'frame means', frames.map(f => Math.round(f.mean)).join(','), 'dark', frames.map(f => f.dark.toFixed(2)).join(','));
    for (const f of frames) {
      expect(f.dark, 'a black frame').toBeLessThan(0.9);
      expect(f.mean, 'the planet is not reaching the canvas').toBeGreaterThan(20);
    }
    // The scene as rendered (before post), into a float target: no NaN or infinite texel anywhere, over a few frames of motion.
    const scan = await page.evaluate(() => (async () => {
      const T = await import(/* @vite-ignore */ '/node_modules/three/build/three.module.js');
      const w = (window as any).__game.world, r = w.renderer, size = r.getSize(new T.Vector2()), pr = r.getPixelRatio();
      const W = Math.floor(size.x * pr), H = Math.floor(size.y * pr);
      const rt = new T.WebGLRenderTarget(W, H, { type: T.FloatType, depthBuffer: true });
      let nan = 0, inf = 0, total = 0;
      for (let f = 0; f < 4; f++) {
        w.render(0.016);
        r.setRenderTarget(rt); r.render(w.scene, w.camera); r.setRenderTarget(null);
        const buf = new Float32Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, buf);
        for (let i = 0; i < buf.length; i++) { if (buf[i] !== buf[i]) nan++; else if (!isFinite(buf[i])) inf++; }
        total += buf.length;
      }
      rt.dispose();
      return { nan, inf, total };
    })());
    console.log(tier, 'scene scan', JSON.stringify(scan));
    expect(scan.total).toBeGreaterThan(0);
    expect(scan.nan).toBe(0); expect(scan.inf).toBe(0);
    expect(errors).toEqual([]);
  });
}

test('post stack: the pass that renders to screen is always enabled, and the bloom input is NaN-guarded (medium, high)', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const tier of ['medium', 'high'] as const) {
    const context = await browser.newContext(); // fresh storage: New game on an existing save raises a confirm dialog
    const page = await context.newPage();
    const errors = await boot(page, tier);
    const info = await page.evaluate(() => {
      const c = (window as any).__game.world.post.composer;
      const passes = c.passes.map((p: any) => ({ name: p.name, enabled: p.enabled, toScreen: p.renderToScreen, effects: (p.effects ?? []).map((e: any) => e.name) }));
      const bloom = c.passes.flatMap((p: any) => p.effects ?? []).find((e: any) => e.name === 'BloomEffect');
      return { passes, guarded: !!bloom && bloom.luminanceMaterial.fragmentShader.includes('texel=min(max(texel,vec4(0.0)),vec4(65504.0));') };
    });
    console.log(tier, JSON.stringify(info));
    const toScreen = info.passes.filter((p: any) => p.toScreen);
    expect(toScreen.length).toBe(1);
    expect(toScreen[0].enabled, 'the pass that renders to screen is disabled: nothing reaches the canvas').toBe(true);
    expect(toScreen[0].effects).toContain(tier === 'high' ? 'SMAAEffect' : 'BloomEffect');
    expect(info.guarded).toBe(true);
    // The scene must actually reach the canvas while idle (no hit pulse): the start position has a station and ships in view.
    await page.waitForTimeout(600);
    const idle = await frameStats(page);
    console.log(tier, 'idle frame', JSON.stringify(idle));
    expect(idle.mean).toBeGreaterThan(12);
    expect(errors).toEqual([]);
    await context.close();
  }
});
