import { it } from 'vitest';
import { galaxy, allSites, systemDetail } from '../../src/sim/game/galaxy';
import { setFormed } from '../../src/sim/game/formation';
(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
it('home', () => {
  for (const f of [false, true]) {
    setFormed(f); const home = galaxy().find(s => s.capital && s.faction === 'concord')!;
    const d = systemDetail(home.id);
    console.log('formed', f, 'home', home.id, (d as any).star?.cls ?? JSON.stringify((d as any).star ?? '').slice(0, 80), 'bodies', d.bodies.length);
    for (const s of allSites(home.id).filter(s => s.services.includes('market'))) console.log('  ', s.kind, s.name, s.tech, s.services.join(','));
  }
});
