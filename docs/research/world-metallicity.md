# World model sources: metallicity, age and planet occurrence (ISL-152, E4)

Feeds `docs/world-model.md`, links 1 and 2 (galactic position → stellar population → planets). Every number here is either
checked against the cited paper (marked **checked**) or is a game default marked **FICTION**. Entries marked **unchecked**
name a real source from memory and must be verified before a tuning change depends on them.

## 1. Radial metallicity gradient of the disc

- **Value:** the disc metallicity falls with Galactocentric radius by about 0.06 to 0.07 dex per kpc.
  Hayden et al. (2014), "Chemical Cartography with APOGEE: Large-scale Mean Metallicity Maps of the Milky Way Disk",
  arXiv:1311.4569 (Astronomical Journal, May 2014). **Checked:** the radial gradient in their zone is −0.073 ± 0.003 dex/kpc,
  and it flattens beyond about R = 6 kpc off the plane.
- **Game default:** −0.06 dex/kpc, the value in Addendum E2. The Hayden value is inside the 0.05–0.08 range we allow.
  Using −0.07 would change nothing visible, so keep −0.06 unless a test needs the measured value.
- **Solar anchor:** [Fe/H] = 0 at R = 8.2 kpc (Galactocentric radius of the Sun). **Unchecked** (IAU / Bland-Hawthorn & Gerhard 2016).
- **Vertical structure (FICTION-simplified):** the thick disc is metal-poorer and older than the thin disc at the same radius.
  Game use: offset of −0.4 dex for the thick disc (**unchecked**, typical of APOGEE thick-disc studies, e.g. Hayden et al. 2014
  also reports the high-α/low-α split). Halo and globular clusters: [Fe/H] < −1 (FICTION default).

**Formula (game):**
`[Fe/H](R, z) = −0.06 · (R − 8.2) + thick_offset(z) + σ`, with `R` in kpc, `σ ~ N(0, 0.15)` drawn from the system seed,
`thick_offset = −0.4` when the system is in the thick disc, else 0. The value is clamped to −2.0 … +0.5.

**Galactic position:** at the core (R ≈ 0) this gives [Fe/H] ≈ +0.5 (clamped to +0.5); at 15 kpc it gives ≈ −0.4.

## 2. Planet occurrence versus metallicity

- **Giant planets:** Fischer & Valenti (2005), *ApJ* 622, 1102. The occurrence of giant planets (roughly Jupiter-mass,
  P < 4 yr) follows a power law in metallicity, f ∝ 10^(2[Fe/H]). The rate rises from about 3% at [Fe/H] ≲ 0 to about 25%
  at [Fe/H] > +0.4. **Checked** via search summary of the paper.
- **Small planets (< 4 R⊕):** weak or no metallicity dependence. Title "Super-Earths and sub-Neptunes are Insensitive to Stellar
  Metallicity", arXiv:2003.08431 (**checked for title and identifier only; authors and figures unchecked**).
  Game use: the small-planet rate is metallicity-independent.

**Game formulas:**
- `f_giant([Fe/H]) = clamp(0.03 · 10^(2[Fe/H]), 0, 0.60)`. This is the per-star probability of at least one giant in the
  inner region. At [Fe/H] = 0 it gives 3%; at +0.4 it gives 19% (the paper's 25% is within the spread).
- `f_small = 0.30` for all metallicities (FICTION, close to the per-star rate in the Kepler occupancy literature, **unchecked**).

## 3. Stellar age

- **Galactic disc age:** 8–10 Gyr, already cited in `docs/research/astro-stars.md` (del Peloso et al. 2005; Kilic et al. 2017).
  The game draws age uniformly over 0–10 Gyr (`ASTRO.discAgeGyr`).
- **Activity falls with age:** magnetic activity and rotation fall with age, which lowers the flare rate (see
  `world-space-weather.md`). The spin-down law is v ∝ t^−1/2 (Skumanich 1972, *ApJ* 171, 565, **unchecked**).
- **Age–metallicity:** older stars are on average more metal-poor, but the scatter is large. The game makes the age–metallicity
  link through the radius, not through age, so age and metallicity stay independent draws. This is documented as a FICTION
  simplification.

## 4. Gaps and what we do not model yet

- Metallicity does not affect the in-game system at all. `src/sim/game/systemGen.ts` and `galaxy.ts` never read it.
- The planet-count rule has no metallicity term.
- The Sun-like star age and metallicity are not tied to the galaxy-position draw.
