# ISL-146 gallery: silhouettes

Side view above, top view below, every hull scaled to the same length (the software rasteriser from `src/render/silhouette.ts`, the one the distinctness test uses). The fully rendered turntable sheets (`makers-1`, `makers-2`, `variants`, `classes`, materials and lights) are produced by `e2e/gallery.spec.ts` in CI into `test-results/gallery-isl-146/` and uploaded as the `gallery-isl-146-shard-N` artifact of the e2e shard that ran the spec; the reviewed copies are committed here as `rendered-*.png` (below, from the green CI run 46905677985 at `a634e45`; against the first render at `06feaed` only the four wrap-radiator makers changed, Tiller, Pinionorbit, Halver-Estford and Selost-Falver, and the other 56 tiles and the variants and classes sheets are byte-identical). The tile order of the rendered sheets is the same as the silhouette sheets.

## Rendered sheets (materials, lights, SwiftShader)

30 manufacturers x 4 classes (frigate, cruiser, container, carrier), each tile labelled `maker · language · class`:

![rendered makers 1](rendered-makers-1.png)

![rendered makers 2](rendered-makers-2.png)

Mk I to V of one frigate (row 1) and S to capital of one cruiser (row 2), all drawn at the same on-screen length so the fittings and proportions are what differ:

![rendered variants](rendered-variants.png)

One hull per real class with its length and crew:

![rendered classes](rendered-classes.png)

## silhouettes-makers-1.png

![makers 1](silhouettes-makers-1.png)

| row | col | manufacturer (language) · class |
|---|---|---|
| 1 | 1 | Fathomlode Fabrication (Ironclad) · frigate (Warden Mk II M) |
| 1 | 2 | Fathomlode Fabrication (Ironclad) · cruiser (Lawgiver Mk II M) |
| 1 | 3 | Fathomlode Fabrication (Ironclad) · container (Mule Mk II M) |
| 1 | 4 | Fathomlode Fabrication (Ironclad) · carrier (Paramount Mk II M) |
| 2 | 1 | Granitelode Consortium (Needleline) · frigate (Warden Mk II M) |
| 2 | 2 | Granitelode Consortium (Needleline) · cruiser (Lawgiver Mk II M) |
| 2 | 3 | Granitelode Consortium (Needleline) · container (Mule Mk II M) |
| 2 | 4 | Granitelode Consortium (Needleline) · carrier (Paramount Mk II M) |
| 3 | 1 | Estick-Quentan Yards (Trusswork) · frigate (Warden Mk II M) |
| 3 | 2 | Estick-Quentan Yards (Trusswork) · cruiser (Lawgiver Mk II M) |
| 3 | 3 | Estick-Quentan Yards (Trusswork) · container (Mule Mk II M) |
| 3 | 4 | Estick-Quentan Yards (Trusswork) · carrier (Paramount Mk II M) |
| 4 | 1 | Tiller Aerospace (Stackline) · frigate (Warden Mk II M) |
| 4 | 2 | Tiller Aerospace (Stackline) · cruiser (Lawgiver Mk II M) |
| 4 | 3 | Tiller Aerospace (Stackline) · container (Mule Mk II M) |
| 4 | 4 | Tiller Aerospace (Stackline) · carrier (Paramount Mk II M) |
| 5 | 1 | Danrin Harbour Works (Saucerwright) · frigate (Warden Mk II M) |
| 5 | 2 | Danrin Harbour Works (Saucerwright) · cruiser (Lawgiver Mk II M) |
| 5 | 3 | Danrin Harbour Works (Saucerwright) · container (Mule Mk II M) |
| 5 | 4 | Danrin Harbour Works (Saucerwright) · carrier (Paramount Mk II M) |
| 6 | 1 | Irnar Cobalt Works (Catamaran) · frigate (Warden Mk II M) |
| 6 | 2 | Irnar Cobalt Works (Catamaran) · cruiser (Lawgiver Mk II M) |
| 6 | 3 | Irnar Cobalt Works (Catamaran) · container (Mule Mk II M) |
| 6 | 4 | Irnar Cobalt Works (Catamaran) · carrier (Paramount Mk II M) |
| 7 | 1 | Garmond & Corbrook (Hammerhead) · frigate (Warden Mk II M) |
| 7 | 2 | Garmond & Corbrook (Hammerhead) · cruiser (Lawgiver Mk II M) |
| 7 | 3 | Garmond & Corbrook (Hammerhead) · container (Mule Mk II M) |
| 7 | 4 | Garmond & Corbrook (Hammerhead) · carrier (Paramount Mk II M) |
| 8 | 1 | Pinionorbit Heavy Industries (Spindleworks) · frigate (Warden Mk II M) |
| 8 | 2 | Pinionorbit Heavy Industries (Spindleworks) · cruiser (Lawgiver Mk II M) |
| 8 | 3 | Pinionorbit Heavy Industries (Spindleworks) · container (Mule Mk II M) |
| 8 | 4 | Pinionorbit Heavy Industries (Spindleworks) · carrier (Paramount Mk II M) |
| 9 | 1 | Lorsen Plinth Works (Deltawing) · frigate (Warden Mk II M) |
| 9 | 2 | Lorsen Plinth Works (Deltawing) · cruiser (Lawgiver Mk II M) |
| 9 | 3 | Lorsen Plinth Works (Deltawing) · container (Mule Mk II M) |
| 9 | 4 | Lorsen Plinth Works (Deltawing) · carrier (Paramount Mk II M) |
| 10 | 1 | Pernar-Ravholm Orbital (Podcluster) · frigate (Warden Mk II M) |
| 10 | 2 | Pernar-Ravholm Orbital (Podcluster) · cruiser (Lawgiver Mk II M) |
| 10 | 3 | Pernar-Ravholm Orbital (Podcluster) · container (Mule Mk II M) |
| 10 | 4 | Pernar-Ravholm Orbital (Podcluster) · carrier (Paramount Mk II M) |
| 11 | 1 | Jorgard Spaceframes (Longdeck) · frigate (Warden Mk II M) |
| 11 | 2 | Jorgard Spaceframes (Longdeck) · cruiser (Lawgiver Mk II M) |
| 11 | 3 | Jorgard Spaceframes (Longdeck) · container (Mule Mk II M) |
| 11 | 4 | Jorgard Spaceframes (Longdeck) · carrier (Paramount Mk II M) |
| 12 | 1 | Torley-Torden Marine (Tumblehome) · frigate (Warden Mk II M) |
| 12 | 2 | Torley-Torden Marine (Tumblehome) · cruiser (Lawgiver Mk II M) |
| 12 | 3 | Torley-Torden Marine (Tumblehome) · container (Mule Mk II M) |
| 12 | 4 | Torley-Torden Marine (Tumblehome) · carrier (Paramount Mk II M) |
| 13 | 1 | Velost-Loran Engineering (Wheelhouse) · frigate (Warden Mk II M) |
| 13 | 2 | Velost-Loran Engineering (Wheelhouse) · cruiser (Lawgiver Mk II M) |
| 13 | 3 | Velost-Loran Engineering (Wheelhouse) · container (Mule Mk II M) |
| 13 | 4 | Velost-Loran Engineering (Wheelhouse) · carrier (Paramount Mk II M) |
| 14 | 1 | Arley & Lorrin (Boxhauler) · frigate (Warden Mk II M) |
| 14 | 2 | Arley & Lorrin (Boxhauler) · cruiser (Lawgiver Mk II M) |
| 14 | 3 | Arley & Lorrin (Boxhauler) · container (Mule Mk II M) |
| 14 | 4 | Arley & Lorrin (Boxhauler) · carrier (Paramount Mk II M) |
| 15 | 1 | Plinth Yards (Ogive) · frigate (Warden Mk II M) |
| 15 | 2 | Plinth Yards (Ogive) · cruiser (Lawgiver Mk II M) |
| 15 | 3 | Plinth Yards (Ogive) · container (Mule Mk II M) |
| 15 | 4 | Plinth Yards (Ogive) · carrier (Paramount Mk II M) |

## silhouettes-makers-2.png

![makers 2](silhouettes-makers-2.png)

| row | col | manufacturer (language) · class |
|---|---|---|
| 1 | 1 | Garden-Ulrin Fabrication (Pagoda) · frigate (Warden Mk II M) |
| 1 | 2 | Garden-Ulrin Fabrication (Pagoda) · cruiser (Lawgiver Mk II M) |
| 1 | 3 | Garden-Ulrin Fabrication (Pagoda) · container (Mule Mk II M) |
| 1 | 4 | Garden-Ulrin Fabrication (Pagoda) · carrier (Paramount Mk II M) |
| 2 | 1 | Falley-Torick Spaceframes (Flyingwing) · frigate (Warden Mk II M) |
| 2 | 2 | Falley-Torick Spaceframes (Flyingwing) · cruiser (Lawgiver Mk II M) |
| 2 | 3 | Falley-Torick Spaceframes (Flyingwing) · container (Mule Mk II M) |
| 2 | 4 | Falley-Torick Spaceframes (Flyingwing) · carrier (Paramount Mk II M) |
| 3 | 1 | Quengard Consortium (Outrigger) · frigate (Warden Mk II M) |
| 3 | 2 | Quengard Consortium (Outrigger) · cruiser (Lawgiver Mk II M) |
| 3 | 3 | Quengard Consortium (Outrigger) · container (Mule Mk II M) |
| 3 | 4 | Quengard Consortium (Outrigger) · carrier (Paramount Mk II M) |
| 4 | 1 | Marley Delta Works (Ramhull) · frigate (Warden Mk II M) |
| 4 | 2 | Marley Delta Works (Ramhull) · cruiser (Lawgiver Mk II M) |
| 4 | 3 | Marley Delta Works (Ramhull) · container (Mule Mk II M) |
| 4 | 4 | Marley Delta Works (Ramhull) · carrier (Paramount Mk II M) |
| 5 | 1 | Harbourcobalt Hullworks (Gantryframe) · frigate (Warden Mk II M) |
| 5 | 2 | Harbourcobalt Hullworks (Gantryframe) · cruiser (Lawgiver Mk II M) |
| 5 | 3 | Harbourcobalt Hullworks (Gantryframe) · container (Mule Mk II M) |
| 5 | 4 | Harbourcobalt Hullworks (Gantryframe) · carrier (Paramount Mk II M) |
| 6 | 1 | Halholm Beacon Works (Lifting body) · frigate (Warden Mk II M) |
| 6 | 2 | Halholm Beacon Works (Lifting body) · cruiser (Lawgiver Mk II M) |
| 6 | 3 | Halholm Beacon Works (Lifting body) · container (Mule Mk II M) |
| 6 | 4 | Halholm Beacon Works (Lifting body) · carrier (Paramount Mk II M) |
| 7 | 1 | Halver-Estford Yards (Bulkhead) · frigate (Warden Mk II M) |
| 7 | 2 | Halver-Estford Yards (Bulkhead) · cruiser (Lawgiver Mk II M) |
| 7 | 3 | Halver-Estford Yards (Bulkhead) · container (Mule Mk II M) |
| 7 | 4 | Halver-Estford Yards (Bulkhead) · carrier (Paramount Mk II M) |
| 8 | 1 | Wenley & Torick (Arrowhead) · frigate (Warden Mk II M) |
| 8 | 2 | Wenley & Torick (Arrowhead) · cruiser (Lawgiver Mk II M) |
| 8 | 3 | Wenley & Torick (Arrowhead) · container (Mule Mk II M) |
| 8 | 4 | Wenley & Torick (Arrowhead) · carrier (Paramount Mk II M) |
| 9 | 1 | Ferrous Naval (Ringway) · frigate (Warden Mk II M) |
| 9 | 2 | Ferrous Naval (Ringway) · cruiser (Lawgiver Mk II M) |
| 9 | 3 | Ferrous Naval (Ringway) · container (Mule Mk II M) |
| 9 | 4 | Ferrous Naval (Ringway) · carrier (Paramount Mk II M) |
| 10 | 1 | Wenver-Selrin Shipwrights (Clipperline) · frigate (Warden Mk II M) |
| 10 | 2 | Wenver-Selrin Shipwrights (Clipperline) · cruiser (Lawgiver Mk II M) |
| 10 | 3 | Wenver-Selrin Shipwrights (Clipperline) · container (Mule Mk II M) |
| 10 | 4 | Wenver-Selrin Shipwrights (Clipperline) · carrier (Paramount Mk II M) |
| 11 | 1 | Selost-Falver Fabrication (Hexframe) · frigate (Warden Mk II M) |
| 11 | 2 | Selost-Falver Fabrication (Hexframe) · cruiser (Lawgiver Mk II M) |
| 11 | 3 | Selost-Falver Fabrication (Hexframe) · container (Mule Mk II M) |
| 11 | 4 | Selost-Falver Fabrication (Hexframe) · carrier (Paramount Mk II M) |
| 12 | 1 | Tormond & Halden (Scrapwright) · frigate (Warden Mk II M) |
| 12 | 2 | Tormond & Halden (Scrapwright) · cruiser (Lawgiver Mk II M) |
| 12 | 3 | Tormond & Halden (Scrapwright) · container (Mule Mk II M) |
| 12 | 4 | Tormond & Halden (Scrapwright) · carrier (Paramount Mk II M) |
| 13 | 1 | Anvil Engineering (Cloister) · frigate (Warden Mk II M) |
| 13 | 2 | Anvil Engineering (Cloister) · cruiser (Lawgiver Mk II M) |
| 13 | 3 | Anvil Engineering (Cloister) · container (Mule Mk II M) |
| 13 | 4 | Anvil Engineering (Cloister) · carrier (Paramount Mk II M) |
| 14 | 1 | Lornar-Yaran Slipways (Barge) · frigate (Warden Mk II M) |
| 14 | 2 | Lornar-Yaran Slipways (Barge) · cruiser (Lawgiver Mk II M) |
| 14 | 3 | Lornar-Yaran Slipways (Barge) · container (Mule Mk II M) |
| 14 | 4 | Lornar-Yaran Slipways (Barge) · carrier (Paramount Mk II M) |
| 15 | 1 | Cobalt Engineering (Sickle) · frigate (Warden Mk II M) |
| 15 | 2 | Cobalt Engineering (Sickle) · cruiser (Lawgiver Mk II M) |
| 15 | 3 | Cobalt Engineering (Sickle) · container (Mule Mk II M) |
| 15 | 4 | Cobalt Engineering (Sickle) · carrier (Paramount Mk II M) |

## silhouettes-variants.png

![variants](silhouettes-variants.png)

| row | col | hull |
|---|---|---|
| 1 | 1 | Fathomlode Fabrication Warden Mk I (M) |
| 1 | 2 | Fathomlode Fabrication Warden Mk II (M) |
| 1 | 3 | Fathomlode Fabrication Warden Mk III (M) |
| 1 | 4 | Fathomlode Fabrication Warden Mk IV (M) |
| 1 | 5 | Fathomlode Fabrication Warden Mk V (M) |
| 2 | 1 | Fathomlode Fabrication Lawgiver Mk II S |
| 2 | 2 | Fathomlode Fabrication Lawgiver Mk II M |
| 2 | 3 | Fathomlode Fabrication Lawgiver Mk II L |
| 2 | 4 | Fathomlode Fabrication Lawgiver Mk II XL |
| 2 | 5 | Fathomlode Fabrication Lawgiver Mk II capital |

## silhouettes-classes.png

![classes](silhouettes-classes.png)

| row | col | class: hull, real length and crew it stands for |
|---|---|---|
| 1 | 1 | Fighter: Gnat, about 21 m, crew 1 |
| 1 | 2 | Corvette: Bulwark, about 72 m, crew 37 |
| 1 | 3 | Frigate: Warden, about 115 m, crew 130 |
| 1 | 4 | Destroyer: Tribune, about 169 m, crew 220 |
| 1 | 5 | Cruiser: Lawgiver, about 198 m, crew 360 |
| 1 | 6 | Battlecruiser: Sovereign, about 251 m, crew 1330 |
| 2 | 1 | Battleship: Tyrant, about 270 m, crew 2800 |
| 2 | 2 | Carrier: Paramount, about 340 m, crew 5500 |
| 2 | 3 | Bulk hauler: Colossus, about 147 m, crew 13 |
| 2 | 4 | Container ship: Drover, about 181 m, crew 13 |
| 2 | 5 | Tanker: Brimstone, about 313 m, crew 24 |
| 2 | 6 | Ore carrier: Laker, about 211 m, crew 20 |
| 3 | 1 | Liner: Grand Tour, about 85 m, crew 52 |
| 3 | 2 | Tug: Pallet, about 46 m, crew 6 |
| 3 | 3 | Mining ship: Pickaxe, about 41 m, crew 3 |
| 3 | 4 | Survey ship: Wayfinder, about 38 m, crew 5 |
| 3 | 5 | Salvage and lift ship: Gantry, about 83 m, crew 12 |
| 3 | 6 | Support ship: Rivet, about 72 m, crew 43 |
