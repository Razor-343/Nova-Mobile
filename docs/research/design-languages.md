# Manufacturer design languages (ISL-146, addendum E9)

Thirty hand-designed shape vocabularies (`DESIGN_LANGUAGES` in `src/content/data/designLanguages.ts`). Each fixes the hull primitives, symmetry, silhouette family, section profile, nose, hab, wing and fin rules, engine and radiator layout, window and panel pattern and decal set a manufacturer may use, plus numeric ranges for beam, depth, taper, forward-section position, wing span and sweep, radiator span, nozzle radius, greeble density and extra radiator count. `shipMakers.ts` derives about three hundred manufacturers from them: maker *i* uses language *i* mod 30, picks one value from each enumeration (a mixed-radix walk over primitive x engines x symmetry so the ten makers of a language cover the combinations) and one point in each range (stratified per parameter, a Latin hypercube over the language's makers, so they spread instead of clumping). `render/shipGrammar.ts` turns the resolved language into parts.

Names below are original. The lineage column names the real designs or design movements each vocabulary borrows its proportions and part layout from; nothing is copied.

## The thirty languages

| id | Name | Silhouette | Lineage |
|---|---|---|---|
| `ironclad` | Ironclad | brick | Dreadnought-era battleship decks: flat armoured slabs, a casemate forward, turret-like greebles (HMS Dreadnought, 1906) |
| `needleline` | Needleline | needle | Very long thin fuselages with a tiny cockpit and the engines at the far end (Concorde, X-15, Bell X-1) |
| `trusswork` | Trusswork | cluster | Open lattice spines with modules clipped on and radiators everywhere (ISS integrated truss, Mir) |
| `stackline` | Stackline | tower | Tall stacked decks, narrow in the beam and deep in the keel (a Saturn V stage stack laid on its side; Gothic cathedral massing) |
| `saucerwright` | Saucerwright | saucer | Flat discs and lenses with a rim of lights and the engines below (Avro Canada VZ-9 Avrocar, Vought V-173 "flying pancake") |
| `catamaran` | Catamaran | catamaran | Two parallel hulls joined by a bridging deck (Incat wave-piercing ferries, P-38 and the twin-boom aircraft) |
| `hammerhead` | Hammerhead | hammerhead | A wide blunt forward block on a slim body: the sensor-and-bridge head of a hammerhead shark; also the Kirov's forward missile farm under a flat bridge |
| `spindleworks` | Spindleworks | spindle | Cigar pressure hulls with ring frames and a ring of nozzles (rigid airships: Graf Zeppelin; Type XXI and Los Angeles-class submarine hulls) |
| `deltawing` | Deltawing | delta | Wide flat wedges where the hull is the wing (B-2 Spirit, the Space Shuttle orbiter's double delta, Avro Vulcan) |
| `podcluster` | Podcluster | cluster | Spheres and short tanks bundled around a core (Saturn I clustered tanks, Soyuz orbital and descent modules, early Soviet station layouts) |
| `longdeck` | Longdeck | brick | A flat top deck the whole length with an island bridge to one side (Nimitz class, the straight-deck Essex carriers) |
| `tumblehome` | Tumblehome | brick | Inward-sloping flanks, a wave-piercing ram bow and nothing above deck (Zumwalt class, the French pre-dreadnought tumblehome hulls) |
| `wheelhouse` | Wheelhouse | ring | A large spinning hab wheel on a stubby core (von Braun's 1952 wheel station, the Space Station V of 2001) |
| `boxhauler` | Boxhauler | brick | Square-section boxes with the bridge pushed right aft (post-Panamax container ships, Capesize bulk carriers) |
| `ogive` | Ogive | spindle | Streamline-moderne curves with ribbed fairings and nothing sticking out (1930s liners: Normandie; Chrysler Airflow; the Mercury Zephyr trains) |
| `pagoda` | Pagoda | tower | Tiered superstructure climbing from a long low hull (the pagoda masts of IJN Fuso and Nagato) |
| `flyingwing` | Flyingwing | delta | Almost no body: a swept wing with the engines buried in the root (Horten Ho 229, Northrop YB-49) |
| `outrigger` | Outrigger | catamaran | One main hull with engines and tanks on long side pylons (Polynesian outrigger canoes; Rutan Boomerang; Rockwell XFV-12 layout) |
| `ramhull` | Ramhull | hammerhead | A heavy armoured ram prow and a tapered stern (CSS Virginia and the ironclad rams; Civil War blockade runners); the raiders' language, so it is jagged |
| `gantryframe` | Gantryframe | cluster | Square open frames with the load slung inside (container gantry cranes, semi-submersible drilling rigs, Dockwise heavy-lift ships) |
| `lifting-body` | Lifting body | delta | A fat rounded fuselage that is its own wing, with small fins (Northrop HL-10, Martin X-24, Sierra Space Dream Chaser) |
| `bulkhead` | Bulkhead | brick | Massive squared hulls of visible frames and bolted plates (brutalist concrete architecture; Soviet heavy-industry plant; the Typhoon-class submarine's casing) |
| `arrowhead` | Arrowhead | delta | Sharp faceted wedges with chines and canards (F-117 Nighthawk, La Fayette and Visby stealth frigates) |
| `ringway` | Ringway | ring | A slim axial spine threaded through two or three thin rings (Stanford torus habitats, ring-focus radio antennas) |
| `clipperline` | Clipperline | needle | Long raked hulls with tall thin radiator sails and a sharp bow (tea clippers: Cutty Sark; America's Cup racing yachts) |
| `hexframe` | Hexframe | spindle | Hexagonal and octagonal sections with faceted radiator rings (modular colony kit; Fuller geodesic frames; the JWST sunshield geometry) |
| `scrapwright` | Scrapwright | cluster | Mismatched salvaged sections welded into one hull with plates at odd angles (junkyard builds, the second raider language; jagged) |
| `cloister` | Cloister | tower | Tall narrow hulls with buttress fins and long lit galleries (gothic naves and flying buttresses; the monastery ship as an idea) |
| `barge` | Barge | brick | Wide flat decks with little freeboard and the engines on the corners (river barges, pontoon lifters, the Mulberry harbour units) |
| `sickle` | Sickle | delta | Asymmetric hulls with one great curved wing or boom to a side (Blohm & Voss BV 141, Rutan Boomerang; sickle-wing proposals) |

## How a language becomes a ship

The grammar reads a resolved language through `render/factionStyle.ts` (`makerStyle`), which fills the same `FactionStyle` shape the faction cultures use plus the language-only fields. A manufacturer build therefore replaces the hull's authored silhouette family and the faction's design language with the maker's; the faction still supplies the livery and the station kin.

- **Primitive** picks the spine (`PRIM_SPINE` in `shipGrammar.ts`): slab, wedge, cylinder, twin, disc, spindle, trunk, hammer, cathedral, lattice, needle, pod. The last five are new in ISL-146.
- **Symmetry.** Bilateral mirrors parts across the spine; radial3 and radial4 spin wings, modules, fins and radiators about it; asymmetric puts the bridge, wing and pylon on one side and a counterweight boom on the other; stacked places modules and fins above and below instead of to the sides and stacks the nozzles in two rows.
- **Nose, hab, wings, fins.** One choice each. Fins are tail surfaces apart from the wings: dorsal, ventral, twin canted, or an X of four.
- **Engines.** single, twin, cluster, bank, ring (nozzles on a circle about the spine) or outboard (nozzle pods on pylons past the flanks).
- **Radiators.** flank (the classic pairs), dorsal (upright panels, mirrored below on stacked builds), wrap (rings around the hull), tail (fletching behind the drive), or none.
- **Windows and panels.** Window strip, dots, bands (lit rings) or none; panel skin smooth, plated, ribbed (frame rings) or riveted. These are the maker's skin and are omitted on the far LOD mesh.
- **Deck.** Where the deckhouse sits on a slab, twin, lattice or disc hull: forward (the classic ISL-53 house), amidships, right aft (tall, as on a container ship), stepped (a raised fore deck with an aft house) or flat (a low coaming only). The maker's forward-section setting slides the house along the hull. Languages that have a view on it restrict the list: a box hauler's bridge is aft, a carrier deck always has an island.
- **Ranges.** Beam, depth and the nose and tail tapers are multipliers on the spine's base proportions; the rest are fractions of hull length. Greeble is a multiplier on the size-class greeble count. Slab languages keep their taper ranges inside the band where the product with the block's base taper stays below 1, because a clamped taper is a dead parameter and two makers that differ only in dead parameters look alike.

## Why the makers of one language still differ

Thirty languages give thirty families; the distinctness test is about the ten makers inside each family. Three things keep them apart. The main enumerations (primitive, engines, symmetry) are walked mixed-radix so the family covers its combinations; every other enumeration (nose, hab, wings, fins, deck, radiators, windows, panels) is dealt by its own permutation of the ten, so two makers alike in the walk differ elsewhere. The ranged parameters use a rank-1 lattice over the ten strata with a different multiplier per parameter, so two makers close in beam are far apart in depth and taper. And the grammar ties silhouette-level geometry to those parameters: tail taper on every spine, the deckhouse position and shape on slabs, the cone ratio, boom and turret on saucers, hull spacing on twin hulls.

## Distinctness

`render/silhouette.ts` rasterises a geometry side-on and top-down into two bit grids (128 x 64) with a software scanline fill, so it runs in Node without WebGL. `tests/render/makers.test.ts` builds every manufacturer's frigate (`warden`, Mk II, size M) and compares all 44,850 pairs by intersection-over-union of both views together. The gate is `MAX_FRIGATE_IOU` = 0.9: two ships that share nine tenths of their outline in both views are the same ship. With the default galaxy seed the closest pair measures 0.895 (two saucer makers), about 30 pairs sit above 0.85, and the mean IoU between languages is well under 0.6; the test prints the figures. The gate is deterministic in the seed and the grammar, so it is a regression gate: narrowing a language's ranges, adding a language or changing a spine that makes two makers converge fails the build. Makers of the same language share a primitive and are always the closest pairs.
