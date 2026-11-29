// M0 device baseline soak (ISL-19, design §11.1).
//   node perf/baseline.mjs --profile iphone-se2 --minutes 30 --out perf/results
// Drives a scripted "played session" in headless Chromium with device emulation, samples frame rate, JS heap and GPU
// resource counts once a second, and writes <out>/<profile>.jsonl plus <out>/<profile>.summary.json.
// It is an EMULATION: Chromium (Blink) on software WebGL (SwiftShader) with CPU throttling. It is not iOS Safari and not a phone GPU.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const PROFILES = {
  // viewport/DPR from the devices; cpu = CDP CPU throttling multiplier standing in for a slower SoC.
  'iphone-se2': { w: 375, h: 667, dpr: 2, cpu: 6, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  'android-mid': { w: 412, h: 915, dpr: 2.625, cpu: 4, ua: 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' },
  'desktop': { w: 1280, h: 720, dpr: 1, cpu: 1, ua: undefined },
};
const profile = arg('profile', 'android-mid'); const P = PROFILES[profile];
const minutes = Number(arg('minutes', '30')); const out = arg('out', 'perf/results'); const port = Number(arg('port', '5291'));
mkdirSync(out, { recursive: true });
const tag = arg('tag', profile); const jsonl = `${out}/${tag}.jsonl`; writeFileSync(jsonl, '');

const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
const url = `http://localhost:${port}/?debug`;
for (let i = 0; i < 60; i++) { try { if ((await fetch(url)).ok) break; } catch { } await new Promise(r => setTimeout(r, 500)); }

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const ctx = await browser.newContext({ viewport: { width: P.w, height: P.h }, deviceScaleFactor: P.dpr, isMobile: P.w < 800, hasTouch: P.w < 800, userAgent: P.ua });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e)); page.on('console', m => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });
const log = o => appendFileSync(jsonl, JSON.stringify(o) + '\n');

await page.goto(url);
// Markup in the pilot name must be rendered as text (M0-A fix 'raw-HTML pilot name').
await page.fill('#pname', '<img src=x onerror=window.__xss=1>Pilot');
await page.getByText('New game').click();
await page.waitForFunction(() => window.__game);

// ---- in-page instrumentation and bot ----
await page.evaluate(() => {
  const g = window.__game, w = g.world, S = (window.__s = { frames: [], cpu: [], phase: 'init', revives: 0, kills0: g.P().kills, hudMut: 0, loads: [], battle: 0, maxShips: 0 });
  const upd = w.update.bind(w), ren = w.render.bind(w); let acc = 0;
  w.update = dt => { const t = performance.now(); upd(dt); acc += performance.now() - t; };
  w.render = dt => { const t = performance.now(); ren(dt); acc += performance.now() - t; S.cpu.push(acc); acc = 0; };
  let last = performance.now();
  const tick = now => { S.frames.push(now - last); last = now; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  new MutationObserver(m => { for (const r of m) if (r.type === 'childList') S.hudMut += [...r.addedNodes, ...r.removedNodes].filter(n => n.nodeType === 1).length; })
    .observe(document.getElementById('hud'), { childList: true, subtree: true });
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const t0 = performance.now(); let spawned = false, jumped = false, navSet = false;
  setInterval(() => {
    const P = g.P(), p = w.player, t = (performance.now() - t0) / 1000, c = t % 300, cyc = Math.floor(t / 300);
    if (p.hull < p.st.hullMax * 0.8) { p.hull = p.st.hullMax; p.shield = p.st.shieldMax; S.revives++; }
    if (p.shield < p.st.shieldMax * 0.3) p.shield = p.st.shieldMax; if (P.fuel < w.jumpCost() * 2) P.fuel = p.st.fuelMax;
    S.maxShips = Math.max(S.maxShips, w.ships.length);
    const inp = w.input;
    if (c < 30) { // transit under autopilot
      S.phase = 'transit'; spawned = jumped = false;
      if (!navSet) { const bs = w.det.bodies.filter(b => b.kind === 'station' || b.kind === 'planet'); w.nav = bs[(cyc * 3 + 1) % bs.length] || bs[0]; w.autopilot = true; navSet = true; }
      inp.fire = inp.left = inp.right = inp.up = false;
    } else if (c < 210) { // 20-ship battle: 10 pirates (hostile to the player) + 10 patrol ships, player fights
      S.phase = 'battle'; navSet = false; w.autopilot = false;
      if (!spawned) { spawned = true; w.cruise = false; p.cruiseF = 0; p.vx = p.vz = 0; }
      // Keep the fight at 20 hostile-vs-patrol ships (10 pirates + 10 patrols) by topping up as ships die or leave.
      const live = r => w.ships.filter(s => !s.dead && s.ai && s.ai.role === r).length;
      for (let n = live('pirate'); n < 10; n++) { const a = Math.random() * 6.28, r = 500 + Math.random() * 400; w.spawn('pirate', 'redwake', p.x + Math.cos(a) * r, p.z + Math.sin(a) * r); S.respawns = (S.respawns || 0) + 1; }
      for (let n = live('patrol'); n < 10; n++) { const a = Math.random() * 6.28, r = 650 + Math.random() * 400; w.spawn('patrol', 'concord', p.x + Math.cos(a) * r, p.z + Math.sin(a) * r); S.respawns = (S.respawns || 0) + 1; }
      S.battle = Math.max(S.battle, w.ships.filter(s => !s.dead).length);
      const tg = w.hostileNear(6000);
      if (tg) {
        const d = wrap(Math.atan2(tg.z - p.z, tg.x - p.x) - p.rot), dist = Math.hypot(tg.x - p.x, tg.z - p.z);
        inp.left = d < -0.08; inp.right = d > 0.08; inp.up = dist > 350; inp.fire = Math.abs(d) < 0.3 && dist < 900; w.target = tg;
      } else { inp.fire = inp.left = inp.right = inp.up = false; }
    } else { // arrival: hop to a neighbouring system through the same load path a jump uses
      S.phase = 'jump'; inp.fire = inp.left = inp.right = inp.up = false;
      if (!jumped) {
        jumped = true; const gal = g.galaxy(), from = P.sys; P.sys = gal[from].links[cyc % gal[from].links.length]; P.pos = null; w.load(P.sys, from);
        setTimeout(() => { const c2 = w.gpuCounts(); S.loads.push({ t: Math.round(t), sys: P.sys, geometries: c2.geometries, textures: c2.textures, programs: c2.programs, disposed: c2.disposed }); }, 4000);
      }
    }
  }, 200);
});

// Rough GPU memory estimate: unique geometry attribute/index bytes + unique texture bytes (+mips) + MSAA drawing buffer.
const gpuEstimate = () => page.evaluate(() => {
  const w = window.__game.world, geos = new Set(), tex = new Set(); let bytes = 0;
  const addTex = t => { if (!t || tex.has(t)) return; tex.add(t); const im = t.image; const wd = im?.width || im?.videoWidth || 0, ht = im?.height || 0; bytes += wd * ht * 4 * (t.generateMipmaps ? 1.33 : 1); };
  w.scene.traverse(o => {
    const g = o.geometry; if (g && !geos.has(g)) { geos.add(g); for (const k in g.attributes) bytes += g.attributes[k].array.byteLength; if (g.index) bytes += g.index.array.byteLength; }
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const k in m) if (m[k] && m[k].isTexture) addTex(m[k]);
  });
  const cv = w.renderer.domElement; const px = cv.width * cv.height; const buf = px * (4 + 4) * 4 + px * 4; // colour+depth at 4x MSAA + resolve
  return { geometryTexMB: +(bytes / 1048576).toFixed(1), drawingBufferMB: +(buf / 1048576).toFixed(1), canvas: [cv.width, cv.height] };
}).catch(() => null);

let closing = false, failure = null; browser.on('disconnected', () => { if (!closing) failure ??= 'browser disconnected'; });
const t0 = Date.now(); let lastN = 0, lastCpuN = 0, nextGc = 0, nextGpu = 0; const gcSamples = [];
while (!failure && (Date.now() - t0) / 1000 < minutes * 60) {
  await new Promise(r => setTimeout(r, 1000));
  const s = await page.evaluate(({ lastN, lastCpuN }) => {
    const S = window.__s, g = window.__game, w = g.world, f = S.frames.slice(lastN), c = S.cpu.slice(lastCpuN);
    const sorted = [...f].sort((a, b) => a - b), pct = q => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0;
    const info = w.renderer.info, c2 = w.gpuCounts(), m = performance.memory;
    return { n: S.frames.length, cn: S.cpu.length, frames: f.length, fps: f.length / (f.reduce((a, b) => a + b, 0) / 1000 || 1), p95ms: pct(0.95), p99ms: pct(0.99), maxms: sorted[sorted.length - 1] || 0,
      cpuMs: c.length ? c.reduce((a, b) => a + b, 0) / c.length : 0, heapMB: m ? m.usedJSHeapSize / 1048576 : 0, heapTotalMB: m ? m.totalJSHeapSize / 1048576 : 0,
      geometries: c2.geometries, textures: c2.textures, programs: c2.programs, calls: info.render.calls, tris: info.render.triangles, ships: w.ships.filter(s => !s.dead).length,
      paused: w.paused, tg: (() => { const t = w.hostileNear(1e5); return t ? Math.round(Math.hypot(t.x - w.player.x, t.z - w.player.z)) : null; })(), inp: [w.input.left, w.input.right, w.input.up, w.input.fire].map(Number).join(''), spd: Math.round(Math.hypot(w.player.vx, w.player.vz)), auto: w.autopilot, hull: Math.round(w.player.hull), px: Math.round(w.player.x), pz: Math.round(w.player.z), phase: S.phase, revives: S.revives, hudMut: S.hudMut, kills: g.P().kills, sys: g.P().sys };
  }, { lastN, lastCpuN }).catch(e => ({ err: String(e) }));
  if (s.err) { failure = s.err; log({ t: Math.round((Date.now() - t0) / 1000), err: s.err }); break; }
  lastN = s.n; lastCpuN = s.cn; const t = Math.round((Date.now() - t0) / 1000);
  log({ t, ...s, n: undefined, cn: undefined });
  if (t >= nextGc) { nextGc = t + 180; await cdp.send('HeapProfiler.collectGarbage'); const h = await cdp.send('Runtime.getHeapUsage'); gcSamples.push({ t, usedMB: +(h.usedSize / 1048576).toFixed(1) }); log({ t, gcHeapMB: gcSamples.at(-1).usedMB }); }
  if (t >= nextGpu) { nextGpu = t + 120; const e = await gpuEstimate(); if (e) log({ t, gpuEst: e }); }
}

// ---- end-of-session checks ----
let end = null, saved = null, afterReload = null;
if (!failure) try {
end = await page.evaluate(() => {
  const S = window.__s, g = window.__game, P = g.P();
  return { xssFired: !!window.__xss, injectedImgInHud: !!document.querySelector('#hud img, #info img'), name: P.name, loads: S.loads, hudElementNodeChurn: S.hudMut, revives: S.revives, maxLiveShips: S.maxShips, battleRespawns: S.respawns, battlePeakShips: S.battle, kills: P.kills, systemsVisited: P.visited.length };
});
// Death-window save (M0-A): destroy the ship, let the death save window pass, check what is on disk, then reload and Continue.
await page.evaluate(() => { const w = window.__game.world; w.input.fire = w.input.up = w.input.left = w.input.right = false; w.damage(w.player, 1e9, null, null); });
await page.waitForTimeout(3000);
saved = await page.evaluate(() => { try { const s = JSON.parse(localStorage.getItem('driftline.save.v1')); return { hull: s.hull, v: s.v }; } catch (e) { return { err: String(e) }; } });
await page.reload(); await page.getByText('Continue').click(); await page.waitForFunction(() => window.__game);
afterReload = await page.evaluate(() => ({ hull: window.__game.P().hull, hullMax: window.__game.world.player.st.hullMax }));
await page.waitForTimeout(1500);
} catch (e) { failure = 'end-of-session checks: ' + e; }

const rows = (await import('node:fs')).readFileSync(jsonl, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(r => r.fps !== undefined);
const stat = (arr, f) => arr.map(f).filter(x => Number.isFinite(x));
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const byPhase = {};
for (const ph of ['transit', 'battle', 'jump']) {
  const r = rows.filter(x => x.phase === ph && x.frames > 0); if (!r.length) continue;
  byPhase[ph] = { seconds: r.length, fpsMean: +mean(stat(r, x => x.fps)).toFixed(1), fpsP5: +q(stat(r, x => x.fps), 0.05).toFixed(1), fpsMin: +Math.min(...stat(r, x => x.fps)).toFixed(1), frameP99ms: +q(stat(r, x => x.p99ms), 0.5).toFixed(1), worstFrameMs: +Math.max(...stat(r, x => x.maxms)).toFixed(0), cpuMsPerFrame: +mean(stat(r, x => x.cpuMs)).toFixed(2), shipsMean: +mean(stat(r, x => x.ships)).toFixed(1), drawCallsMean: +mean(stat(r, x => x.calls)).toFixed(0), trisMean: +mean(stat(r, x => x.tris)).toFixed(0) };
}
const heap = stat(rows, x => x.heapMB), gpu = (await import('node:fs')).readFileSync(jsonl, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(r => r.gpuEst).map(r => r.gpuEst);
const last = rows.at(-1) ?? {}, firstFew = rows.slice(0, 5);
const summary = {
  profile, tag, complete: !failure, failure, emulation: { engine: 'Chromium ' + browser.version(), gl: 'ANGLE/SwiftShader (software)', viewport: [P.w, P.h], dpr: P.dpr, cpuThrottle: P.cpu, ua: P.ua ?? 'default HeadlessChrome' },
  minutes, seconds: rows.length, overall: { fpsMean: +mean(stat(rows, x => x.fps)).toFixed(1), fpsP5: +q(stat(rows, x => x.fps), 0.05).toFixed(1), fpsMin: +Math.min(...stat(rows, x => x.fps)).toFixed(1) }, byPhase,
  jsHeapMB: { min: +Math.min(...heap).toFixed(1), median: +q(heap, 0.5).toFixed(1), p95: +q(heap, 0.95).toFixed(1), max: +Math.max(...heap).toFixed(1) },
  jsHeapAfterGcMB: gcSamples,
  gpuResourceCounts: { first: { geometries: firstFew.at(-1)?.geometries, textures: firstFew.at(-1)?.textures, programs: firstFew.at(-1)?.programs }, last: { geometries: last.geometries, textures: last.textures, programs: last.programs }, maxGeometries: Math.max(...stat(rows, x => x.geometries)), maxTextures: Math.max(...stat(rows, x => x.textures)) },
  gpuMemoryEstimateMB: gpu.length ? { maxGeometryTex: Math.max(...gpu.map(g => g.geometryTexMB)), drawingBuffer: gpu[0].drawingBufferMB, canvas: gpu[0].canvas, note: 'analytic estimate from scene buffers/textures + MSAA drawing buffer; not a driver measurement' } : null,
  end, deathSave: { onDiskAfterDeath: saved, afterReloadContinue: afterReload }, errors,
};
writeFileSync(`${out}/${tag}.summary.json`, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
closing = true; await browser.close().catch(() => {}); vite.kill();
if (failure) console.error('FAILED: ' + failure);
process.exit(failure ? 1 : 0);
