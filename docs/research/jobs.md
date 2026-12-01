# Industry jobs (ISL-66, Addendum D3)

Timed jobs that run on the real clock on ships and player stations. Real analogues appear only here and in each record's `ref`; in-game names are original. Durations are real minutes at no crew bonus; every figure below is a balance mark, not derived from the analogue.

## Fabricated items
- `ammo-pack`: NATO linked-belt and cassette ammunition packs (20-30 mm), packed one cassette to a tonne of stock.
- `missile-pack`: canistered missile rounds (Mk 41 and Sylver vertical launch cells ship each missile sealed in its own canister).
- `drone-pack`: small expendable and loitering drones shipped folded in a transit canister.
- `repair-parts`: ISS orbital replacement units (ORU) and the shuttle-era spares pool; the standard answer to a failed part is to swap it.
- `outpost-kit`: Antarctic field-station and Mars-analogue habitat kits, flat-pack and assembled on site.
- `station-kit`: ISS Node and Zarya module launches; a core is built on the ground and assembled in orbit.
- `gate-kit`: ITER toroidal field coil cold-mass shipments and tokamak sector assembly.

## Refining
- `refine-ferrous`: electric arc furnace steelmaking, 75-90 percent metallic yield per heat. 4 t ore, 3 t alloys, 20 min.
- `refine-ice`: ISS Water Recovery System (about 93 percent) and lunar ice mining studies. 4 t ice, 3 t water, 15 min.
- `refine-rare`: solvent-extraction separation of rare-earth oxides (hundreds of stages) and magnet manufacture. 4 t ore, 2 t electronics, 40 min.
- `refine-crystal`: silicon boule slicing into wafers, kerf loss near 40 percent. 3 t crystal, 2 t electronics, 45 min.

## Fabrication
- `fab-ammo`: small-calibre cartridge manufacture, deep drawing of brass and steel cases. 10 min.
- `fab-repair`: ISS Additive Manufacturing Facility and the Made In Space printer (2014-). 12 min.
- `fab-drones`: small unmanned aircraft production, avionics-dominated bill of materials. 20 min.
- `fab-missiles`: missile final assembly and canister loading. 25 min. Locked until `res-survey`.
- `fab-outpost-kit`: prefabricated expedition-base kits. 60 min. Locked until `res-anomaly`.
- `fab-station-kit`: space-station core module fabrication (Zarya, Unity, Tianhe). 2 h. Locked until `res-precursor`.
- `fab-gate-kit`: ITER vacuum vessel sector and toroidal field coil assembly, scaled down. 4 h. Locked until `res-precursor`.

## Research
Research consumes unsold survey data (the same pool the cartographers buy, ISL-60) and pays it back worth more, plus a codex entry and recipe unlocks.
- `res-survey`: mission data processing pipelines, raw telemetry to calibrated products (NASA PDS, ESA PSA); 40 percent value added. 30 min.
- `res-anomaly`: peer-reviewed publication of a single anomalous observation (the Pioneer and Voyager flyby anomaly studies). Needs one anomaly or void storm already in the codex. 60 min.
- `res-precursor`: destructive analysis of returned samples (Hayabusa2 and OSIRIS-REx curation). Consumes one tonne of relics. 90 min.

## Crew training
- `train-basic`: shipboard watchstander drills and qualification boards (US Navy PQS). 20 min, 200 cr, 45 xp.
- `train-advanced`: specialist schools (naval advanced technical training, flight instructor courses). Skill 3 or more. 60 min, 800 cr, 150 xp.

## Maintenance
- `maint-hull`: scheduled maintenance windows (ISS ORU swaps, aircraft C-checks). One set of repair parts restores a third of the hull; a station clears one damaged module. 15 min.

## Communications and trade (relay range only)
- `comm-uplink`: Deep Space Network and Tracking and Data Relay Satellite passes. 1,000 cr of survey data sends as 1,150 cr. 10 min.
- `trade-broker`: commodity forward sales and freight brokerage; broker spread about 10 percent. Ten tonnes of one commodity at 110 percent of its base price, with no market depth. 20 min.

## How the figures are scaled
Recipe times are real minutes because the galaxy clock runs 24 galaxy days to a real day (docs/galaxy-clock.md): one galaxy day is one real hour, so a four-hour gate kit is a four-day project. A job's input is paid when it is queued and refunded in full if it is cancelled before it is done.
