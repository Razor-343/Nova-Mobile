# Galaxy shape and scale for the 100,000 and 1,000,000-system galaxies (ISL-84)

Code: `src/sim/game/galaxyShape.ts` (model), `galaxyScale.ts` (sector grid grown from it). Applies to the **Expanse (100,000)** and **Milky Way (1,000,000)** only. The 180 to 10,000 galaxies keep their original disc layout so existing seeds reproduce exactly.

## Parameters

| Quantity | Milky Way value | Used as | Source |
|---|---|---|---|
| Thin-disc scale length | 2.6 ± 0.5 kpc | `exp(-r / (R * 2.6 / 15))` | Bland-Hawthorn & Gerhard 2016, ARA&A 54, 529 ([arXiv:1602.07702](https://arxiv.org/abs/1602.07702)) |
| Thin-disc scale height | 0.3 kpc | not modelled (the map is 2D) | same |
| Bar half-length | 5.0 ± 0.2 kpc | bar semi-axis `R * 5 / 15`, super-Gaussian | Wegg, Gerhard & Portail 2015, MNRAS 450, 4050 ([arXiv:1504.01401](https://arxiv.org/abs/1504.01401)) |
| Bar angle to the Sun-centre line | about 27 deg | fixed bar orientation on the map | same |
| Spiral pitch angle | about 11.4 deg (10 to 13 across arms) | 12 deg log spirals | Reid et al. 2019, ApJ 885, 131 ([arXiv:1910.03357](https://arxiv.org/abs/1910.03357)) |
| Arms | 2 major (Perseus, Scutum-Centaurus) and 2 minor (Sagittarius, Norma-Outer) | 4 arms, strengths 1, 1, 0.55, 0.55; names kept | Churchwell et al. 2009 (Spitzer GLIMPSE); Reid 2019 |
| Bulge scale | about 1 kpc | `exp(-(r / (R / 15))^1.6)` | Bland-Hawthorn & Gerhard 2016 |
| Sun's galactocentric radius | 8.2 kpc | home system placed at 8.2/15 of the disc radius, on the strongest arm there | Bland-Hawthorn & Gerhard 2016 |
| Stellar disc radius | about 15 kpc (estimates 12 to 16) | `R`, the unit every component scales with | same |

The pitch, bulge exponent, arm widths and arm-to-disc contrast are the author's modelling choices that give a plausible picture, not measured values; they are tuned so the sector grid shows two long arms, two short ones, a bar and a solid core.

## Light-year coordinates

One map unit is **0.5 ly** (`LY_PER_UNIT`) at every size, so the scale is a physical constant and a later size changes only how much galaxy there is.

* Milky Way (1,000,000 systems, 10,000 sectors): the sector grid spans about 100,000 to 150,000 ly across, matching the real stellar disc (about 100,000 ly) with the arms reaching a little further.
* Expanse (100,000 systems): the same shape scaled down by the square root of the sector ratio, a spiral about a third of the width (about 30,000 to 45,000 ly), like a small spiral galaxy next to a giant.
* An ordinary gate link (about 130 units) is about 65 ly; trunks between sector hubs reach about 1,800 ly (ISL-145, jump-gates.md). The games's 1,000,000 systems are a sample of the galaxy's 100 to 400 billion stars (Gaia/ESA), roughly one in 100,000, the notable ones. ISL-64 (interstellar travel) has no coordinate convention yet; it should adopt `LY_PER_UNIT` / `unitsToLy`.

Real positions are not used: this is the Milky Way's shape, not a catalogue. Real arm names are kept for the map's arm level.

## How the shape becomes sectors

Fixed 100-system sectors (a 1,600-unit cell) tile the map. The sectors that exist are grown outward from the centre cell, always taking the free 4-neighbour with the highest model density (with 8% seeded roughness). That keeps the grid connected by construction, fills the core and bar, and lets the strong arms reach further than the gaps between them. Inside a cell, systems are placed by rejection against the model density relative to the cell's densest point (floor 0.4), so arms clump stars. Density falling off with radius is therefore expressed by the grid (sparser, arm-shaped edges) and by clumping, not by sectors with fewer systems.

## Map image and star field (ISL-141, Addendum E1.3)

The galaxy map draws one continuous scheme from real stars to the galactic view, from the same density model:

- **Galaxy image (far).** `galaxyLight()` splits `densityAt()` by population. The bulge and bar are old, warm light (the Milky Way's bulge is >10 Gyr old and red; Wegg et al. 2015). The arm crests hold the young blue population (O/B stars and H II regions trace spiral arms; Churchwell et al. 2009). Dust lanes are a narrow band along each arm's **inner (concave) edge**, where the density wave compresses gas before star formation (Roberts 1969; seen face-on in barred spirals such as M83 and NGC 1300). The dust band is centred 0.75 arm-widths inside the crest and is 0.28 widths wide (gameplay-scaled to read at map size; real lanes are a few hundred pc on arms ~1 kpc wide). Arm light starts at the bar's end (0.3 disc radii). Inside the bar the log-spiral centre lines would be radial spokes, so the arms add nothing there. The image is tone-mapped on log density, from 0.2% of the centre's density up to the centre.
- **Star field (middle).** Every sector holds the same 100 systems wherever it lies, so raw system counts per pixel are flat. Each system therefore stands for the real stars of its neighbourhood in proportion to `densityAt()` at its position: the systems are a sample of the galaxy, and the weight restores the model's contrast between arms and gaps. Brightness per bin is that weighted count, exposed against the screen's own mean (`1 - exp(-n / 1.6 mean)`: 0.46 at the mean, 0.85 at three times it, never 1). So a dense core and a sparse rim both read, and the view never saturates. Bin colour is the light-weighted mean of the stars' colours (weight sqrt(L), capped), which is what an eye or camera integrates: a few bright F/G/A stars set the colour of a field of M dwarfs. Bins are about 2.5 star spacings wide (2 to 8 px), so a bin holds about six stars and reads as a density, not as Poisson noise.
- **Points (close).** Star size follows luminosity on a log scale, like magnitudes (0.6 to 1.6 of the base mark: a red dwarf about 0.6, the Sun 0.8, 1,000 L_sun and up 1.6). Colour is the primary's light colour (`starColor(Teff)`). Point opacity is divided by the stars around it on screen (about 1/n within a 6 px box), so a crowd sums to about one point's light. Stars of 1,000 L_sun and over are "bright giants" and stay points while the field shows.
