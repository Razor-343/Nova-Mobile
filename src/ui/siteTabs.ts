// Which tabs the station screen offers a site (extracted from ui/panels.ts siteScreen so the interiors, ISL-186, ask the same question the screen does).
// Pure: services and ownership in, ordered tab ids out.
import type { PanelTab } from '../interior/rooms';

/** `mine`: the player's own station or outpost (ISL-27), which adds the base tab, storage and (stations) a contract board. */
export function siteTabs(services: readonly string[], mine: 'station' | 'outpost' | null = null): PanelTab[] {
  const has = (x: string) => services.includes(x);
  const tabs: PanelTab[] = ['overview', ...(['market', 'outfit', 'shipyard', 'missions', 'bar', 'explore'] as const).filter(t => has(t) || (t === 'market' && has('black')))];
  if (services.some(x => ['repair', 'fuel', 'carto', 'refine', 'drill'].includes(x))) tabs.splice(1, 0, 'services');
  if (services.some(x => ['market', 'outfit', 'shipyard', 'bar', 'repair'].includes(x))) tabs.push('storage'); // ISL-55: storage, parked ships
  if (has('bar')) tabs.push('crew');                                                                           // ISL-55: crew and fleet roles
  if (mine) {
    tabs.splice(1, 0, 'base'); if (!tabs.includes('storage')) tabs.push('storage');
    if (mine === 'station' && !tabs.includes('missions')) tabs.push('missions');                                 // ISL-186: your own station keeps a contract board
  }
  return tabs;
}
