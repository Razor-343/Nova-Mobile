// The "Next steps" checklist and facilities text for the player's own holdings (ISL-119). Pure reads of the game state: no markup, no rules.
import { BASE_MODULE, BaseModuleId } from '../content/data/bases';
import { COMMODITY } from '../content/tables';
import { P } from '../sim/game/state';
import { Holding } from '../sim/game/baseTypes';
import { holdingSiteId, runStates } from '../sim/game/bases';

export type StepState = 'done' | 'current' | 'todo';
export interface Step { n: number; label: string; detail: string; state: StepState }

/** The module that gets a holding going: a station's core, an outpost's first mining rig. */
export const keyModuleOf = (h: Holding): BaseModuleId => h.kind === 'station' ? 'core' : 'rig';

const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;

/**
 * The four first steps: order the key module, deliver its materials, wait out construction, staff it. Null once the module runs
 * (the checklist is over). The first step that is not done is the current one.
 */
export function nextSteps(h: Holding): Step[] | null {
  const id = keyModuleOf(h), d = BASE_MODULE[id];
  const idx = h.modules.findIndex(m => m.id === id), m = idx >= 0 ? h.modules[idx] : null;
  if (m && runStates(h)[idx].running) return null;
  const store = P.assets.storage[holdingSiteId(h)]?.cargo ?? {};
  const mats = Object.keys(d.materials).sort();
  // tonnes of each material already on site: drawn into the build, or waiting in the store
  const have = (k: string): number => !m ? 0 : m.state === 'built' ? d.materials[k] : d.materials[k] - (m.need[k] ?? 0) + Math.min(m.need[k] ?? 0, store[k] || 0);
  const delivered = !!m && mats.every(k => have(k) >= d.materials[k]);
  const built = m?.state === 'built';
  const crew = (Object.keys(d.crew) as (keyof typeof d.crew)[]).map(r => `${d.crew[r]} ${r}`).join(', ');
  const done = [!!m, delivered, built, false];
  const detail = [
    m ? `${d.name} ordered` : `Order the ${d.name.toLowerCase()} below (${d.cost.toLocaleString()} cr)`,
    mats.map(k => `${COMMODITY[k].name} ${Math.min(d.materials[k], have(k))}/${d.materials[k]} t`).join(', '),
    built ? 'Built' : !m ? `${plural(d.days, 'day')} of work once the materials are here` : delivered ? `${plural(m.days, 'day')} left` : `${plural(m.days, 'day')} of work once the materials are here`,
    crew ? `Station ${crew} here${built ? '' : ' once it is built'}` : 'No crew needed',
  ];
  const label = [`Order the ${d.name.toLowerCase()}`, 'Deliver materials', 'Construction', crew ? `Staff ${crew}` : 'Staff it'];
  const first = done.indexOf(false);
  return label.map((l, i) => ({ n: i + 1, label: l, detail: detail[i], state: done[i] ? 'done' : i === first ? 'current' : 'todo' }));
}

/** The Facilities line of a holding's overview: its built modules, or where to start. */
export function facilitiesText(h: Holding): string {
  const built = h.modules.filter(m => m.state === 'built').map(m => BASE_MODULE[m.id].name);
  return built.length ? built.join(', ') : `None yet: build the ${BASE_MODULE[keyModuleOf(h)].name.toLowerCase()} on the Holding tab`;
}
