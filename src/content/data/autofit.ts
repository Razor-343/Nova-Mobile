import type { ShipDef } from '../schema';
import { MODULES } from './modules';

/** Fit a hull automatically. Used for stock loadouts and for every NPC. */
export function autoFit(def: ShipDef, tech: number, seed = 1): string[] {
  const out: string[] = [];
  let n = seed >>> 0;
  const rnd = () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
  let power = def.power;
  const tryAdd = (fams: string[], count: number, opts: { cheap?: boolean } = {}) => {
    for (let i = 0; i < count; i++) {
      const f = fams[Math.floor(rnd() * fams.length)];
      const maxSize = opts.cheap ? Math.max(1, def.size - 1) : def.size;
      const cands = MODULES.filter(m => m.fam === f && m.size <= maxSize && m.tech <= tech + 1).sort((a, b) => b.size - a.size);
      const pick = cands.find(m => power + m.power >= 0);
      if (pick) { out.push(pick.id); power += pick.power; }
    }
  };
  // Reactors first so everything else has power to draw on.
  const coreReactors = Math.max(1, Math.ceil(def.slots.C * 0.45));
  tryAdd(['reactor'], coreReactors);
  const war = def.role === 'war';
  const wf = def.role === 'mine' ? ['mlaser'] : war ? ['pulse', 'auto', 'ion', 'plasma', 'beam', 'seeker', 'rail'] : ['pulse', 'auto'];
  tryAdd(wf, def.slots.W);
  tryAdd(war ? ['pturret', 'flak', 'iturret', 'bturret'] : ['pturret', 'flak'], def.slots.T, { cheap: !war });
  tryAdd(['shield', 'shield', 'armor', 'recharger'], def.slots.D);
  tryAdd(['thruster', 'gyro', 'capacitor', 'tank'], def.slots.C - coreReactors);
  const uf = def.role === 'mine' ? ['cargo', 'tractor', 'scanner', 'drill'] : def.role === 'explore' ? ['scanner', 'scoop', 'probes', 'cargo'] :
    def.cls === 'Liner' || def.cls === 'Yacht' ? ['cabins'] : war ? ['drones', 'cargo'] : ['cargo'];
  tryAdd(uf, def.slots.U);
  return out;
}
