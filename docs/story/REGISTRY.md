# Story registry (ids, flags, ownership)

Canonical ids for the M5 content. If you add an id, add it here. Conventions first.

## Conventions
- Faction ids: concord hegemony combine freehold covenant drift redwake ashen independent korvane helix ironvein aurelian thalassa orison vesper kestrel brandt quorum stellan tessera longhaul rimward sable cinder gravewind (26, from `src/content/data/factions.ts`). `cinder` the faction (Cinder Front) is NOT the character `cinder`.
- Chain outcome `rep` may use `'local'` (the system's owner) as the existing events do, or a real faction id.
- `requires.act` is not used; acts are sequenced with flags (`act1_done`, `act2_done`).
- Flag rule: every flag that content sets must be read by some `requires.flags/notFlags` in campaign or chains, EXCEPT flags starting `fleet_`, `end_`, `lock_`, `tip_` (the engine reads those). Never set a flag nothing reads.
- Codex ids by category prefix: `f_` faction, `m_` maker, `s_` star, `c_` commodity, `p_` character, `pre_` precursor, `pl_` place.
- Codex `unlock.key`: `faction` -> faction id; `scan` -> star class string exactly as in galaxy.ts (e.g. 'Red dwarf'); `visit` -> maker id, commodity id or place id; `relic` -> no key; `campaign` -> set by `effects.codex`; `start` -> none.
- Text: max 400 chars per node, aim 120-300. No em dashes. Voice per BIBLE.md. Reward credits: Act I 500-3500, Act II 3000-9000, Act III 9000-25000. Chains: match existing events (credits 500-5000, rare 11000; relics 1-6; data 40-1400; hull loss 0.1-0.3).
- Mission `requires.rank` Act I 0-2, Act II 2-4, Act III 4-5. Rep numbers 5-25.
- Chain `need` values that exist: scan (Survey Scanner), probes (Probe Launcher), salvage (Salvage Rig). Existing hull ids for ships.

## Characters (id: name, faction, portrait)
ilse: Ilse Varga, concord, 0 | teodor: Brother Teodor Ashe, covenant, 1 | korvath: Marshal Dane Korvath, hegemony, 2 | cinder: "Cinder", ashen, 3 | oyelaran: Mother Oyelaran, drift, 4 | pell: Auditor Pell, combine, 5
dray: Commissioner Rhea Dray, concord (customs), 6 | hale: Delegate Anselm Hale, concord (diplomat), 7 | tamsin: Captain Ruvi Tamsin, hegemony (Korvath's flag captain), 8 | wick: Odalys Wick, combine (Pell's junior, runs digs), 9 | brannock: Mace Brannock, freehold (smuggler boss), 10 | sorrel: Wen Sorrel, freehold (pathfinder), 11 | ines: Sister Ines Calloway, covenant (Teodor's novice), 12 | kesh: Tolliver Kesh, drift (Oyelaran's grandson), 13 | marrow: Deacon Marrow, ashen (Cinder's second), 14 | odo: "Skip" Odo, redwake (broker), 15 | lindqvist: Harbourmaster Bea Lindqvist, independent, 16 | achterberg: Dr Noor Achterberg, vesper (astronomer), 17

## Campaign (28 missions). Files: act1.ts (8), act2.ts (13), act3.ts (7); missions.ts concatenates.
Mission ids, giver, objective, requires, flags set `onComplete` (codex ids unlocked in the same `onComplete`). Every `reward.credits` per the bands above. `done` flags are `<mission id>_done`.
### Act I "Static" (Concord and Covenant). Rank 0-2.
| id | giver | objective | requires | sets / codex |
|---|---|---|---|---|
| a1_01_dead_letter | ilse | deliver electronics x2 to faction concord | {} | a1_01_dead_letter_done; p_ilse |
| a1_02_wrong_crate | ilse | expedition near(1) stages 2 chain q_wreck | flags a1_01_dead_letter_done | a1_02_wrong_crate_done, a1_relic; p_lindqvist, pre_relic_hum |
| a1_03_customs | dray | dialogue | flags a1_relic | a1_03_customs_done; choice sets one of a1_scan_shared / a1_defied; p_dray |
| a1_04_lantern | teodor | go to faction covenant | flags a1_relic | a1_04_lantern_done; p_teodor, p_ines, pl_lantern_house, pre_quiet_signal |
| a1_05_first_descent | teodor | expedition faction covenant stages 2 chain q_first_descent | flags a1_03_customs_done, a1_04_lantern_done; rank 1 | a1_05_first_descent_done; p_achterberg, pre_antecedents |
| a1_06_ledger | pell | dialogue | flags a1_05_first_descent_done | a1_06_ledger_done; choice sets ilse_debt_paid (credits -2000) or ilse_debt_open; p_pell |
| a1_07_vigil | teodor | escort near(1) ships 2 | flags a1_06_ledger_done; rank 2 | a1_07_vigil_done, cinder_seen; rival cinder met; p_cinder, p_marrow |
| a1_08_static | ilse | battle near(1) waves 3 | flags cinder_seen; rank 2 | act1_done, has_fragment; pre_choir |
### Act II "Choir" (pick a patron). Rank 2-4. Patron set by b1 via `effects.patron` AND flags `patron_<fac>` AND the locked faction via `lock_<fac>` plus rep -40 on it. Pairs: concord locks hegemony; hegemony locks concord; combine locks freehold; freehold locks combine.
| id | giver | objective | requires | sets / codex |
|---|---|---|---|---|
| b1_four_doors | ilse | dialogue (two-level: pick pair, then patron) | flags act1_done; rank 2 | patron + patron_* + lock_*; b1_four_doors_done |
| b2_concord_terms | hale | dialogue (diplomacy, rep-gated choices) | patron concord; flags b1_four_doors_done | b2_route_done; p_hale, pl_halden_hall |
| b3_concord_convoy | hale | escort faction concord ships 3 | flags b2_route_done; patron concord | site1_open |
| b2_hegemony_muster | tamsin | dialogue | patron hegemony; flags b1_four_doors_done | b2_route_done; p_tamsin, p_korvath, pl_vantar_muster |
| b3_hegemony_picket | korvath | blockade frontier | flags b2_route_done; patron hegemony | site1_open |
| b2_combine_price | pell | dialogue (haggle) | patron combine; flags b1_four_doors_done | b2_route_done; pl_ostrava_exchange |
| b3_combine_dig | wick | expedition frontier stages 3 chain q_bought_dig | flags b2_route_done; patron combine | site1_open; p_wick |
| b2_freehold_charts | sorrel | dialogue | patron freehold; flags b1_four_doors_done | b2_route_done; p_sorrel, pl_dark_lane |
| b3_freehold_prize | brannock | board frontier ship pigeon | flags b2_route_done; patron freehold | site1_open; p_brannock, p_odo |
| b4_hollow_reed | teodor | expedition frontier stages 3 chain q_hollow_reed | flags site1_open; rank 3 | b4_done; pre_hollow_reed |
| b5_mothers_song | oyelaran | go to faction drift (dialogue-heavy debrief) | flags b4_done | b5_done; oyelaran_ally or oyelaran_wary; p_oyelaran, p_kesh, pl_hearthwheel, pre_silence_rumour |
| b6_long_throat | teodor | expedition frontier stages 3 chain q_long_throat | flags b5_done; rank 3 | b6_done; pre_long_throat |
| b7_lectern | ilse | expedition gate stages 4 chain q_lectern | flags b6_done; rank 4 | act2_done, has_translation; pre_lectern, pre_translation |
### Act III "Answer". Rank 4-5.
| id | giver | objective | requires | sets / codex |
|---|---|---|---|---|
| c1_the_sill | ilse | go to gate | flags act2_done, has_translation; rank 4 | c1_done, gate_seen; pre_gate, pl_sill, p_korvath |
| c2_favours | ilse | dialogue (three nodes of favours) | flags c1_done | c2_done; fleet_* flags: fleet_patron, fleet_covenant (rep covenant 20), fleet_drift (flag oyelaran_ally), fleet_ilse (flag ilse_debt_paid), fleet_mercs (credits 5000, costs 5000); hegemony_arrives unless patron hegemony; fleet_hegemony if patron hegemony |
| c3_last_question | cinder | dialogue (parley) | flags c2_done | c3_done; choices set cinder_promised / cinder_defied; rival cinder spared/insulted |
| c4_answer | ilse | battle gate waves 4 | flags c3_done | debrief ending choice sets `ending` + end_seal / end_open / end_faction; pre_lee unlocked by open or faction, pl_lee |
| c5_seal | teodor | dialogue | ending seal | campaign_complete |
| c5_open | oyelaran | dialogue | ending open | campaign_complete |
| c5_faction | ilse | dialogue (patron-aware branches) | ending faction | campaign_complete |

## Campaign chains (src/content/events/chains/campaign.ts), referenced by objectives
q_wreck (derelict), q_first_descent (ruins), q_bought_dig (ruins), q_hollow_reed (ruins), q_long_throat (ruins), q_lectern (ruins), plus campaign-adjacent q_cinder_wake (wild), q_second_voice (ruins), q_choir_static (any). Each has `tags: ['campaign']` and a `requires.flags` matching its act, and >= 3 steps with branching.

## Rivals (ids: callsign, faction, ship)
cinder "Cinder" ashen revenant | gutter "Gutter" (Dessa Rook) redwake marauder | longshot "Longshot" (Imre Vask) hegemony talon | tally "Tally" (Kessa Moir) combine dividend | halo "Halo" (Yara Quint) freehold minuteman | sexton "Sexton" (Thaddeus Voll) ashen mourner | needle "Needle" (Pim Arkwright) sable wasp | fathom "Fathom" (Brenna Tull) drift windjammer | gloss "Gloss" (Citrine Auberon) aurelian carrack | spark "Spark" (Lio Farran) cinder ember | maw "Maw" (Hesper Dunn) gravewind ravager

## Codex ids (103)
- Factions `f_<factionid>` x26: unlock by 'faction' key factionid ('start' for concord, independent).
- Makers `m_<id>` x10 (scrapline, dunmark, harbour-gear, kestrel-fab, orrin-ind, vael-dyn, meridian-eng, ostrava-house, lumen-atelier, aurelian-lab): unlock 'visit' key maker id.
- Stars `s_<slug>` x8: s_red_dwarf, s_orange, s_yellow, s_white, s_blue_giant, s_red_giant, s_white_dwarf, s_neutron: unlock 'scan' key = class string ('Red dwarf','Orange star','Yellow star','White star','Blue giant','Red giant','White dwarf','Neutron star').
- Commodities `c_<id>` x19 (food water biologics textiles medicine ferrous rareearth ice crystal alloys helium polymers machinery electronics luxuries arms relics glint blackice): food, water, ferrous, ice, textiles = 'start'; relics = 'relic'; the rest 'visit' key commodity id.
- Characters `p_<id>` x18: 'campaign' (setters in the tables above).
- Precursor `pre_*` x11: pre_antecedents, pre_relic_hum, pre_quiet_signal, pre_choir, pre_hollow_reed, pre_long_throat, pre_lectern, pre_translation, pre_silence_rumour, pre_gate, pre_lee: all 'campaign'. Extra sandbox precursor entries `pre_glyphs`, `pre_vaults`, `pre_echo`: 'relic' (3 more, total 14).
- Places `pl_*` x8: pl_lantern_house, pl_halden_hall, pl_vantar_muster, pl_ostrava_exchange, pl_dark_lane, pl_hearthwheel, pl_sill, pl_lee: 'campaign'.
Total 26+10+8+19+18+14+8 = 103.
