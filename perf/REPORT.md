# M0 device baseline (ISL-19, design §11.1)

**This is Chromium emulation, not a real-device result.** No physical iPhone or Android device was available, and WebKit cannot run on this runner (about 46 system libraries missing, no root). iOS Safari was **not measured**.

| | iphone-se2 profile | android-mid profile |
|---|---|---|
| Engine | Headless Chromium (Blink), iPhone UA string | Headless Chromium, Android UA string |
| Viewport / DPR | 375x667 @2x | 412x915 @2.625x |
| CPU throttle (CDP) | 6x | 4x |
| GL | ANGLE/SwiftShader (software) | same |

Because GL is software, **absolute FPS is far below what a phone GPU would give and is only useful as a regression reference**. CPU ms/frame (JS update plus render submit, throttled) is the more portable number. Real-device FPS, GPU memory, thermal and battery behaviour are **not measured**.

**Session length actually measured:** 30 minutes per profile, run as 4 foreground chunks (8, 8, 8 and 6 min). Each chunk is a fresh page and a fresh game with its own `.summary.json`. Heap and GPU-count trends are therefore per chunk (6 to 8 min), not one continuous 30-minute trend. A first attempt as one 30-minute background job died at t≈800 s. The Playwright browser cache in `/tmp` and its shared libs had been cleaned, and the harness logged errors silently. The harness now exits non-zero and writes a partial summary when the browser dies.

Scripted bot, repeating each 5 min: 30 s autopilot transit, 180 s battle (about 10 pirates plus 10 patrol ships, topped up), then a system jump. Harness: `perf/baseline.mjs`, wrapper `perf/run-chunk.sh`. Raw per-second samples and summaries are in `perf/results/`.

## Results (mean across the 4 chunks; fps = mean / worst second, cpu = ms per frame)

| Phase | android-mid fps | android-mid cpu | iphone-se2 fps | iphone-se2 cpu |
|---|---|---|---|---|
| transit | 16.1 / 5.2 | 5.3 | 20.9 / 7.9 | 6.5 |
| battle (24 to 32 live ships) | 17 to 26 / 5.2 | 6.3 to 7.2 | 26 to 29 / 7.9 | 8.8 to 10.3 |
| jump | 12.2 | 3.2 | 17.2 | 4.5 |
| overall | 15.6 to 21.0 | | 23.8 to 25.0 | |

The android-mid worst second was 5.2 to 6.2 fps, and the iphone-se2 worst was 7.9 to 9.3 fps. Battle is the most CPU-expensive phase. The per-frame cost grows with ship count.

**JS heap:** the median is 12.3 to 15.4 MB and the max 20.7 to 27.9 MB. After forced GC it reads 6.9 to 9.8 MB at 1, 180 and 360 s. It is flat, with no growth trend within a chunk.

**GPU resources (three.js counts):**
- Geometries rise with live ships. They reached 148 to 205 at the battle peak and fall back after a jump.
- Textures stay at 3 to 4.
- Programs stay at 8. After a system jump the counts were 14 geometries, 1 texture and 6 programs, identical in all 8 chunks.
- Estimated GPU memory: about 4 MB of geometry and textures, plus a drawing buffer of 51.8 MB (android-mid) or 34.3 MB (iphone-se2) at 4x MSAA.
- The estimate is analytic. It is not a driver measurement.

## M0-A / M0-B fixes in a played session (all 8 chunks)

- Pilot name `<img src=x onerror=...>`: rendered as text (`xssFired=false`, no injected `<img>` in the HUD). **Holds.**
- Death-window save: after the player ship was destroyed and the death window passed, the disk save held `hull=90` (full, v2). After reload and Continue, `hull=90/90`. The player is not restored dead or at 0 hull. **Holds.**
- Per-frame HUD rebuild: 0 HUD element-node add/remove over the session. **Holds.**
- Resource disposal: geometry, texture and program counts return to the same values after every jump, and nothing grows across a chunk. **Holds** for the 6 to 8 min chunks. Growth beyond 8 min is not verified, because chunks are not continuous.
- Page and console errors: 0 in every chunk.

## Verification run
- `npm run build`: passes. `npx vitest run`: 2 files, 44 tests pass.
- Playwright e2e specs were not re-run in this task.

## Limits
- iOS Safari not measured. No real GPU, thermal or battery data.
- The bot auto-heals the player (6 to 14 revives per chunk) to keep battles going. It does not test survivability.
- SwiftShader makes fps unrepresentative of real hardware. Re-run on real devices before using these as hard budgets.
