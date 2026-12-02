// Evidence screenshots (ISL-146): a capture kept for the PR record, not an assertion, so it must not take a functional test down.
//
// On the CI runner (headless Chromium on SwiftShader) `page.screenshot` can stall on the compositor side while the page itself stays
// responsive: campaign-flow at 95116f1 timed out at 30 s on the same capture twice with every assertion green, the renderer loop idle
// behind the overlay and the ARIA snapshot taken afterwards. The game's frame time is JS-side only (performance.now around
// renderer.render), so GPU back-pressure never shows in its stats. This helper therefore:
//   1. settles the canvas first: waits for two presented frames and times them (a slow rAF is the GPU back-pressure signal);
//   2. logs the renderer's counts (draw calls, triangles, geometries, textures, programs) beside that timing, so a slow capture is
//      explained in the job log instead of being a bare timeout;
//   3. captures with the overlay's backdrop blur off (one compositor pass fewer over the WebGL canvas) and a bounded timeout;
//   4. on a timeout, logs and annotates the miss and returns false instead of throwing. The caller's assertions stay strict.
import type { Page, TestInfo } from '@playwright/test';

export interface EvidenceDiag { rafMs: number; calls?: number; triangles?: number; frameMs?: number; geometries?: number; textures?: number; programs?: number; paused?: boolean }

/** Two presented frames, timed, plus the renderer's counts. Bounded inside the page: a wedged compositor answers with rafMs -1. */
export async function settleFrames(page: Page, boundMs = 10_000): Promise<EvidenceDiag> {
  return page.evaluate(async (bound) => {
    const t0 = performance.now();
    const rafMs = await Promise.race([
      new Promise<number>(res => requestAnimationFrame(() => requestAnimationFrame(() => res(performance.now() - t0)))),
      new Promise<number>(res => setTimeout(() => res(-1), bound)),
    ]);
    const d: EvidenceDiag = { rafMs: Math.round(rafMs * 10) / 10 };
    try {
      const w = (window as any).__game?.world; if (!w) return d;
      const s = w.stats ?? {}, c = typeof w.gpuCounts === 'function' ? w.gpuCounts() : {};
      Object.assign(d, { calls: s.calls, triangles: s.triangles, frameMs: Math.round((s.frameMs ?? 0) * 10) / 10, geometries: c.geometries, textures: c.textures, programs: c.programs, paused: !!w.paused });
    } catch { /* stats are a bonus */ }
    return d;
  }, boundMs);
}

/** Saves `${name}.png` under the test's output dir. Returns false (logged, annotated) when the capture itself times out. */
export async function evidence(page: Page, info: TestInfo, name: string, timeout = 15_000): Promise<boolean> {
  const diag = await settleFrames(page);
  const t0 = Date.now();
  try {
    await page.screenshot({ path: info.outputPath(`${name}.png`), timeout, style: '#overlay { backdrop-filter: none !important; }' });
    console.log(`EVIDENCE ${name} ok ${Date.now() - t0} ms ${JSON.stringify(diag)}`);
    return true;
  } catch (e) {
    const msg = `EVIDENCE ${name} not captured after ${Date.now() - t0} ms: ${String(e).split('\n')[0]} ${JSON.stringify(diag)}`;
    console.log(msg); info.annotations.push({ type: 'evidence-screenshot', description: msg });
    return false;
  }
}
