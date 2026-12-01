# HUD layout system (ISL-72)

No HUD element may overlap another. `src/ui/layout/` places everything; `manager.ts` is the DOM side, the rest is pure and unit tested (`tests/ui/layout`).

## How an element joins
In `initHudLayout` (src/ui/hud.ts):
- `registerFixed(el, id, region)`: a cluster anchored to a screen corner by CSS (status, radar, flight/fire cluster). Its measured rect is reserved; nothing is placed over it.
- `registerFloat(el, id, region, anchor, opts)`: the layout places it in the free gap nearest `anchor` (`tl|tr|bl|br|tc|bc`). Options: `widths` (widths to try, widest first), `below` (prefer the spot under a fixed element), `elastic` (an inner element that may shrink so a window can have the room; it grows back into leftover space), `box` (fixed-size lane).
- `registerFloatWhenPresent(domId, ...)`: same, for elements created later (tutorial coach).
- `registerWindow({...})`: movable, resizable window (title bar = drag handle, `.win-grip`, `.win-close`, scrolling `.win-body`). The caller owns open/closed (hidden / display:none = closed).
Every registered element gets `data-hud` and `data-hud-region`; windows also `data-hud-window`, `data-win-mode` (`float`|`sheet`).
Placement priority is registration order (floats), then windows (front-most first), then elastic floats grow into what is left.

## Rules
- Windows: min width = widest row (min-content, never below a floor), min height = title + strip + 2 rows. Clamped to the screen (safe-area insets + 8px margin) and the free area; a window dropped on a cluster slides to the nearest free spot. Windows never overlap each other.
- Phones (portrait or < 600 css px): windows dock as full-width sheets in the free area; height-resizable only; no drag.
- Vertical scroll only inside windows (`overflow-x:hidden`).
- Toasts: own lane at the bottom centre; one row always reserved, grows upward into free space, oldest dropped when full.
- ISL-71 combat elements: the compact in-combat zoom/FACE buttons are ordinary buttons inside the registered `buttons` cluster, so the cluster's measured rect already covers them. The player reticle and target bracket are world-anchored (they follow the ship and the target), so they cannot be placed; they are registered with `registerObstacle`: every layout pass re-measures their rects (snapped outward to a 32 px grid so a moving bracket does not re-lay the HUD every pixel) and reserves them, so windows, floaters and the toast lane are placed around them. They stay out of `hudBlocks`, so the combat camera does not frame around its own reticle. The reservation is soft: if it would squeeze an element out altogether on a small screen, the pass ignores it. They are also in the overlap audit (`#rt-ring`, `#bracket` in `HUD_SELECTORS`), run at all four viewports in the `combat` and `combat-panels-toasts` states.
- The ping ripple is a screen-sized layer animated with a CSS property (`--pr`), never a scaled box, so it cannot extend past the viewport (that made `#hud` scroll sideways on slow frames; regression state `ping-ripple-midflight`).
- Edge markers (off-screen contacts, targets) avoid `hudBlocks()` and fan out along the edge.
- Persistence: `localStorage['driftline.settings.hudLayout']`, fractions of the viewport per orientation. Not the save file. Ship menu > System > "Reset HUD layout" clears it.
- Out of scope: full-screen modal screens (docked station, maps, ship menu) cover the HUD and are not windows; their tab strips wrap instead of scrolling. In-world labels/markers anchored to on-screen positions may sit under the HUD.
