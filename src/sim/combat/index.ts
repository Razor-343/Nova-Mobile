// Combat simulation core (ISL-21a, addendum A2/A3/A4). Pure and deterministic: no three.js, DOM or event bus;
// randomness only from Rng instances passed in. Not yet wired into sim/game/arena.ts (phase 2).
//
//   armour.ts       materials, per-facing thickness/ablation/reactive tiles, facing + obliquity geometry
//   penetration.ts  De Marre kinetic penetration, ricochet, HE/HEAT/airburst/flechette/EMP/frangible/fragment effects
//   components.ts   hit locations, component damage, magazine cook-off chains, crippling, damage control
//   heat.ts         per-weapon heat, sinks and radiators, rate-of-fire throttling, overheat damage
//   gforce.ts       crew g-fatigue, accuracy and repair factors, combat stimulant
//   debris.ts       budgeted debris fragments on the pooled swept projectile system
//   firecontrol.ts  lead solutions, stream-walking tracker, threat priority, automatic point defence
//   ecm.ts          ECM/ECCM lock quality, burn-through, chaff/flares/decoys
//   missile.ts      seekers, proportional navigation, fuel and delta-v, proximity fuze
//   sandbox.ts      reference engagement composing all of the above (tests and integration example)
export * from './armour';
export * from './penetration';
export * from './components';
export * from './heat';
export * from './gforce';
export * from './debris';
export * from './firecontrol';
export * from './ecm';
export * from './missile';
export * from './sandbox';
