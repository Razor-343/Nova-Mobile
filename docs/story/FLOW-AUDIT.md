# Campaign flow audit (ISL-61)

Trigger: the owner was stuck in Act I mission 2, "The Wrong Crate" (ISL-16): `Mount 2 expeditions in Vinkosgoum · 2/2`, *In progress*, no **Report in**.
Scope: all 28 missions in `src/content/campaign/act1.ts`, `act2.ts`, `act3.ts`. For each: the giver's text, the objective kind and target, the chain `where`, where the player reports in, and the `requires` flags. Then: can it be finished by the player path.

## The expedition model (one model for all six expedition missions)

* An expedition objective **is its chain**. The player mounts an expedition (`startExpedition`, `src/sim/game/expedition.ts`, the function the *Explore* / *Board the derelict* button calls) at a site whose type fits the chain's `where` (derelict hull, ruins) **in the objective's system**. The campaign chain runs there first.
* A **stage is one choice taken in that chain** (`onChainStep` in `chains.ts`, counted by `chainStep` in `campaign.ts`). The objective is **met when the chain ends**. `stages` is the minimum number of choices on any path through the chain; `tests/story/expedition-chains.test.ts` checks that for every expedition mission, so the counter always reads `stages` or more when the chain ends.
* An expedition anywhere else (wild ground, a ruin when the chain is a wreck, another system) runs ordinary events and counts for nothing.
* The campaign chain is held back until its mission is running and the player is in the objective's system (`onChainGate`), so a stray expedition cannot spend it. It also jumps the queue over an unrelated live chain at the same site type (`nextChain` `prefer`); the other chain waits and resumes afterwards.
* A site used up by earlier expeditions (derelict "Picked clean", ruins level 3, wild cool-down) stays open for the campaign's own expedition.
* Placement (`resolveExpedition`): the rule's system if it has a fitting place (derelict body or ruins site), else the nearest system that has one; for `near`, a seeded pick among the fitting systems in range first. The place is recorded in the progress record (`site`) and named in the objective text; any fitting place in the system works.
* Objective text names the action and the place, e.g. `Search the wreck Derelict Vinkosgoum Ar in Vinkosgoum (stage 1 of 2).` When met it reads `Ready to report: Ilse Varga is waiting to hear how it went.` plus `Report to Ilse Varga: press Report in.`; before that the card shows *Still to do: ...* (what is missing). The tag changes *In progress* to *Ready to report*. Targets of running missions are marked on the galaxy map and listed in the route panel of the selected system.

## Where the player reports in

Report in is not tied to a place: **Report in** appears on the running mission's card in a station's *Missions* tab and in the in-flight menu's *Missions* tab as soon as the objective is met. The debrief speaker may be somebody other than the giver (a1_02: Lindqvist, a1_05: Achterberg, a1_04: Ines); the text must not assume a location. One such assumption was found and fixed (a1_02, below).

## Mission table

Legend: **OK** = the pieces line up and the walker completes it through the player path. Fixes are in this PR unless marked "left".

| Mission | Giver | Objective (target) | Chain `where` | Requires | Finding | Fix |
|---|---|---|---|---|---|---|
| a1_01_dead_letter | ilse | deliver 2 t electronics, to a Concord site | - | none | OK. Cargo is added on accept, removed on arrival. | - |
| a1_02_wrong_crate | ilse | expedition, `near` 1 jump, 2 stages, q_wreck | derelict | a1_01 done | **Owner's bug.** (1) Any expedition counted a stage, so wild/ruins runs filled 2/2 while q_wreck never ran; the objective needs the chain too, so it could never be met. (2) The system was chosen without checking for a wreck: many systems have none (derelicts only exist in some systems). (3) An unrelated live derelict chain could block q_wreck. (4) Text said "Mount 2 expeditions", never "search the wreck". (5) The 30 % airlock trap ended the chain with no crate, yet the mission set `a1_relic`. (6) Brief said "one jump out" and the summary "A wreck one jump out", but the placement can be further when no wreck is that near. (7) Debrief opened with Lindqvist saying the player "brought that thing into my harbour", although Report in works anywhere. | Model above (1-3); text names place and action (4); trap now leads to a new `plate` step and on to `hold`, so every ending hands over 1-2 t relics (5, test); brief/summary/d_c say the wreck is "on your chart" (6); Lindqvist's line is now a hail about the crate "coming in" (7). **Left:** if the hold is full the relic cargo is dropped ("hold full" shown) but the flag is still set (no hold-space check added). |
| a1_03_customs | dray | dialogue | - | a1_relic, a1_02 done | OK. Reached only through a1_02, so it inherited the dead end. | - |
| a1_04_lantern | teodor | go, nearest Covenant site | - | a1_relic | Brief and summary sent the player to "Lantern House", a place that does not exist as a site (the nearest Covenant site is chosen and has a generated name). | Brief/summary say "one of our houses ... marked on your chart". The codex entry `pl_lantern_house` stays as lore. |
| a1_05_first_descent | teodor | expedition, covenant space, 2 stages, q_first_descent | ruins | a1_03, a1_04, rank 1 | Same counting/placement defects as a1_02 (needs a ruin in Covenant space; ruins are rare per system). | Model above; placement falls back to the nearest system with a ruin. |
| a1_06_ledger | pell | dialogue | - | a1_05 done | OK. | - |
| a1_07_vigil | teodor | escort 2 ships, `near` 1 | - | a1_06 done, rank 2 | OK. "the ruin" in the summary is flavour; the escort happens in the objective's system. | - |
| a1_08_static | ilse | battle 3 waves, `near` 1 | - | cinder_seen, a1_07 done, rank 2 | OK. | - |
| b1_four_doors | ilse | dialogue | - | act1_done, rank 2 | OK. Sets `patron_*` flags that b2/b3 and the q_bought_dig chain read. | - |
| b2_concord_terms | hale | dialogue | - | patron concord | OK. | - |
| b3_concord_convoy | hale | escort 3 ships to concord system | - | b2 done, patron concord | OK. | - |
| b2_hegemony_muster | tamsin | dialogue | - | patron hegemony | OK. "Vantar" is the muster's name in the dialogue only; no travel is asked. | - |
| b3_hegemony_picket | korvath | blockade, frontier system | - | b2 done, patron hegemony | OK. A system with somewhere to dock is chosen. | - |
| b2_combine_price | pell | dialogue | - | patron combine | OK. | - |
| b3_combine_dig | wick | expedition, frontier, 3 stages, q_bought_dig | ruins | b2 done, patron combine | Same expedition defects. Also the chain needs the `patron_combine` flag, set by b1. | Model above. |
| b2_freehold_charts | sorrel | dialogue | - | patron freehold | OK. | - |
| b3_freehold_prize | brannock | board the Pigeon, frontier | - | b2 done, patron freehold | OK. | - |
| b4_hollow_reed | teodor | expedition, frontier, 3 stages, q_hollow_reed | ruins | site1_open, rank 3 | Same expedition defects. | Model above. |
| b5_mothers_song | oyelaran | go, nearest Drift site | - | b4 done, rank 3 | Brief sent the player to "the Hearthwheel", which is not a site. | Brief/summary say "the nearest wheel of ours ... marked on your chart". |
| b6_long_throat | teodor | expedition, frontier, 3 stages, q_long_throat | ruins | b5 done, rank 3 | Same expedition defects. | Model above. |
| b7_lectern | ilse | expedition, gate system, 4 stages, q_lectern | ruins | b6 done, rank 4 | Same defects; the gate system needs a ruin. | Model above; falls back to the nearest system with one. |
| c1_the_sill | ilse | go, gate region | - | act2_done, has_translation, rank 4 | OK. | - |
| c2_favours | ilse | dialogue | - | c1 done | OK. | - |
| c3_last_question | cinder | dialogue | - | c2 done | OK. | - |
| c4_answer | ilse | battle 4 waves at the gate | - | c3 done | OK. Sets the ending through its debrief choices. | - |
| c5_seal / c5_open / c5_faction | teodor / oyelaran / ilse | dialogue | - | ending flag | OK. One per ending. | - |

## Item flags

`a1_relic` is the only flag that stands for something the player carries. It is set by a1_02's `onComplete` and read by a1_03, a1_04 and the chains q_first_descent and q_second_voice. After this PR every ending of q_wreck gives relics (`expedition-chains.test.ts`). The other flags set in missions (`has_fragment`, `has_translation`, `site1_open`, ...) are story facts, not items. Nothing else is held.

## Existing saves

`repairObjectives()` runs when a save is loaded (`migrateSave`, no version bump, save stays v8). For each active expedition objective: chain already finished -> met; no fitting place in its system -> re-resolved to the nearest system with one; counter ahead of the chain (old any-expedition counting) -> reset to 0 so the next fitting expedition runs the chain. The owner's state (`n = 2`, chain unseen, system without a wreck) is `tests/fixtures/owner-stuck-save.ts`; `expedition-flow.test.ts` loads it, checks the repair and plays on to Report in.

## What the tests cover

* `tests/story/walker.ts` plays expeditions through travel -> fitting place -> `startExpedition` -> chain choices. It no longer calls `startChain` or `campaignExpedition`. `campaign-walk.test.ts` reaches all three endings from five start systems. `main` has a single galaxy (fixed seed, 180 systems); seed and size parameters arrive with ISL-58, and the walker takes the start system as its only knob, so extending it is a loop.
* `expedition-flow.test.ts`: the owner's case (non-fitting expeditions count for nothing and the objective is still completable), placement and text for all six missions from four starts, chain gating and priority, trap outcome, repair of the stuck save.
* `e2e/campaign-flow.spec.ts`: Act I missions 1 and 2 through the UI, from accept to Report in.
