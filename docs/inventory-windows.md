# Inventory windows (ISL-149, Addendum E7)

Every container opens as its own window and stacks are dragged between them.

- **Rules live in `src/sim/game/containers.ts`.** Container ids: `hold`, `fit`, `store|<site>`, `lot|<site>|<lot>`, `ship|<ownedShip>`, `wreck|<wreck>`. `moveItem` / `moveItems` check capacity (hold and ship holds in tonnes, storage and lots in m³), location (docked at that station, the ship parked there, the wreck in reach) and kind (modules never ride in a hold; a stack goes into a lot whole). A drop that does not fully fit is refused and nothing changes. The UI only forwards drops.
- **Lots** are placements inside storage (`StationStore.place`, already in the save), so no save-format change. A lot holds what fits its own m³.
- **Wrecks** hold 1–2 kinds of scrap (a function of the wreck id), taken once; loot goes to the hold only, and only within 500 gu in flight.
- **Windows** (`src/ui/invWindows.ts`) use the PR #27 window manager: move, resize (min size from content), dock left or right, layout remembered per orientation. On phones one swap sheet has two panes, each with a container picker.
- **Drag**: pointer events. Mouse drags the row; touch drags from the grip (the rest of the row scrolls). The "Move" box in a pane's footer splits: type an amount and drag one stack. Multi-select with ctrl/shift-click or Space; drag any selected row to move all.
- **Keyboard**: arrows, Home/End, Space (toggle), Shift+arrows (range), Ctrl+A, Enter or M (move to the other window), Esc (clear selection or cancel a drag). `I` opens and closes the hold.
- **Views**: list or icon, sort by name, volume or amount, filter by type, search.
