# Player gateways (ISL-67, Addendum D4)

A gate is fiction. Nothing known to physics makes a stable, traversable shortcut between two stars, and this note says so before it says anything else.

## The one speculative idea
- Morris, M. S. and Thorne, K. S. (1988), "Wormholes in spacetime and their use for interstellar travel: a tool for teaching general relativity", *American Journal of Physics* 56, 395. Shows that general relativity permits, on paper, a traversable wormhole, but only if its throat is held open by matter with negative energy density ("exotic matter"). No such matter is known to exist in useful amounts, and the result is a thought experiment, not a design. **Speculative.** In the game the exotic matter is the Antecedent parts (`relics`) a gate's build hauls in, and the helium-3 stock it burns stands for the power that keeps the throat open.

## Game figures, none of them physical
Every number below is a balance mark chosen for play, not derived from the paper above or from any real device.
- Three sizes (`gate_s`, `gate_m`, `gate_l`): the largest hull class that fits, the mass of one jump, and the mass of one galaxy day. The per-jump and per-day mass limits are modelled on the wormhole mass rules of the space game EVE Online; they are a design reference only.
- Jump power: He-3 proportional to ship mass times distance (`GATE.powerPerTonLy`). Helium-3 is the fusion fuel the game already uses elsewhere.
- Standby: a linked gate burns `GATE.standbyT` t of He-3 a day; without it the gate goes dark.
- Maximum link: 15 ly (Addendum D4, the same figure as the longest interstellar supercruise leg).
- Siting: a gate stands outside the planetary zone, or at a stable Lagrange point (L4 or L5, where the Sun-Jupiter Trojan asteroids sit), at least `GATE.minAuPerMass` AU per solar mass from the star. Stable Lagrange points are real (Lagrange 1772); the minimum distance is a play rule that keeps a gate away from a star's flares and deepest gravity well.
- Mass-distance power, mass limits and tolls are balance, not physics.

## Existing jump lanes
The lanes already in the game are recast, in text only, as Antecedent and faction gates (Addendum D7.3 default). No lane behaviour, route, fuel cost or save field changed.

## Records added
`gate_s`, `gate_m`, `gate_l` (station modules, `src/content/data/gateways.ts`); codex entry `pre_gates`.
