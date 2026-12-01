// Which in-system layout the running game uses (ISL-63, AC7). New games fly the real layout (systemGen.ts via realSites.ts);
// a save without `layout` is a game started before the switch-over and keeps the legacy layout (galaxy.ts generateDetail,
// pinned by digest), so its site, body and mission references never move. World data, not pilot data: it is set once per
// game and read by galaxy.ts, the arena and the HUD.
export type Layout = 'legacy' | 'real';

let mode: Layout = 'legacy';
const listeners: ((l: Layout, prev: Layout) => void)[] = [];

export const layout = (): Layout => mode;
export const isReal = (): boolean => mode === 'real';

/** Switches the layout. Listeners swap their per-layout caches (galaxy.ts), so a save validated under the other layout
 *  (migrate.ts withPlayer) and switched back hands the running arena the very same detail objects. */
export function setLayout(l: Layout): void {
  if (l === mode) return;
  const prev = mode; mode = l;
  for (const f of listeners) f(l, prev);
}
export function onLayoutChange(f: (l: Layout, prev: Layout) => void): void { listeners.push(f); }

/** The layout a save payload asks for: anything but 'real' is legacy. */
export const layoutOf = (o: { layout?: unknown } | null | undefined): Layout => (o?.layout === 'real' ? 'real' : 'legacy');
