# World model sources: space weather (ISL-152, E4)

Feeds `docs/world-model.md`, the space-weather branch of the chain. It covers stellar flares, coronal mass ejections (CMEs),
gas-giant radiation belts, nebula ion storms, cosmic-ray density and the crew dose limit. **Checked** means the number was
confirmed against the cited paper or agency page in this session. **Unchecked** means a real source name from memory that
must be verified before a tuning change depends on it. **FICTION** means a game default with no real-world basis beyond the
direction of the effect.

## 1. Stellar flares

- **Sun-like stars (G dwarfs, slow rotators):** superflares of 10³⁴–10³⁵ erg occur about once every 800–5,000 years.
  Shibayama et al. (2013), *ApJS* 209, 5, "Superflares on Solar-type Stars Observed with Kepler I". The paper finds 1,547
  superflares on 279 G-type dwarfs. **Checked** (search summary of the paper).
- **Frequency law:** superflare frequency follows a power law in energy similar to the solar-flare law. The game uses a power
  law `N(>E) ∝ E^−β` with β taken from Shibayama et al. **unchecked** value for β (about 1.8 to 2 in their fit).
- **M dwarfs:** flare-active late-M dwarfs flare far more often per unit time than G dwarfs (Davenport 2016, *ApJ* 829, 23,
  **unchecked** numbers). Young, fast-rotating stars flare more than old, slow ones (Davenport 2019 on activity versus age,
  **unchecked**).

**Game table (FICTION, anchored on the two checked numbers):**

| Star type | Flare rate at ≥ 10³⁴ erg | Notes |
|---|---|---|
| G, K (old, > 2 Gyr) | 1 per 800–5,000 yr | Shibayama 2013 anchor |
| G, K (young, < 0.5 Gyr) | 1 per 100–800 yr | FICTION: ×5 to ×10 for youth |
| F, A, B | rare, ×0.5 of G | FICTION |
| M dwarf (old) | 1 per 2–20 yr | FICTION: order of magnitude above G |
| M dwarf (young) | 1 per 0.2–2 yr | FICTION |
| Red giant, white dwarf, neutron star | 0 | FICTION: no flares modelled |

**Formula (game):** `λ_flare(star) = λ_G · m_type · m_age`, where `m_age = 1 + 9·exp(−age / 0.5 Gyr)`, so young stars get up to
×10, and `m_type = {F: 0.5, G: 1, K: 1.5, M: 10}`. Flare energy is drawn from the power law above, capped at 10³⁶ erg.

## 2. Coronal mass ejections

- Solar CMEs run at about one per day at solar minimum and a few per day at maximum (Webb & Howard 2012, *Living Reviews in
  Solar Physics* 9, 3, **unchecked** rates).
- The stellar CME rate is not measured for most stars. The game scales CMEs to flares: `CME rate = 0.5 × flare rate` at the same
  energy above 10³² erg (**FICTION**; the factor 0.5 is the solar-anchored guess).
- A CME arriving at a planet is a space-weather event for the crew and the drive (see the effects table in `docs/world-model.md`).
  Arrival time is FICTION: a fixed 1–3 days after the flare, scaled by distance.

## 3. Gas-giant radiation belts

- The Jovian radiation belts are the strongest in the solar system. Their particle field is about 20,000 times that of
  Earth's Van Allen belts and about 1,000 times that of Saturn (ESA, "Jupiter's radiation belts and how to survive them").
  **Checked** (secondary source; the factor is quoted in the ESA article).
- Spacecraft design sets the scale. Europa Clipper's electronics vault reduces the dose from the 3 Mrad mission total
  (behind 100 mil of aluminium) to about 150 krad inside a 400 mil aluminium vault (JPL, "How NASA is Protecting Europa Clipper
  from Space Radiation"). **Checked** via search summary of the JPL page.
- Game use: belt intensity scales with planet mass and the field strength, which is FICTION, not measured. Jupiter-class planets
  (mass > 50 M⊕) get the strongest belts, and a radiation belt reaches out to a radius of about 0.02–0.05 AU per 10 M_Jup.
  Only giants generate belts; rocky planets have none unless they carry a strong field (FICTION).

## 4. Nebula ion storms

- No published flux model is used. Nebula ion storms are FICTION: they occur only inside nebulae (dust or gas clouds, a
  per-sector flag in the world model), with a per-day seeded chance of 0.1–0.3, and their intensity is drawn from the same
  0.4–1.0 range used by the existing void storm (`VOID_STORM` in `src/content/data/exploration.ts:101`).

## 5. Cosmic-ray density by galactic position

- Cosmic-ray density is not uniform across the Galaxy. It falls with Galactocentric radius, with a measured radial distribution
  in the propagation models (Strong, Moskalenko & Ptuskin 2007, *Annual Review of Nuclear and Particle Science* 57; arXiv
  astro-ph/0701517, **checked** as the review's identifier and title; the radial distribution is discussed in arXiv:1604.07682,
  **unchecked** numbers).
- **Game formula (FICTION-scaled):** `CR(R) = 1 + 0.3 · (R − 8.2)/8.2`, clamped to 0.6–1.6 (the Sun's neighbourhood is 1.0). The
  effect is a ±25% swing in the dose rate, which is enough to matter for crew health but not for sensors.

## 6. Crew dose limit

- The NASA/National Academies 2021 report (*Space Radiation and Astronaut Health: Managing and Communicating Cancer Risks*)
  recommends a career effective-dose limit of about 600 mSv (±10%) for astronauts. The 3% risk of exposure-induced cancer
  (REID) was the earlier NASA standard (NCRP Report 98, 1989). **Checked** via the National Academies news release.
- ICRP occupational limit: 20 mSv per year averaged over five years (ICRP Publication 103, 2007, **unchecked**).
- Game use: crew dose is tracked in mSv. A 600 mSv career total is the threshold where a crew member is grounded.
  Per-hour dose rates are FICTION scaled to the 600 mSv limit: a 1-AU quiet day is about 0.5 mSv in the game, a flare
  is a dose spike of 2–50 mSv, and the belts add 0.5–20 mSv per hour in the inner magnetosphere, scaled with planet mass.

## 7. Effects of space weather on ship systems (game)

- **Sensors:** a flare or CME adds noise to the gamma (radiation) channel of the ISL-62 signature set (`src/content/data/sensors.ts:41`)
  and reduces ping range by a fixed fraction during the event.
- **Shields:** storms drain shields (the existing `stormDrain`, `src/sim/game/exploration.ts:228`). The flare drain is the same
  formula, with intensity from the flare energy.
- **Drives:** a flare adds heat during an interstellar transit and can force a drop-out (E2, "space weather can force a drop-out
  or damage the drive").
- **Crew:** dose from the table above, plus fatigue.
- **Mining:** a belt in a radiation belt is more likely to yield dud patches (FICTION, −20% yield per 10 mSv/hour of background).

## 8. Gaps

- Only the void storm exists in code (`voidStorm`, `src/sim/game/exploration.ts:222`). It is limited to the precursor gate region
  (Act III) and drains shields only. Flares, CMEs, radiation belts, ion storms and cosmic-ray density are all missing.
- No dose is tracked for the crew.
