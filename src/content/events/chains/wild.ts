import type { EventChain } from '../../schema';

// Wild-surface and deep-space chains (M5, ISL-51). Flags set here are read here:
// lore_moss_hum, fav_graves_tended (w_hermit_choir), lore_lander_log (w_pilgrim_shuttle),
// fav_hiker_saved / fav_hiker_paid (w_hiker_returns), lore_comet_window (w_tail_race).
export const WILD_CHAINS: EventChain[] = [
  { id: 'w_ion_storm', title: 'The Wall of Static', where: 'wild', tags: ['storm', 'tense'], start: 'front',
    steps: [
      { id: 'front', title: 'The Wall of Static',
        text: 'An ion storm fills the whole forward view, violet at the edges, black in the middle. The lander is parked on a plateau below it. The storm is not moving, which is the worst thing it could be doing.',
        choices: [
          { label: 'Wait it out on the ground', outcomes: [
            { p: 0.6, text: 'Six hours of pinging hull plates. Then it thins and you work in the lull.', days: 1, next: 'lull' },
            { p: 0.4, text: 'A discharge finds the antenna mast and takes half the crew\'s hearing with it.', hull: 0.1, days: 1, next: 'lull' }] },
          { label: 'Map the storm edge for a safe run', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'Three probes die usefully. You get a clean corridor and a data log worth selling.', data: [120, 300], next: 'lull' }] },
          { label: 'Leave the surface at once', outcomes: [
            { p: 1, text: 'You lift out sideways with the storm behind you. Nobody calls it brave.', fuel: -3 }] }] },
      { id: 'lull', title: 'The Lull',
        text: 'Inside the eye the air is calm and every instrument agrees on one number: there is a metal seam under the plateau, charged like a battery. It may be worth a lot. It may also be the reason the storm is parked here.',
        choices: [
          { label: 'Core the seam quickly', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.65, next: 'wake', text: 'The rig pulls a fat plug of conductive ore before the wall closes again.', cargo: ['rareearth', 3, 6], credits: [600, 1400] },
            { p: 0.35, next: 'wake', text: 'The core arcs. The rig survives. Your eyebrows are a matter of record.', cargo: ['rareearth', 1, 2], hull: 0.15 }] },
          { label: 'Take readings only', outcomes: [
            { p: 1, next: 'wake', text: 'A tidy dataset, no excitement, and a very quiet flight home.', data: [150, 350] }] }] },
      { id: 'wake', title: 'Clear Air',
        text: 'The wall collapses into a few grey streamers. Instruments come back one at a time, each with an opinion. The comms panel then picks up a weak automated ping from a survey beacon the storm knocked flat.',
        choices: [
          { label: 'Reset the beacon', outcomes: [
            { p: 1, text: 'A ten-minute job. The owners send a thank-you that is mostly a form.', credits: [200, 500], rep: ['local', 2] }] },
          { label: 'Log the position and lift', outcomes: [
            { p: 1, text: 'You note it for someone with more patience.', data: [40, 100] }] }] },
    ] },

  { id: 'w_singing_moss', title: 'Moss That Hums Back', where: 'wild', tags: ['flora', 'eerie'], start: 'patch',
    steps: [
      { id: 'patch', title: 'Moss That Hums Back',
        text: 'A grey-green moss covers the valley floor to the knee. When the survey team speak, it answers a half-tone off. When they stop, it keeps answering for a count of nine. The geologist has stopped speaking.',
        choices: [
          { label: 'Record the hum', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scanner pulls a clean waveform. It looks like a very slow, very patient chord.', data: [100, 260], next: 'chord' }] },
          { label: 'Take a sample bag', outcomes: [
            { p: 0.7, text: 'The bag hums in the cargo bay all night. Nobody sleeps, but it sells.', cargo: ['biologics', 2, 4], next: 'chord' },
            { p: 0.3, text: 'The moss lets go of the sample so suddenly that someone falls over.', next: 'chord' }] },
          { label: 'Sing to it', outcomes: [
            { p: 1, text: 'It hums back in harmony. The geologist leaves the valley without his boots.', rep: ['local', 2], next: 'chord' }] }] },
      { id: 'chord', title: 'The Chord',
        text: 'Overlaid on the moss waveform, the instruments find a second, fainter pitch beneath the soil. It is steady and in tune with the moss. Whatever it is, it is older than the moss.',
        choices: [
          { label: 'Dig toward the pitch', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.55, next: 'bloom', text: 'Three metres down is a smooth black rod, humming. You photograph it, then bury it again, which feels correct.', data: [250, 600], credits: [800, 1800],
              effects: { setFlags: ['lore_moss_hum'], codex: ['pre_echo'] } },
            { p: 0.45, next: 'bloom', text: 'The hole floods with moss roots. The rig comes out tangled and sulking.', hull: 0.05 }] },
          { label: 'Log it and leave', outcomes: [
            { p: 1, next: 'bloom', text: 'You send the log to a university that will take nine years to read it.', data: [60, 140], effects: { setFlags: ['lore_moss_hum'] } }] }] },
      { id: 'bloom', title: 'The Valley Answers',
        text: 'Walking back to the lander, you hear the moss change pitch. It hums your footsteps now, a beat behind, and the whole valley seems to lean after you. The geologist is writing something he will not show anyone.',
        choices: [
          { label: 'Hum the last note back', outcomes: [
            { p: 1, text: 'The valley falls quiet, politely. Whatever it was waiting for, it has had it.', data: [50, 120], rep: ['local', 1] }] },
          { label: 'Lift off before it learns the engine', outcomes: [
            { p: 1, text: 'The moss hums the engine note back for a full minute after you are gone.', data: [30, 80] }] }] },
    ] },

  { id: 'w_lander_log', title: 'The Lander Nobody Claimed', where: 'wild', tags: ['wreck', 'melancholy'], start: 'wreck',
    steps: [
      { id: 'wreck', title: 'The Lander Nobody Claimed',
        text: 'A small lander lies on its side at the foot of a dune. The paint is old and the registry plate has been unbolted, on purpose. A cable runs from the hatch to a box wedged in the rocks.',
        choices: [
          { label: 'Follow the cable', outcomes: [
            { p: 1, text: 'The box is a field recorder, still logging wind speed to a ledger that nobody collects.', next: 'recorder' }] },
          { label: 'Strip the lander for parts', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.7, text: 'Good alloy, a working pump, and a pilot\'s cup with a chip in the rim.', cargo: ['alloys', 3, 6], credits: [400, 900], next: 'recorder' },
            { p: 0.3, text: 'The lander rolls as the last strut goes. Your rig is fine; your temper is not.', hull: 0.1, next: 'recorder' }] },
          { label: 'Leave it as it is', outcomes: [
            { p: 1, text: 'You touch the hull once, like a handshake, and walk back.', rep: ['local', 2] }] }] },
      { id: 'recorder', title: 'The Recorder',
        text: 'The recorder holds sixty years of weather. At the end of each month there is one line of text added by hand: a date, a coordinate, and "still here". The last entry is eleven days old.',
        choices: [
          { label: 'Copy the coordinates', outcomes: [
            { p: 1, next: 'ridge', text: 'They point to a ridge fourteen kilometres off. Somebody is still here.', data: [80, 200],
              effects: { setFlags: ['lore_lander_log'] } }] },
          { label: 'Add a line of your own', outcomes: [
            { p: 1, next: 'ridge', text: 'You write the date and "we saw". It is not much. It is more than the last sixty years got.', rep: ['local', 3],
              effects: { setFlags: ['lore_lander_log'], rep: { drift: 1 } } }] },
          { label: 'Take the recorder for scrap', outcomes: [
            { p: 1, text: 'It sells for a few hundred credits. Somewhere, a month will go unmarked.', credits: [200, 500], rep: ['local', -2] }] }] },
      { id: 'ridge', title: 'Fourteen Kilometres',
        text: 'The ridge has a tent, a stove and a woman in her eighties who watches you land like someone expecting a different ship. The recorder was her husband\'s, she says. The tea is not ready.',
        choices: [
          { label: 'Stay for tea', outcomes: [
            { p: 1, text: 'She talks about wind for an hour and sends you off with a flask and a coordinate you did not ask for.', days: 1, data: [60, 150], rep: ['local', 3] }] },
          { label: 'Offer her a lift to port', outcomes: [
            { p: 0.5, text: 'She says no, then asks if the stove can come too. It can.', rep: ['local', 2] },
            { p: 0.5, text: 'She says no, and means it. You leave rations on the step.', rep: ['local', 1] }] }] },
    ] },

  { id: 'w_settler_graves', title: 'Forty Cairns', where: 'wild', tags: ['graves', 'melancholy'], start: 'ridge',
    steps: [
      { id: 'ridge', title: 'Forty Cairns',
        text: 'A ridge above the landing zone is covered in stone cairns, each topped with a scrap of fabric, a spoon or a child\'s boot. A colony was here for one winter. The cairns outnumber the dwellings.',
        choices: [
          { label: 'Walk the rows and read the markers', outcomes: [
            { p: 1, text: 'Names, mostly. A few dates. One marker says only "He was right about the water".', next: 'vault' }] },
          { label: 'Scan under the stones', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'No hidden vaults. Just a hollow beneath the highest cairn that is too regular to be natural.', next: 'vault' }] },
          { label: 'Move on, respectfully', outcomes: [
            { p: 1, text: 'You do not stay. The wind does what wind does.', rep: ['local', 1] }] }] },
      { id: 'vault', title: 'The Cache',
        text: 'Under the highest cairn is a sealed tin box. Inside: seed packets, a ledger of debts, and a letter addressed to "whoever comes after".',
        choices: [
          { label: 'Take the seeds and the ledger', outcomes: [
            { p: 0.7, next: 'letter', text: 'The seeds are viable. A grower in the next port pays richly for a rare cultivar.', cargo: ['food', 3, 6], credits: [900, 1900], rep: ['local', -1] },
            { p: 0.3, next: 'letter', text: 'The seeds are dust. The ledger is real, and a distant relative pays for it.', credits: [300, 800] }] },
          { label: 'Reseal it and tend the cairns', outcomes: [
            { p: 1, text: 'You spend a day straightening stones. The letter goes back in, with a note of your own.', days: 1, rep: ['local', 4],
              effects: { setFlags: ['fav_graves_tended'], rep: { covenant: 2 } } }] }] },
      { id: 'letter', title: 'The Letter',
        text: 'The letter is short. It names a spring four days east, where the colony meant to move in the thaw. It says the winter was not the worst of it, and then does not say what was.',
        choices: [
          { label: 'Follow the directions to the spring', outcomes: [
            { p: 0.6, text: 'A clear spring, a ring of cold hearths and a good deal of unspent hope.', days: 2, data: [150, 350] },
            { p: 0.4, text: 'The spring is dry. You take readings of the nothing.', days: 2, data: [40, 100] }] },
          { label: 'Leave the letter unfollowed', outcomes: [
            { p: 1, text: 'Some things are addressed to people who never came. You are not sure you are one.', rep: ['local', 1] }] }] },
    ] },

  { id: 'w_claim_dispute', title: 'Two Flags on One Rock', where: 'wild', tags: ['mining', 'comic', 'tense'], start: 'rock',
    steps: [
      { id: 'rock', title: 'Two Flags on One Rock',
        text: 'A small iron moon has two claim flags planted four metres apart. One bears the Ironvein crest. The other is a Driftborn clan banner painted on a bedsheet. Both camps have asked you to witness. Both have brought snacks.',
        choices: [
          { label: 'Side with the Ironvein surveyors', outcomes: [
            { p: 1, text: 'Their paperwork is immaculate. The Driftborn camp is polite about it in a way that stays with you.', rep: ['ironvein', 4], next: 'seam' }] },
          { label: 'Side with the Driftborn clan', outcomes: [
            { p: 1, text: 'They were here first, they say, and a hand-drawn map proves it. The surveyors take notes on you.', rep: ['drift', 4], next: 'seam' }] },
          { label: 'Survey the moon properly', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The ore body runs under both flags. You tell both camps they are standing on one deposit.', data: [120, 280], next: 'seam' }] }] },
      { id: 'seam', title: 'The Seam',
        text: 'Whoever you favoured, the answer is the same: one rich seam, two crews, one set of drills. They want a proposal from the neutral party with the ship.',
        choices: [
          { label: 'Propose a split lease', outcomes: [
            { p: 0.6, next: 'signing', text: 'They hate it equally. That is a good sign. Both pay you a small fee.', credits: [900, 1600], rep: ['ironvein', 2] },
            { p: 0.4, next: 'signing', text: 'Both sides drop the proposal and shout at you together. Peace of a sort.', rep: ['drift', 2] }] },
          { label: 'Buy a stake yourself', cost: 1500, outcomes: [
            { p: 1, next: 'signing', text: 'You pay a small bond and take a thin slice of the seam. Both camps hate your name, equally.', cargo: ['ferrous', 6, 10], credits: [2000, 3600], rep: ['ironvein', -2] }] },
          { label: 'Leave them to it', outcomes: [
            { p: 1, text: 'Nobody thanks you. The snacks do not follow you either.' }] }] },
      { id: 'signing', title: 'The Signing',
        text: 'Both camps gather to sign something. The Ironvein clerk has a stamp. The Driftborn elder has a thumb and a pot of ink. They disagree about which one counts, and they have brought more snacks.',
        choices: [
          { label: 'Rule that both count', outcomes: [
            { p: 1, text: 'Both camps cheer, then read what they agreed to. It holds.', credits: [300, 700] }] },
          { label: 'Rule for the stamp', outcomes: [
            { p: 1, text: 'The clerk is vindicated. The elder is gracious, and counts the snacks.', rep: ['ironvein', 2] }] },
          { label: 'Rule for the thumb', outcomes: [
            { p: 1, text: 'The elder is vindicated. The clerk files a very long note.', rep: ['drift', 2] }] }] },
    ] },

  { id: 'w_ice_sheet', title: 'The Long Thin Ice', where: 'wild', tags: ['ice', 'rescue', 'tense'], start: 'crack',
    steps: [
      { id: 'crack', title: 'The Long Thin Ice',
        text: 'Across an ice sheet on a frozen ocean world, a tracked crawler sits tilted at an angle that will not hold. Three figures wave from beside it. The ice around the crawler is the colour of old bruises.',
        choices: [
          { label: 'Run a line from the lander', outcomes: [
            { p: 0.7, text: 'A rope, a sled and a lot of loud encouragement. All three make it across.', next: 'thanks' },
            { p: 0.3, text: 'The ice cracks. You get two of them across and the third is hauled out wet, furious and alive.', hull: 0.05, next: 'thanks' }] },
          { label: 'Probe the ice for a safe path', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'The probes map the thick ice. You walk the rescue in a clean line and nobody gets wet.', data: [80, 180], next: 'thanks' }] },
          { label: 'Radio for help and wait', outcomes: [
            { p: 1, text: 'Help is six days away. They are on their own, and they do not enjoy it.', rep: ['local', -3] }] }] },
      { id: 'thanks', title: 'Cold Gratitude',
        text: 'The three are prospectors. Their crawler holds a sealed core sample of deep ice, very old, with something dark in it. They want to give you the sample or sell it, not both.',
        choices: [
          { label: 'Take the sample as payment', outcomes: [
            { p: 1, next: 'dark', text: 'Eight thousand years of dust, trapped in a tube. A lab pays well to look at it.', cargo: ['ice', 4, 8], data: [180, 420] }] },
          { label: 'Ask for credits instead', outcomes: [
            { p: 1, next: 'dark', text: 'They pay from a tin. It is mostly coins.', credits: [1200, 2200], rep: ['local', 2] }] },
          { label: 'Refuse payment', outcomes: [
            { p: 1, next: 'dark', text: 'They write your ship name on the crawler\'s side in marker pen. It is a surprisingly good reputation.', rep: ['local', 5] }] }] },
      { id: 'dark', title: 'The Dark Thing',
        text: 'As you part, the youngest prospector holds up a photo of the core. The dark thing in the ice is a seed, or a bead, or a very small stone. She asks what you think it is.',
        choices: [
          { label: 'Say you do not know', outcomes: [
            { p: 1, text: 'She nods as if that was the right answer and tucks the photo away.', data: [50, 120], rep: ['local', 1] }] },
          { label: 'Guess it is a comet fragment', outcomes: [
            { p: 0.5, text: 'She writes it down, pleased. A lab later agrees, more or less.', data: [100, 240] },
            { p: 0.5, text: 'She writes it down. The lab later disagrees at length and in print.', rep: ['local', 1] }] }] },
    ] },

  { id: 'w_lava_survey', title: 'The Glass Field', where: 'wild', tags: ['lava', 'survey', 'tense'], start: 'field',
    steps: [
      { id: 'field', title: 'The Glass Field',
        text: 'A cooling lava plain is broken into black glass plates, each as big as a barn door. Between them, red cracks open and close like slow lids. The scanner says the heat map has changed twice since breakfast.',
        choices: [
          { label: 'Survey from orbit', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'A clean heat map and a rich vein of crystals in a ridge that has not cracked yet.', data: [150, 360], next: 'ridge' }] },
          { label: 'Walk the plates', outcomes: [
            { p: 0.55, text: 'The plates hold. You collect samples and a hot blister on every heel.', cargo: ['crystal', 2, 4], next: 'ridge' },
            { p: 0.45, text: 'A plate tilts, a crack opens and the team goes back up in a hurry.', hull: 0.1, next: 'ridge' }] },
          { label: 'Stay in orbit', outcomes: [
            { p: 1, text: 'You wave at the glass and fly on.' }] }] },
      { id: 'ridge', title: 'The Ridge',
        text: 'The ridge is clean glass over a pocket of volatile gas. The crystals inside are worth a month of wages. The ridge is also the shape of a cork.',
        choices: [
          { label: 'Core it with the rig', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.6, next: 'leaf', text: 'The rig bites in cleanly. Crystals come up warm and singing.', cargo: ['crystal', 4, 8], credits: [1200, 2600] },
            { p: 0.4, next: 'leaf', text: 'The cork pops. The rig is thrown clear and the team is thrown further.', hull: 0.25, cargo: ['crystal', 1, 3] }] },
          { label: 'Drill a relief hole first', cost: 400, outcomes: [
            { p: 0.9, next: 'leaf', text: 'A slow hiss of gas, then the ridge is safe. The haul is smaller than hoped, and nobody is dead.', cargo: ['crystal', 3, 5], credits: [600, 1200] },
            { p: 0.1, next: 'leaf', text: 'The hole ignites. It is very bright and entirely short.', hull: 0.15 }] }] },
      { id: 'leaf', title: 'The Pressed Leaf',
        text: 'Hours later the ridge is a black dent and the field has gone quiet. The team finds a plate of tea-coloured glass with a perfect leaf pressed inside it, older than the plain around it.',
        choices: [
          { label: 'Cut it free', outcomes: [
            { p: 0.7, text: 'It comes loose in one piece. A collector pays well for a leaf that should not exist.', credits: [500, 1100] },
            { p: 0.3, text: 'It splits along the leaf. Two halves are worth about one.', credits: [150, 400] }] },
          { label: 'Mark it for the next surveyor', outcomes: [
            { p: 1, text: 'You pin it to the map and leave it. The leaf has waited this long.', data: [60, 150], rep: ['local', 1] }] }] },
    ] },

  { id: 'w_skim_trouble', title: 'The Skim That Went Long', where: 'wild', tags: ['gas', 'tense', 'comic'], start: 'dive',
    steps: [
      { id: 'dive', title: 'The Skim That Went Long',
        text: 'A helium skim on a gas giant is meant to take four minutes. Your pilot has now spent nine. The ship is humming. The scoops are full. The altitude readout has started apologising.',
        choices: [
          { label: 'Burn out hard', outcomes: [
            { p: 0.6, text: 'The engines scream, the skin glows, and the sky lets go.', fuel: -4, next: 'climb' },
            { p: 0.4, text: 'A shear throws the ship about. You climb out, but not before the skin is scratched everywhere.', hull: 0.2, fuel: -4, next: 'climb' }] },
          { label: 'Dump half the scoop to lighten the load', outcomes: [
            { p: 1, text: 'A great white plume leaves the stern. The ship rises, and so does your temper.', cargo: ['helium', 2, 4], next: 'climb' }] },
          { label: 'Ride the current out slowly', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'You launch a probe ahead, find a calm stream, and ease along it. It takes an hour. It works.', days: 1, cargo: ['helium', 5, 9], next: 'climb' }] }] },
      { id: 'climb', title: 'Above the Cloud Tops',
        text: 'Clear of the storm, you find a passenger on the hull: a dead sensor drone from some old survey, lodged in the scoop housing, still blinking. Its memory is almost intact.',
        choices: [
          { label: 'Pull the drone and sell it', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, next: 'berth', text: 'A good unit. The vendor pays more than the helium was worth.', credits: [1000, 2200] }] },
          { label: 'Read its memory', outcomes: [
            { p: 0.7, next: 'berth', text: 'Nine years of cloud chemistry, wholly unpublished. A university will pay for it.', data: [200, 500] },
            { p: 0.3, next: 'berth', text: 'The drive wipes itself as you open it. Only the blinking remains.', rep: ['local', -1] }] },
          { label: 'Leave it and cut away', outcomes: [
            { p: 1, text: 'The drone drops into the clouds, still blinking.' }] }] },
      { id: 'berth', title: 'The Harbourmaster',
        text: 'At the next port the harbourmaster walks the length of your hull with a clipboard, sucking air through his teeth. He tallies the scoring, the scorching and one dent shaped suspiciously like a hand. He says there is a form for this.',
        choices: [
          { label: 'Fill in the form', outcomes: [
            { p: 1, text: 'Four pages, two stamps. The scars are recorded as "character" and the ship is cleared.', days: 1, rep: ['local', 2] }] },
          { label: 'Argue it is a feature', outcomes: [
            { p: 0.5, text: 'He laughs, which you did not expect, and waives the fee.', credits: [100, 300], rep: ['local', 1] },
            { p: 0.5, text: 'He does not laugh. The fee is doubled, and he adds a line about the hand.', rep: ['local', -1] }] }] },
    ] },

  { id: 'w_comet_tail', title: 'A Comet With Opinions', where: 'wild', tags: ['comet', 'eerie'], start: 'tail',
    steps: [
      { id: 'tail', title: 'A Comet With Opinions',
        text: 'A long-period comet has swung close, and its tail has a regular pulse in it, bright and dim and bright, like breath. The instruments call it solar wind. Your pilot calls it rude.',
        choices: [
          { label: 'Fly the tail and sample it', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'Probes thread the tail and return full. The pulse is real, and slow, and fifty-one days long.', data: [150, 380], next: 'nucleus' }] },
          { label: 'Fly the tail by hand', outcomes: [
            { p: 0.6, text: 'You collect ice and dust and a headache the size of a moon.', cargo: ['ice', 4, 8], next: 'nucleus' },
            { p: 0.4, text: 'Grit scours the hull as the tail brightens. You get out with some of your paint.', hull: 0.1, next: 'nucleus' }] },
          { label: 'Wave and keep clear', outcomes: [
            { p: 1, text: 'You log the sighting and carry on. The comet does not wave back.' }] }] },
      { id: 'nucleus', title: 'The Nucleus',
        text: 'The nucleus is a dark lump the size of a village. On one flank, under the ice, the scanner finds a smooth patch that does not belong. It is the size of a door.',
        choices: [
          { label: 'Cut into the patch', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.5, next: 'slow', text: 'A sealed hatch, empty, with the paint worn clean by ten thousand years of vacuum.', data: [300, 700], credits: [1500, 3200],
              effects: { setFlags: ['lore_comet_window'], codex: ['pre_glyphs'] } },
            { p: 0.5, next: 'slow', text: 'The ice shifts and the cut closes behind you. You come out with samples and a respectful distance.', cargo: ['ice', 6, 10], hull: 0.1,
              effects: { setFlags: ['lore_comet_window'] } }] },
          { label: 'Note the arrival date and leave', outcomes: [
            { p: 1, next: 'slow', text: 'You record the pulse and the orbit. In fifty-one days it will be back at the same point.', data: [100, 240],
              effects: { setFlags: ['lore_comet_window'] } }] }] },
      { id: 'slow', title: 'The Pulse Slows',
        text: 'On the way out the pulse in the tail changes. It slows, stretches, then settles into a new rhythm, as though it has noticed you. The pilot has stopped calling it rude. She has started calling it him.',
        choices: [
          { label: 'Log the change', outcomes: [
            { p: 1, text: 'The log shows a shift of eleven seconds. It will take someone a career to explain.', data: [120, 300] }] },
          { label: 'Fly clear and say nothing', outcomes: [
            { p: 1, text: 'You keep it to yourself. The pilot says goodnight to the comet. Nobody comments.', data: [30, 80] }] }] },
    ] },

  { id: 'w_stranded_hiker', title: 'One Hiker, No Ride', where: 'wild', tags: ['rescue', 'comic'], start: 'trail',
    steps: [
      { id: 'trail', title: 'One Hiker, No Ride',
        text: 'A lone figure waves from the top of a stone arch. They have a pack, a stick and a banner reading "NOT LOST". They look cheerful. They look as if they have been up there for some time.',
        choices: [
          { label: 'Land and ask what happened', outcomes: [
            { p: 1, text: 'Their shuttle left with the ship\'s manifest, and they were not on it. They have been walking the arch ever since.', next: 'ride' }] },
          { label: 'Scan the area first', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'There is no shuttle, no wreck and no camp. There is a very thorough set of boot prints in a circle.', data: [40, 120], next: 'ride' }] },
          { label: 'Wave and move on', outcomes: [
            { p: 1, text: 'The hiker keeps waving. The banner is still readable for several kilometres.', rep: ['local', -2] }] }] },
      { id: 'ride', title: 'The Ride',
        text: 'The hiker is a surveyor from a Helix field team, which should have been in this valley eight days ago. They need a lift and refuse to say what is in the pack, except that it is "boring and legal".',
        choices: [
          { label: 'Give them a lift', outcomes: [
            { p: 1, next: 'dropoff', text: 'They talk for three hours without a pause and tip you in rations and good grace.', days: 1, cargo: ['food', 2, 4], rep: ['helix', 5],
              effects: { setFlags: ['fav_hiker_saved'], rep: { helix: 2 } } }] },
          { label: 'Charge a fare', outcomes: [
            { p: 0.7, next: 'dropoff', text: 'They pay, a little crossly, and mention your name to nobody.', credits: [500, 1100], rep: ['helix', -2] },
            { p: 0.3, next: 'dropoff', text: 'They pay with a very fine sample of crystal, then tell the port authority you are a pirate.', cargo: ['crystal', 1, 3], rep: ['local', -3] }] },
          { label: 'Search the pack at gunpoint', outcomes: [
            { p: 1, text: 'It is rock samples, and one very good sandwich. You lose the sandwich and a friend.', rep: ['helix', -6] }] }] },
      { id: 'dropoff', title: 'The Drop-off',
        text: 'At the port the hiker steps down, shakes your hand and turns back at the foot of the ramp. There is a second pack, still on the arch, they say, and nobody is going back for it.',
        choices: [
          { label: 'Go back for the pack', outcomes: [
            { p: 0.7, text: 'One tent, one stove and a notebook of very honest weather. The hiker is delighted.', days: 2, data: [60, 140], rep: ['helix', 2] },
            { p: 0.3, text: 'The pack is gone. The banner remains, now reading "STILL NOT LOST".', days: 2, rep: ['local', 1] }] },
          { label: 'Wish them luck', outcomes: [
            { p: 1, text: 'They salute with the stick and vanish into the crowd.' }] }] },
    ] },

  { id: 'w_hiker_returns', title: 'A Note From the Arch', where: 'wild', tags: ['favour', 'helix', 'comic'],
    requires: { flags: ['fav_hiker_saved'], notFlags: ['fav_hiker_paid'] }, start: 'letter',
    steps: [
      { id: 'letter', title: 'A Note From the Arch',
        text: 'A courier drone finds you on a quiet moon. Inside is a note on Helix stationery: "The pack was boring and legal. Here is where the interesting bit is. Come alone, or with snacks."',
        choices: [
          { label: 'Follow the coordinates', outcomes: [
            { p: 1, text: 'Two days out you find a field camp with the hiker, now in a clean shirt and in charge.', days: 2, next: 'camp' }] },
          { label: 'Ignore the note', outcomes: [
            { p: 1, text: 'You file the note under things you will regret. The hiker, unbothered, finds another witness.', effects: { setFlags: ['fav_hiker_paid'] }, next: 'shrug' }] }] },
      { id: 'shrug', title: 'Another Witness',
        text: 'A month on, a port clerk hands you a postcard of a blue sinkhole. On the back: "We found someone else. Thanks for the idea. Your name is on the map, in small print."',
        choices: [
          { label: 'Frame it', outcomes: [
            { p: 1, text: 'It hangs in the galley. Everyone assumes you are famous somewhere.', rep: ['helix', 1] }] },
          { label: 'Bin it', outcomes: [
            { p: 1, text: 'You do not. You tuck it under the chart table, where it stays.', data: [40, 90] }] }] },
      { id: 'camp', title: 'The Field Camp',
        text: 'The camp is a dozen tents around a sinkhole full of pale blue pools. The Helix team has found a mineral spring whose water is a mild natural medicine. They need a ship and a witness. You are both.',
        choices: [
          { label: 'Carry a first load of the water', outcomes: [
            { p: 1, text: 'You take the first sealed load to the nearest port, and the buyer is glad to see you.', cargo: ['medicine', 4, 8], rep: ['helix', 6], credits: [1500, 3000],
              effects: { setFlags: ['fav_hiker_paid'] } }] },
          { label: 'Sell the location to a rival firm', outcomes: [
            { p: 0.7, text: 'The firm pays handsomely and then drains the sinkhole inside a month.', credits: [3500, 5000], rep: ['helix', -8],
              effects: { setFlags: ['fav_hiker_paid'] } },
            { p: 0.3, text: 'The firm takes your data, offers a handshake, and forgets the price.', rep: ['helix', -8],
              effects: { setFlags: ['fav_hiker_paid'] } }] },
          { label: 'Survey the sinkhole', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The pools are fed from a deep, clean aquifer. Helix names a ridge after you and then forgets which.', data: [300, 700], rep: ['helix', 4],
              effects: { setFlags: ['fav_hiker_paid'] } }] }] },
    ] },

  { id: 'w_hermit_choir', title: 'The Hermits of Basalt Hollow', where: 'wild', tags: ['hermit', 'eerie', 'melancholy'], start: 'smoke',
    steps: [
      { id: 'smoke', title: 'The Hermits of Basalt Hollow',
        text: 'Thin smoke rises from a crater with no landing pads, no beacon and no registry. A small colony lives down there: six dwellings, a goat pen, and a flag stitched from grey cloth. They ask you not to land closer.',
        choices: [
          { label: 'Land at the rim and ask to talk', outcomes: [
            { p: 0.7, text: 'They come up in pairs and answer slowly. They have not had a visitor in nineteen years.', next: 'circle' },
            { p: 0.3, text: 'They say nothing, take your offered rations and leave without a word.', cargo: ['food', 1, 1], rep: ['local', 1], next: 'circle' }] },
          { label: 'Mention the cairns on the ridge', requires: { flags: ['fav_graves_tended'] }, outcomes: [
            { p: 1, text: 'The eldest of them goes still. "You tended them?" She leads you down herself.', rep: ['covenant', 3], next: 'circle' }] },
          { label: 'Mention the hum in the moss', requires: { flags: ['lore_moss_hum'] }, outcomes: [
            { p: 1, text: 'They look at each other. "So someone else heard it." They lead you down at once.', next: 'circle' }] },
          { label: 'Fly on and leave them be', outcomes: [
            { p: 1, text: 'The hermits watch you go. One of them waves.' }] }] },
      { id: 'circle', title: 'The Circle',
        text: 'They sit in a ring around a flat basalt slab carved with symbols older than their colony. Each evening they hum one note, and each morning the stone hums it back. They want a recording that nobody else will hear.',
        choices: [
          { label: 'Record the hum for them', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, next: 'evening', text: 'They keep the recording, and give you a copy of the carving in return.', data: [250, 600], rep: ['local', 3] }] },
          { label: 'Trade for a copy of the carving', outcomes: [
            { p: 0.6, next: 'evening', text: 'They accept a ream of paper and a case of salt. You leave with a rubbing of the slab.', data: [200, 500], cargo: ['relics', 1, 1] },
            { p: 0.4, next: 'evening', text: 'They refuse. The slab is not for trade. They are quite kind about it.', rep: ['local', 1] }] },
          { label: 'Take the slab', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, text: 'The slab is cut loose in an hour. Behind you the hermits do not shout. They just stand there. It is the worst thing they could do.', cargo: ['relics', 2, 3], credits: [2000, 4000], rep: ['local', -6] }] }] },
      { id: 'evening', title: 'The Evening Note',
        text: 'You stay until the light goes. The hermits hum their single note, low and unhurried. The slab hums it back a half-second late, and for the first time you hear a third voice under both.',
        choices: [
          { label: 'Hum along with them', outcomes: [
            { p: 1, text: 'You get the note wrong twice and right once. Nobody minds. An old man pats your arm.', rep: ['local', 3] }] },
          { label: 'Record the third voice', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'It lasts nine seconds. The hermits ask you to keep it to yourself.', data: [200, 450], rep: ['local', 1] }] }] },
    ] },

  { id: 'w_pilgrim_shuttle', title: 'The Last Pilgrim Shuttle', where: 'wild', tags: ['pilgrim', 'eerie', 'melancholy'], start: 'drift',
    steps: [
      { id: 'drift', title: 'The Last Pilgrim Shuttle',
        text: 'A small shuttle drifts in an empty orbit, painted in the white and gold of a pilgrim fleet that vanished with its home port. The hatch is open. A string of paper lanterns is taped across the cockpit and still hangs straight.',
        choices: [
          { label: 'Board and look around', outcomes: [
            { p: 0.7, text: 'Eight cots, one log, one very old cat\'s bowl. The shuttle is clean and abandoned.', next: 'log' },
            { p: 0.3, text: 'A hatch on the far side bangs open and shut with the drift. You jump a little.', next: 'log' }] },
          { label: 'Scan the shuttle first', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'No hazards. One cold power cell and one sealed compartment behind the lanterns.', data: [60, 160], next: 'log' }] },
          { label: 'Tow it to port for salvage', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, text: 'A modest salvage fee and a story that annoys the harbourmaster.', credits: [800, 1500], rep: ['local', 1] }] }] },
      { id: 'log', title: 'The Pilgrim Log',
        text: 'The log is a pilgrim\'s diary, all in the same quiet hand. Each page notes a place where "the sound was heard". The last entry gives a heading and a promise: "We will wait where it ends."',
        choices: [
          { label: 'Cross-check against the recorder log', requires: { flags: ['lore_lander_log'] }, outcomes: [
            { p: 1, next: 'seal', text: 'The coordinates match the lander\'s ledger: "still here" is a place, and this fleet was going to it. You copy both.', data: [400, 900], credits: [1500, 3000],
              effects: { codex: ['pre_echo'] } }] },
          { label: 'Copy the route for a collector', outcomes: [
            { p: 1, next: 'seal', text: 'A pilgrim\'s route is an odd thing to own. A dealer in the old fleet\'s memorabilia pays gladly.', credits: [900, 2000], data: [100, 260] }] },
          { label: 'Leave the log aboard and hang a fresh lantern', outcomes: [
            { p: 1, next: 'seal', text: 'It is a small gesture. The shuttle turns slowly, as though it had waited for it.', rep: ['covenant', 4] }] }] },
      { id: 'seal', title: 'The Wax Seal',
        text: 'Behind the lanterns is a small compartment sealed with white pilgrim wax. Written on the lid: "Please leave the light on."',
        choices: [
          { label: 'Break the seal', outcomes: [
            { p: 0.6, text: 'A folded robe, a ring and pressed flowers. The ring pays. The flowers you keep.', credits: [400, 900] },
            { p: 0.4, text: 'Empty, except for a cup of dried tea. You close it again, embarrassed.', rep: ['covenant', 1] }] },
          { label: 'Leave it sealed and keep the light on', outcomes: [
            { p: 1, text: 'You wire a cell to the lantern string. It will burn a long while.', rep: ['covenant', 3] }] }] },
    ] },

  { id: 'w_tail_race', title: 'The Race to the Salt Flat', where: 'wild', tags: ['rival', 'tense', 'comic'], start: 'rival',
    steps: [
      { id: 'rival', title: 'Two Ships, One Landing Site',
        text: 'A rival ship, a Driftborn windjammer named Fathom, has set down on the same salt flat you were aiming for. The pilot relaxes on the ramp with a drink and a smile. In the middle of the flat is one bright cache.',
        choices: [
          { label: 'Share the site and split the cache', outcomes: [
            { p: 1, text: 'A rare thing: a truce at a cache. You split the find, share a flask of something, and part friendly.', credits: [800, 1600], rep: ['drift', 3], effects: { rival: { id: 'fathom', event: 'helped' } }, next: 'cache' }] },
          { label: 'Beat them to the cache', outcomes: [
            { p: 0.5, text: 'You reach it first. The pilot salutes, and drops the flask.', credits: [1500, 2800], effects: { rival: { id: 'fathom', event: 'robbed' } }, next: 'cache' },
            { p: 0.5, text: 'The pilot cuts across your path. Dust, a dented hull plate and a grin.', hull: 0.1, effects: { rival: { id: 'fathom', event: 'met' } }, next: 'cache' }] },
          { label: 'Use the comet timetable to arrive at low tide', requires: { flags: ['lore_comet_window'] }, outcomes: [
            { p: 1, text: 'The salt flat floods briefly with melt from the comet tail. You land on the dry ridge while Fathom waits on a wet one.', data: [150, 360], credits: [800, 1800], effects: { rival: { id: 'fathom', event: 'met' } }, next: 'cache' }] }] },
      { id: 'cache', title: 'The Cache',
        text: 'The bright thing is a drilled-in crate stamped with the crest of a long-gone prospecting guild. Inside: a rack of sample vials, a bottle of terrible liquor and a plaque that reads "We were here first. Sorry."',
        choices: [
          { label: 'Take the vials', outcomes: [
            { p: 1, next: 'ramp', text: 'The vials are priceless to a geologist and worthless to everyone else. You find the geologist.', cargo: ['rareearth', 3, 6], credits: [600, 1500] }] },
          { label: 'Take the plaque', outcomes: [
            { p: 1, next: 'ramp', text: 'It hangs in your cabin. Visitors ask about it, and you tell them, and they laugh and then do not.', rep: ['rimward', 2], data: [40, 100] }] },
          { label: 'Take the liquor', outcomes: [
            { p: 0.5, next: 'ramp', text: 'It is rather good. You sell the rest.', cargo: ['luxuries', 1, 3] },
            { p: 0.5, next: 'ramp', text: 'It is terrible. The crew finish it anyway, and morale improves.', rep: ['local', 1] }] }] },
      { id: 'ramp', title: 'Fathom Lifts',
        text: 'As you load up, Fathom\'s pilot strolls over with the drink, now empty, and asks what you took. Fathom is fuelled and ready. The pilot is in no hurry at all.',
        choices: [
          { label: 'Tell the truth', outcomes: [
            { p: 1, text: 'The pilot nods, says "fair", and lifts off. A good rival is worth keeping.', rep: ['drift', 2] }] },
          { label: 'Lie, badly', outcomes: [
            { p: 0.5, text: 'The pilot believes you, or is kind enough to pretend.', rep: ['drift', 1] },
            { p: 0.5, text: 'The pilot sees through you at once and tells every harbour on the way.', rep: ['drift', -2] }] }] },
    ] },
];
