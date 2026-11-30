import type { EventChain } from '../../schema';

// Campaign chains: the multi-stage objectives of the main story, plus three campaign-adjacent ones.
// Mission flags are set by missions. The only flags set here are chain-scoped:
// wreck_listened, descent_sang, dig_audited, reed_walked, throat_hushed, lectern_read.
// Each is read inside this file (a choice `requires`), so none is set for nothing.
export const CAMPAIGN_CHAINS: EventChain[] = [
  // ---------------------------------------------------------------- Act I
  { id: 'q_wreck', title: 'The Courier\'s Wreck', where: 'derelict', tags: ['campaign'],
    requires: { flags: ['a1_01_dead_letter_done'] }, start: 'drift',
    steps: [
      { id: 'drift', title: 'The Courier\'s Wreck',
        text: 'Ilse\'s lead was good. The wreck is a courier hull, cold for years, spinning once every four minutes. Its cargo bay is intact. Something in it is warmer than the vacuum has any right to allow.',
        choices: [
          { label: 'Scan the cargo bay', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scan pulse goes in. A single crate in the bay answers with a tone you feel in your teeth, then goes quiet. Your team insists it was the scanner.', data: [60, 160], next: 'hold' }] },
          { label: 'Cut in through the airlock', outcomes: [
            { p: 0.7, text: 'The airlock gives up after a short argument. The bay is dark and the crate is easy to find: it is the only thing not covered in frost.', next: 'hold' },
            { p: 0.3, text: 'The lock was rigged to a pressure plate. Nobody on the courier firm was paid enough for that. The blast dents the ship and leaves the lock half open.', hull: 0.1, next: 'plate' }] },
          { label: 'Sit off the hull and listen first', outcomes: [
            { p: 1, text: 'An hour of open-channel silence, then a low pulse, once, as if the wreck had noticed you noticing it.', next: 'hum', effects: { setFlags: ['wreck_listened'] } }] }] },
      { id: 'plate', title: 'The Pressure Plate',
        text: 'The plate has spent its charge, but the lock is wedged half open and the cargo bay is right behind it. Ilse, on the link: "Do not give up now. It is only a door."',
        choices: [
          { label: 'Cut around the frame', outcomes: [
            { p: 1, text: 'Slow work with the torch, and a lot of frost. The bay opens and the crate is the only thing in it not covered in ice.', hull: 0.03, next: 'hold' }] },
          { label: 'Pry the lock the rest of the way', outcomes: [
            { p: 1, text: 'It gives with a crack that you feel through the deck. Inside, the crate sits where the scan said it would.', next: 'hold' }] }] },
      { id: 'hum', title: 'It Hums Back',
        text: 'The pulse repeats every few minutes. Each time your ship\'s scanner idles, the wreck pulses in step with it. Your engineer is trying not to look at the readout. Ilse\'s voice on the link says only: "Huh."',
        choices: [
          { label: 'Record it all and move in', outcomes: [
            { p: 1, text: 'The recording is clean and strange. Whatever answers, it answers your scanner and nothing else.', data: [150, 350], next: 'hold' }] },
          { label: 'Switch the scanner off and approach dark', outcomes: [
            { p: 0.8, text: 'The pulse stops. You reach the bay in silence, which is nearly as unsettling.', next: 'hold' },
            { p: 0.2, text: 'It stops, then restarts louder, and a panel lets go of its bolts. You get out with the ship in one piece.', hull: 0.08, next: 'hold' }] }] },
      { id: 'hold', title: 'The Crate',
        text: 'The crate is the size of a coffin and the colour of wet slate. No label, no seal, no courier tag. A faint warmth radiates off it. This is the wrong crate, and it is very much the right one.',
        choices: [
          { label: 'Crack it open', outcomes: [
            { p: 0.6, text: 'Inside lies a ring of pale metal, humming under the lamps. It brightens when your scanner sweeps it. You take it, and it takes your attention for the whole trip home.', cargo: ['relics', 1, 2], data: [200, 500] },
            { p: 0.4, text: 'The lid fights back with a static discharge. The ring inside is untouched. You are less so.', cargo: ['relics', 1, 1], hull: 0.1, data: [150, 400] }] },
          { label: 'Take it sealed, as found', outcomes: [
            { p: 1, text: 'You winch it aboard without opening it. It hums in the hold at the pitch of your own pulse. The cargo manifest has a new line: "crate, one, wrong."', cargo: ['relics', 1, 1], credits: [500, 1200] }] },
          { label: 'Cut the whole frame free for a clean salvage', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, text: 'The rig lifts the crate, its racking and half a bulkhead. The scrap pays for the fuel. The crate pays for everything else.', cargo: ['relics', 1, 2], credits: [900, 1800] }] }] }] },

  { id: 'q_first_descent', title: 'The First Descent', where: 'ruins', tags: ['campaign'],
    requires: { flags: ['a1_relic'] }, start: 'stair',
    steps: [
      { id: 'stair', title: 'The Stair',
        text: 'Brother Teodor\'s dig clings to the lip of a stair that runs down into the rock. Novices in grey coats string lamps along it. Sister Ines hands you a hard hat and a small, apologetic prayer card.',
        choices: [
          { label: 'Go down with the survey team', outcomes: [
            { p: 1, text: 'Two hundred steps, evenly spaced, each worn in the middle by feet no one has counted. At the bottom the lamps run out.', next: 'chamber' }] },
          { label: 'Join the novices at their evening hymn', outcomes: [
            { p: 1, text: 'You stand with eleven novices in the dark and hum a low note. A stranger in the stairwell hums it back. Nobody mentions that this is odd.', next: 'novices', effects: { setFlags: ['descent_sang'] } }] },
          { label: 'Fly a probe down first', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'The probe returns a map and a recording. Teodor listens to it twice, then asks quietly if he may keep a copy.', data: [200, 450], next: 'chamber' }] }] },
      { id: 'novices', title: 'What the Novices Know',
        text: 'The hymn leaves the stairwell warm. Sister Ines says the note has a second line, a counter-melody no one has managed to sing, and that the novices have been trying for a year.',
        choices: [
          { label: 'Try the second line', outcomes: [
            { p: 0.5, text: 'You get four bars. The wall at the foot of the stair brightens along a seam and a passage opens. The novices sit down hard.', next: 'chamber', data: [150, 350] },
            { p: 0.5, text: 'You get it wrong, loudly. A far-off door shudders. Ines assures you it was already loose.', hull: 0.05, next: 'chamber' }] },
          { label: 'Record them singing and keep out of it', outcomes: [
            { p: 1, text: 'The recording is better than anything the dig has so far. Teodor thanks you with the gentle precision of a man writing a receipt.', data: [200, 500], rep: ['covenant', 3], next: 'chamber' }] }] },
      { id: 'chamber', title: 'The Lower Chamber',
        text: 'The stair ends in a round chamber with a low shelf of relics around its wall. In the middle stands a bowl-shaped basin, dry as bone. Teodor says it looks like a thing meant to be filled, though not with water.',
        choices: [
          { label: 'Sing the novices\' note into the basin', requires: { flags: ['descent_sang'] }, outcomes: [
            { p: 0.8, text: 'The basin fills with pale light and gives it back in three voices. When it fades a shelf slides out with sealed cases. Teodor weeps and apologises for weeping.', cargo: ['relics', 2, 4], data: [300, 700], rep: ['covenant', 5] },
            { p: 0.2, text: 'The basin hums back, and then something in the stair settles with a crack. You leave quickly, with what you can carry.', cargo: ['relics', 1, 2], hull: 0.1 }] },
          { label: 'Scan the basin', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The basin pulses at your scanner exactly as the wreck did. Ines goes grey. You pack up the data very gently.', data: [400, 900], cargo: ['relics', 1, 2] }] },
          { label: 'Take what is on the shelves and go', outcomes: [
            { p: 0.7, text: 'The shelves yield a good hold of relics. Teodor watches you load them with the face of a man filing a complaint with heaven.', cargo: ['relics', 2, 3], rep: ['covenant', -3] },
            { p: 0.3, text: 'The shelf is a trap of the dull, mechanical kind. A weight drops, the team scatters, and one rover does not make it.', cargo: ['relics', 1, 1], hull: 0.12 }] }] }] },

  // ---------------------------------------------------------------- Act II
  { id: 'q_bought_dig', title: 'The Bought Dig', where: 'ruins', tags: ['campaign'],
    requires: { flags: ['patron_combine'] }, start: 'briefing',
    steps: [
      { id: 'briefing', title: 'The Line Items',
        text: 'Odalys Wick meets you at the site with a tablet. The dig has a schedule, a headcount and a budget. The headcount includes you. The budget includes the cost of hiring you, itemised, and a line called "wonder, allowance for".',
        choices: [
          { label: 'Sign the work order as written', outcomes: [
            { p: 1, text: 'Wick takes the signature and a small breath. "Thank you. That saves forty minutes of explaining what you have just agreed to."', next: 'trench' }] },
          { label: 'Read the whole ledger first', outcomes: [
            { p: 1, text: 'Page nine lists a clause that makes any find over a set value the property of a Combine subsidiary before it leaves the ground. Wick is delighted you noticed. She has seen two people sign it unread.', next: 'audit', effects: { setFlags: ['dig_audited'] } }] },
          { label: 'Walk the site before agreeing to anything', outcomes: [
            { p: 1, text: 'The trench is neat, the crew efficient, and every tool is tagged with a barcode. A shovel has a depreciation schedule.', next: 'trench' }] }] },
      { id: 'audit', title: 'Amending the Clause',
        text: 'You mark page nine. Wick consults a second tablet, a third, and a man on a radio. The Combine will, in principle, amend. Pell\'s office wants a small fee for the time taken to be difficult.',
        choices: [
          { label: 'Pay the amendment fee', cost: 600, outcomes: [
            { p: 1, text: 'The clause is struck. Wick stamps it with a stamp that has clearly never been used. The dig now pays you a share, in writing.', rep: ['combine', 3], next: 'trench' }] },
          { label: 'Leave it and carry on', outcomes: [
            { p: 1, text: 'You carry on. The clause is still there, patient as a tax.', next: 'trench' }] }] },
      { id: 'trench', title: 'The Trench',
        text: 'Day three. The crew has cut down to a ribbed floor of dark metal. A seam runs along the middle, wide enough for a hand. The foreman wants to know if breaking the seam is a billable event or an act of regret.',
        choices: [
          { label: 'Open the seam with the survey rig', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.7, text: 'The seam yields a long shelf of relics, laid out like place settings. Wick tags each one before it reaches daylight.', cargo: ['relics', 2, 4], next: 'handover' },
            { p: 0.3, text: 'The seam pops and takes the rig\'s clamp with it. The relics are fine. The paperwork for the clamp is not.', cargo: ['relics', 1, 2], hull: 0.1, next: 'overrun' }] },
          { label: 'Scan the seam and let the crew dig by the map', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The map shows the seam is a door and the door is hinged. A careful crew opens it without breaking anything. Wick looks nearly moved.', data: [300, 800], next: 'handover' }] },
          { label: 'Push the schedule: dig through the night', outcomes: [
            { p: 0.5, text: 'The night shift hits a chamber two days early. The overtime is itemised in your name.', cargo: ['relics', 2, 3], next: 'overrun' },
            { p: 0.5, text: 'The night shift hits nothing, and a cable-lamp, and a worker\'s ankle. The schedule slips a day.', days: 1, next: 'handover' }] }] },
      { id: 'overrun', title: 'The Overrun',
        text: 'The budget is in the red. Wick presents the overrun as a short slide deck. The deck concludes that the overrun is, regrettably, yours. She says she does not enjoy this part, and the deck has a font to prove it.',
        choices: [
          { label: 'Pay the overrun from your own pocket', cost: 900, outcomes: [
            { p: 1, text: 'Wick files it with a speed that suggests practice. In return, the Combine adds a bonus line: "goodwill, one unit."', rep: ['combine', 4], next: 'handover' }] },
          { label: 'Argue it is a Combine overrun, not yours', outcomes: [
            { p: 0.5, text: 'Wick relents, tiredly, on the grounds that the argument costs more than the overrun. A rare victory.', rep: ['combine', 2], next: 'handover' },
            { p: 0.5, text: 'She does not relent. The overrun is noted against your standing. She sends flowers.', rep: ['combine', -3], next: 'handover' }] }] },
      { id: 'handover', title: 'The Handover',
        text: 'The final inventory. Every relic is counted, photographed and bagged. Wick reads the count out twice. A last crate sits unlogged by the door, because the barcode printer has run out of paper.',
        choices: [
          { label: 'Report the unlogged crate', outcomes: [
            { p: 1, text: 'Wick looks at the crate, at you, and at the tablet. "That is the most expensive honesty I have ever been shown." A bonus appears.', credits: [900, 1800], rep: ['combine', 5] }] },
          { label: 'Quietly keep the crate', outcomes: [
            { p: 0.6, text: 'It is full of small, plain relics. Nobody notices. You feel like a line item that has learned to hide.', cargo: ['relics', 2, 3] },
            { p: 0.4, text: 'Wick counts the crates again, twice, and says nothing. Your price goes up on the next ledger.', cargo: ['relics', 2, 3], rep: ['combine', -5] }] },
          { label: 'Invoke your audit and take your share', requires: { flags: ['dig_audited'] }, outcomes: [
            { p: 1, text: 'The amended clause entitles you to a share of everything over the threshold. Wick pays it with the air of someone watching a good plan work against her.', credits: [1500, 3000], cargo: ['relics', 1, 2], rep: ['combine', 3] }] }] }] },

  { id: 'q_hollow_reed', title: 'The Hollow Reed', where: 'ruins', tags: ['campaign'],
    requires: { flags: ['site1_open'] }, start: 'threshold',
    steps: [
      { id: 'threshold', title: 'The Threshold',
        text: 'The first deep ruin is a long hall under a dune of black glass. Its doorway is wide as a street and shaped like the mouth of a reed pipe. Teodor\'s team calls it the Hollow Reed. The wind through the entrance has a pitch.',
        choices: [
          { label: 'Walk straight in', outcomes: [
            { p: 1, text: 'The pitch rises as you pass the first ribs of the roof, then settles. Your own footsteps come back from the walls as a third voice.', next: 'hall' }] },
          { label: 'Send probes down the side passage first', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'Probes thread a side passage and return the plan of a vast chamber, with a long straight line along its floor. Teodor taps the line: "A path." No one disagrees.', data: [250, 600], next: 'annex' }] },
          { label: 'Anchor a relay beacon in the doorway', outcomes: [
            { p: 0.8, text: 'The beacon locks on and the hall hums in sympathy. Your link to the ship is clean as a bell.', data: [80, 200], next: 'hall' },
            { p: 0.2, text: 'The beacon rings, in a wrong key, and a lintel drops a slab behind you. You dig out.', hull: 0.08, next: 'hall' }] }] },
      { id: 'annex', title: 'The Annex',
        text: 'The side passage ends in a small room of niches, each holding a pale rod the length of an arm. Eleven are present. A twelfth niche is empty, and polished, as if lately vacated.',
        choices: [
          { label: 'Take the rods', outcomes: [
            { p: 0.7, text: 'They are lighter than they look and warm to the touch. You pocket six and leave the rest.', cargo: ['relics', 2, 4], next: 'hall' },
            { p: 0.3, text: 'The rods ring the moment you lift them. The hall beyond answers, and a dozen fine cracks run up the roof.', cargo: ['relics', 1, 2], hull: 0.1, next: 'hall' }] },
          { label: 'Leave them in their niches and photograph all twelve', outcomes: [
            { p: 1, text: 'The photographs are worth more to Teodor than the rods would have been. He says so with great restraint.', data: [300, 700], rep: ['covenant', 4], next: 'hall' }] }] },
      { id: 'hall', title: 'The Singing Hall',
        text: 'The hall is a kilometre long. As you walk, the floor sounds a note beneath each step, and the notes stack. Walk quickly and it is noise. Walk slowly and it begins to sound like a tune, with gaps.',
        choices: [
          { label: 'Walk it slowly, end to end', outcomes: [
            { p: 1, text: 'Forty minutes. The tune is a phrase, then silence, then the phrase again, with a new gap. By the end you know where the gaps are.', next: 'walk', effects: { setFlags: ['reed_walked'] } }] },
          { label: 'Take the shortest line to the far door', outcomes: [
            { p: 0.7, text: 'Noise and more noise. The far door is plain and does not open. The hall seems unimpressed.', next: 'core' },
            { p: 0.3, text: 'A floor panel gives way at speed. You land well and ruin a boot.', hull: 0.06, next: 'core' }] },
          { label: 'Map the notes from the doorway', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scanner reads the whole floor as one instrument, three hundred keys wide. Someone needs to play it. You send the file ahead.', data: [400, 900], next: 'core' }] }] },
      { id: 'walk', title: 'The Gaps',
        text: 'You stop on the fourth gap. The hall waits. Teodor whispers that Covenant tradition says a prayer is not finished until the listener answers. Sister Ines whispers back that the hall might be the one waiting for an answer.',
        choices: [
          { label: 'Hum the missing note', outcomes: [
            { p: 0.7, text: 'The floor fills the gap. The far door slides open along a hairline you had not seen. The hall seems to approve.', data: [300, 700], next: 'core' },
            { p: 0.3, text: 'It fills the gap with something louder than your note. Dust falls. The door opens anyway, reluctantly.', hull: 0.08, next: 'core' }] },
          { label: 'Stand silent and let it finish', outcomes: [
            { p: 1, text: 'The hall waits for a long while, then fills the gap itself, once, and the door opens. Teodor writes down that you have a gift. Ines writes that you have patience, which is rarer.', rep: ['covenant', 3], next: 'core' }] }] },
      { id: 'core', title: 'The Reed\'s Heart',
        text: 'At the far end sits a single slab, a metre across, with grooves in it like an open score. No words, no translation. The choir sites do not give out meaning at once. They are patient with those who walk the whole length.',
        choices: [
          { label: 'Play back the notes you walked', requires: { flags: ['reed_walked'] }, outcomes: [
            { p: 1, text: 'The slab warms and the grooves light in order. A set of relics rises through its surface like a held breath. It is not a translation, only a promise of one.', cargo: ['relics', 3, 5], data: [500, 1100], rep: ['covenant', 5], effects: { codex: ['pre_hollow_reed'] } }] },
          { label: 'Copy the slab with every instrument you have', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scan is clean. It will take someone years to read, and they will need the first fragment you have not found yet.', data: [700, 1400], effects: { codex: ['pre_hollow_reed'] } }] },
          { label: 'Cut the slab out and take it', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.5, text: 'The slab comes free, whole and surprisingly light. The hall hums, once, in a lower key than before.', cargo: ['relics', 3, 6], effects: { codex: ['pre_hollow_reed'] } },
            { p: 0.5, text: 'It splits along a grain nobody saw. Half the slab, a lot of dust and a rap from the ceiling.', cargo: ['relics', 1, 3], hull: 0.15, effects: { codex: ['pre_hollow_reed'] } }] }] }] },

  { id: 'q_long_throat', title: 'The Long Throat', where: 'ruins', tags: ['campaign'],
    requires: { flags: ['b5_done'] }, start: 'rim',
    steps: [
      { id: 'rim', title: 'The Rim',
        text: 'The second deep ruin is a shaft in the ground, a kilometre across and shaped like a throat: smooth, ribbed and slightly narrowing. Dr Noor Achterberg has set instruments around the rim and greets you with a clipboard.',
        choices: [
          { label: 'Go down at once', outcomes: [
            { p: 1, text: 'Achterberg says it is unwise, on principle, and writes down the time you left.', next: 'descent' }] },
          { label: 'Help set up Achterberg\'s instruments', outcomes: [
            { p: 1, text: 'You spend a morning levelling tripods. Achterberg shows you a trace: the shaft draws breath once every eleven hours, and the next is soon.', next: 'instruments' }] },
          { label: 'Fly a probe down the shaft', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'The probe sinks for six minutes, goes quiet, then reports a floor, and a larger shape beside it that might be a door. Or a hand.', data: [250, 650], next: 'descent' }] }] },
      { id: 'instruments', title: 'Achterberg\'s Readings',
        text: 'The shaft inhales, and every needle swings toward the bottom. Achterberg whispers the numbers like a hymn. She says anything that makes noise on the way down will be heard from below.',
        choices: [
          { label: 'Agree to descend quietly', outcomes: [
            { p: 1, text: 'She lends you padded boots and a cable of dull cloth. "For the record, I did not advise this either." She seems cheerful about it.', data: [100, 300], rep: ['vesper', 3], next: 'descent' }] },
          { label: 'Ask for her recordings in exchange for your results', outcomes: [
            { p: 1, text: 'A fair trade. Her recordings are better organised than your results will be.', data: [250, 600], next: 'descent' }] }] },
      { id: 'descent', title: 'The Descent',
        text: 'The rope descends into the dark. The walls are ribbed like a windpipe and slick with something that is not water. Far below, a cold light shifts. Above, thin on the wind, comes the whine of other ships\' engines.',
        choices: [
          { label: 'Kill the engines and the lamps, descend by feel', outcomes: [
            { p: 1, text: 'You go down in silence. The shaft seems to notice, and approves. The whining above grows and then passes.', next: 'hunters', effects: { setFlags: ['throat_hushed'] } }] },
          { label: 'Descend fast on the winch, lamps blazing', outcomes: [
            { p: 0.7, text: 'You reach the lower terrace in minutes, bright as a lantern. Somebody up top has certainly noticed.', next: 'hunters' },
            { p: 0.3, text: 'A rib of the throat flexes and shuts like a lip. The winch screams. You are out, and badly shaken.', hull: 0.12, next: 'hunters' }] },
          { label: 'Descend slowly, keeping the lamps low', outcomes: [
            { p: 1, text: 'Slow work. At the bottom there is a floor of fine grey sand, and beyond it a pale arch, the colour of a held note.', next: 'bottom' }] }] },
      { id: 'hunters', title: 'Cinder\'s Hunters',
        text: 'Three ships of the Ashen Court hold the rim above. At the terrace stands a single figure in a hooded suit: Cinder. She says nothing at first. Then, quietly: "Her instruments were not the problem. The ruin is. Turn back."',
        choices: [
          { label: 'Slip past while they search above', requires: { flags: ['throat_hushed'] }, outcomes: [
            { p: 1, text: 'Cinder looks straight at where you are hiding, then at the wall. She lets you pass. "I will remember this," she says, to no one.', next: 'bottom', effects: { rival: { id: 'cinder', event: 'met' } } }] },
          { label: 'Talk to her, and listen', outcomes: [
            { p: 0.6, text: 'She tells you how her survey crew died: they answered the ruin, and it answered them. She does not ask you to believe. You do not say you do.', next: 'bottom', effects: { rival: { id: 'cinder', event: 'met' } }, rep: ['ashen', 2] },
            { p: 0.4, text: 'She hears you out and shakes her head. Her second, Deacon Marrow, escorts you to the terrace with exquisite courtesy.', next: 'bottom', effects: { rival: { id: 'cinder', event: 'met' } } }] },
          { label: 'Break off and get the team out of the shaft', outcomes: [
            { p: 0.7, text: 'The climb is brutal and the exit clean. The hunters let you go, without comment. You are alive and without a result.', data: [100, 250], effects: { rival: { id: 'cinder', event: 'fled' } } },
            { p: 0.3, text: 'A warning shot clips the cable. You come out with a bent ship and a bad opinion of the Ashen Court.', hull: 0.12, effects: { rival: { id: 'cinder', event: 'fled' } } }] }] },
      { id: 'bottom', title: 'The Pale Arch',
        text: 'The arch stands alone in the sand. Inside, a hall of seated stone figures with no faces face a lectern-shaped wall. Achterberg\'s needles have all gone to the same mark. Somewhere above you, the shaft exhales.',
        choices: [
          { label: 'Record every figure and the wall', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scan is long and clean. The figures are the shape of a choir. The wall is a text no one has read, with twelve carved gaps for something to be set into.', data: [700, 1400], cargo: ['relics', 1, 2], effects: { codex: ['pre_long_throat'] } }] },
          { label: 'Take what lies on the figures\' laps', outcomes: [
            { p: 0.7, text: 'Each figure holds a small relic, and you take four. When you climb out the shaft inhales, as if sorry to see you go.', cargo: ['relics', 3, 5], effects: { codex: ['pre_long_throat'] } },
            { p: 0.3, text: 'The shaft exhales as you lift the fourth. The climb out is fast and ugly.', cargo: ['relics', 2, 3], hull: 0.15, effects: { codex: ['pre_long_throat'] } }] },
          { label: 'Sit with the figures a while and listen', outcomes: [
            { p: 1, text: 'You sit for an hour. The hall hums the same phrase the Reed did, shifted a fifth. Achterberg will want that, very much.', data: [400, 900], rep: ['vesper', 4], effects: { codex: ['pre_long_throat'] } }] }] }] },

  { id: 'q_lectern', title: 'The Lectern', where: 'ruins', tags: ['campaign'],
    requires: { flags: ['b6_done'] }, start: 'approach',
    steps: [
      { id: 'approach', title: 'The Approach',
        text: 'The third ruin lies near the Sill, in open vacuum: a flat slab larger than a station, set with a ring of pillars. In the middle stands a stone shaped like a lectern. Ilse\'s voice on the link: "Well. That is hard to take for anything else."',
        choices: [
          { label: 'Fly in low between the pillars', outcomes: [
            { p: 0.75, text: 'The pillars hum a long way off, and you thread them like a needle. You touch down without a scratch.', next: 'court' },
            { p: 0.25, text: 'A pillar takes a swing at the wing. You land hard, and Ilse says something unrepeatable.', hull: 0.1, next: 'court' }] },
          { label: 'Scan the ring from a distance', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The ring shows twelve pillars and a thirteenth, shorter, in the middle. The lectern, then, sits on a base that goes deep. You choose a safe landing line.', data: [300, 800], next: 'court' }] },
          { label: 'Land at the rim and walk in', outcomes: [
            { p: 1, text: 'A pleasant walk, if you ignore the lack of air. The pillars hum above your suit radios like a very large insect.', next: 'court' }] }] },
      { id: 'court', title: 'The Pillar Court',
        text: 'Between the pillars the slab is bare, apart from marks of old impacts. Something has been here before you, and failed. A broken mechanical frame, a long-dead rig of Ashen make, lies cracked at the foot of the nearest pillar.',
        choices: [
          { label: 'Cross the court quickly', outcomes: [
            { p: 0.6, text: 'Nothing moves. The lectern sits ahead, unbothered.', next: 'lectern' },
            { p: 0.4, text: 'Something wakes: a low sentry, a squat machine, the shape of a bell. It bars the way and waits.', next: 'sentry' }] },
          { label: 'Search the Ashen rig for what went wrong', outcomes: [
            { p: 1, text: 'Its logs end mid-sentence: "stand clear, we are going to touch the". Nothing else. The sentry in the rig\'s memory is plain enough.', data: [150, 400], next: 'sentry' }] },
          { label: 'Probe the court for a path', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'A probe finds a stable line across and a hidden sentry. It comes back unhurt. The sentry does not move.', data: [200, 500], next: 'lectern' }] }] },
      { id: 'sentry', title: 'The Bell',
        text: 'The sentry is the size of a small van. It rings softly, as though asking. It does not attack. It only blocks the way and rings again, patient, the way a doorman waits for a name.',
        choices: [
          { label: 'Answer with the Reed\'s phrase', outcomes: [
            { p: 0.7, text: 'It stops ringing. It steps aside with a sound like a drawer sliding shut. The lectern comes into view.', next: 'lectern', data: [200, 500] },
            { p: 0.3, text: 'It rings louder, and the court trembles. After a long moment it steps aside, unconvinced.', hull: 0.08, next: 'lectern' }] },
          { label: 'Cut it down with the rig\'s cutters', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.6, text: 'It breaks like a dropped bell, in three clean pieces. The pieces are worth a good deal, and you will think about it later.', cargo: ['relics', 2, 4], next: 'lectern' },
            { p: 0.4, text: 'It breaks the cutter and part of your shoulder. It falls, finally. The ringing goes on in your ears.', hull: 0.12, cargo: ['relics', 1, 2], next: 'lectern' }] }] },
      { id: 'lectern', title: 'The Lectern',
        text: 'Closer, the lectern is carved from a single stone, with a slanted top covered in text. Real text, fine as a line of seed. Ilse breathes in. "Tell me you are recording." Behind you, the pillars hum their one long note.',
        choices: [
          { label: 'Read it aloud, as the Reed taught you', requires: { flags: ['reed_walked'] }, outcomes: [
            { p: 1, text: 'You read it in the hall\'s own cadence. The lectern lights, line by line, and begins to answer in plain syllables you recognise a half-second before you understand them.', next: 'copy', effects: { setFlags: ['lectern_read'] }, data: [300, 700] }] },
          { label: 'Copy the text with every instrument', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The copy takes an hour and fills a full memory block. It is not yet a reading. It is a very good map of one.', next: 'copy', data: [500, 1000], effects: { setFlags: ['lectern_read'] } }] },
          { label: 'Touch the stone, as the Ashen crew did', outcomes: [
            { p: 0.5, text: 'The stone is warm. Letters rise to meet your hand, and the text opens like a book.', next: 'copy', effects: { setFlags: ['lectern_read'] } },
            { p: 0.5, text: 'The stone is warm, then very warm. You are thrown back across the court, and the text blinks once, offended.', hull: 0.15, next: 'copy', effects: { setFlags: ['lectern_read'] } }] }] },
      { id: 'copy', title: 'The Fragments Fit',
        text: 'The text in front of you and the fragments you carry from the Reed and the Throat begin to align. The holes in the lectern\'s text are the shape of twelve things you already own. Ilse reads the numbers out, very slowly.',
        choices: [
          { label: 'Fit the fragments in order', outcomes: [
            { p: 1, text: 'They click into place one by one. The lectern gathers its light and the last line resolves, plainly, into a single sentence.', next: 'final' }] },
          { label: 'Stop and let Ilse look over it first', outcomes: [
            { p: 1, text: '"Do it," she says, after a bit. "I did not come all this way to be careful." She sounds, for once, quite young.', next: 'final', rep: ['concord', 2] }] }] },
      { id: 'final', title: 'The Translation',
        text: 'The lectern says it once: it is a doorbell. The signal was never a warning or a prayer. It is a short request, rung from the inside: "We are here. Are you?" The ruins ring it together. The Sill answers only when the whole choir sings.',
        choices: [
          { label: 'Record it, and say nothing yet', outcomes: [
            { p: 1, text: 'You carry the full translation out in your hold and in your head. It sits in the ship like a second passenger.', data: [800, 1400], cargo: ['relics', 2, 4], effects: { codex: ['pre_lectern', 'pre_translation'] } }] },
          { label: 'Read it to Ilse over the link', outcomes: [
            { p: 1, text: 'Silence on the link for a long time. Then: "A doorbell. Four patrons, three ruins, and it is a doorbell." She starts laughing, and cannot stop for a while.', data: [500, 1000], cargo: ['relics', 1, 3], rep: ['concord', 3], effects: { codex: ['pre_lectern', 'pre_translation'] } }] }] }] },

  // ---------------------------------------------------------------- campaign-adjacent
  { id: 'q_second_voice', title: 'A Second Voice', where: 'ruins', tags: ['campaign'],
    requires: { flags: ['a1_relic'] }, start: 'echo',
    steps: [
      { id: 'echo', title: 'The Echo',
        text: 'The relic in your hold hums quietly. At this ruin it hums a half-tone off, and the ruin hums back a half-tone the other way. For a while the two of them argue in perfect harmony.',
        choices: [
          { label: 'Take the relic inside and listen', outcomes: [
            { p: 1, text: 'The two notes meet in a chamber of pale ribs. The ribs sing a third, lower, and the chamber seems to settle.', next: 'chamber' }] },
          { label: 'Answer the way you did at the wreck', requires: { flags: ['wreck_listened'] }, outcomes: [
            { p: 1, text: 'You wait, silent, with the scanner dark, as you did at the wreck. The ruin waits too. Then it speaks first, a short pulse, almost a greeting.', next: 'chamber', data: [200, 500] }] },
          { label: 'Keep the relic aboard and send in a probe', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'The probe goes in alone and the relic aboard hums louder. It seems not to like being left out.', data: [250, 600], next: 'chamber' }] }] },
      { id: 'chamber', title: 'The Listening Chamber',
        text: 'A bowl of stone, with the relic\'s twin set in its centre, dormant. Your relic hums. The twin does not. Between them a thread of light is trying to cross the gap and failing, by about a hand.',
        choices: [
          { label: 'Set your relic beside the twin', outcomes: [
            { p: 0.7, text: 'The thread jumps the gap. Both relics ring, and a hollow drawer in the wall slides open with a small bundle of data crystals.', data: [400, 900], cargo: ['relics', 1, 2], next: 'tail' },
            { p: 0.3, text: 'The thread jumps and kicks. You are on the floor, ears ringing, and the relics are quiet again.', hull: 0.08, data: [150, 350], next: 'tail' }] },
          { label: 'Leave it. Record the thread and go', outcomes: [
            { p: 1, text: 'The recording shows the thread reaching, and reaching. Some patience is useful, and some is how you leave with nothing.', data: [300, 700], next: 'tail' }] },
          { label: 'Take the twin as well', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.6, text: 'The twin comes free with a sigh. Two relics now hum together in the hold, in harmony, and your team stops sleeping near them.', cargo: ['relics', 2, 3], next: 'tail' },
            { p: 0.4, text: 'The twin comes free and the chamber complains with a long groan. You leave quickly.', cargo: ['relics', 1, 2], hull: 0.12, next: 'tail' }] }] },
      { id: 'tail', title: 'What Follows You',
        text: 'Back in the cockpit the relics hum together, then fall silent for the first time since you found them. A single note arrives from the ruin, a short, polite one, and then nothing.',
        choices: [
          { label: 'Reply with a single ping', outcomes: [
            { p: 1, text: 'Nothing happens, which is a relief. For a while.', data: [100, 300] }] },
          { label: 'Leave without replying', outcomes: [
            { p: 1, text: 'You leave the way you came. The relics hum all the way home.', data: [60, 200] }] }] }] },

  { id: 'q_cinder_wake', title: 'Cinder\'s Wake', where: 'wild', tags: ['campaign'],
    requires: { flags: ['cinder_seen'] }, start: 'trail',
    steps: [
      { id: 'trail', title: 'The Burnt Trail',
        text: 'A trail of wreckage, perhaps a year old, runs in a thin line through the dark. Hull sections, survey masts, a cracked canteen with a name stencilled on it. Marrow\'s people have laid a marker buoy at the front of it.',
        choices: [
          { label: 'Follow the trail to its start', outcomes: [
            { p: 1, text: 'It ends at a ring of cold glass. Everyone in the wreck was working. No one tried to flee.', next: 'ring' }] },
          { label: 'Scan the wreckage for survivors\' logs', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'One log is whole. A voice reads out a survey count, cheerfully, then says: "Oh. It is answering."', data: [250, 600], next: 'ring' }] },
          { label: 'Strip the wreckage for salvage', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, text: 'Good alloy, honest machinery, and a crushing silence over the radio. It feels like robbing a church.', cargo: ['alloys', 2, 5], credits: [400, 900], rep: ['ashen', -3], next: 'ring' }] }] },
      { id: 'ring', title: 'The Ring of Glass',
        text: 'In the centre lies a ring of fused rock, a hundred metres across, where something reached out and touched the survey crew. At its edge stands a small cairn of stones. Fresh flowers, plastic and cheap, have been wedged between them.',
        choices: [
          { label: 'Add a stone and leave quietly', outcomes: [
            { p: 1, text: 'You set your stone. The buoy blinks once, as if it logged the gesture. Somewhere, a quiet person will be told.', rep: ['ashen', 4], effects: { rival: { id: 'cinder', event: 'helped' } } }] },
          { label: 'Go quiet and cut the engines, as at the Throat', requires: { flags: ['throat_hushed'] }, outcomes: [
            { p: 1, text: 'You drift past the ring in silence, as you learned in the shaft. The glass does not hum. You scan it at leisure.', data: [500, 1100], next: 'buoy' }] },
          { label: 'Scan the ring for what touched it', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 0.7, text: 'The ring holds the trace of a pulse, a single note, a clean answer. It is the sort of data Teodor would sell his chair for.', data: [600, 1300], next: 'buoy' },
            { p: 0.3, text: 'The scan wakes something. The glass hums for a long second, then dims. You leave with a note and a headache.', data: [300, 700], hull: 0.05, next: 'buoy' }] }] },
      { id: 'buoy', title: 'The Buoy',
        text: 'The marker buoy offers a message, set to play for whoever passes. It is Cinder\'s voice, tired and level: "If you are reading this, you were curious. I was too. I wish someone had stopped me."',
        choices: [
          { label: 'Log it and send it on to Teodor', outcomes: [
            { p: 1, text: 'Teodor will read it twice. He will not agree, but he will not forget it.', rep: ['covenant', 3], data: [100, 250] }] },
          { label: 'Take the buoy and sell it', outcomes: [
            { p: 1, text: 'A collector pays well for a dead woman\'s grief. You are paid, and you will keep the receipt.', credits: [1200, 2200], rep: ['ashen', -5] }] }] }] },

  { id: 'q_choir_static', title: 'Choir in the Static', where: 'any', tags: ['campaign'],
    requires: { flags: ['act1_done'] }, start: 'carrier',
    steps: [
      { id: 'carrier', title: 'A Carrier Wave',
        text: 'Every channel on the ship goes soft at once. Under the hiss is a carrier wave, narrow and steady, then a second, a little higher, then a third. Your nav officer says it is interference. The nav officer is humming along.',
        choices: [
          { label: 'Log it and keep listening', outcomes: [
            { p: 1, text: 'More voices join, none of them human. They build to a chord and hold, as if waiting for a conductor.', next: 'chorus' }] },
          { label: 'Triangulate the source', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 0.7, text: 'The source is no single place. It is twelve, spread across the sector, all pulsing in time.', data: [300, 700], next: 'chorus' },
            { p: 0.3, text: 'The scan finds nothing and everything. Your instruments disagree with each other. Then they agree, and that is worse.', data: [150, 400], next: 'chorus' }] },
          { label: 'Cut the antennas', outcomes: [
            { p: 1, text: 'The hiss dies. The humming does not. Your nav officer stops, embarrassed. For a while the ship is very quiet.', data: [40, 120] }] }] },
      { id: 'chorus', title: 'The Chorus',
        text: 'The chord holds. Within it you can pick out three voices more clearly than the rest. One is a long hall. One is a throat. One, further off, sounds like a page being read aloud. Together they sound like a question.',
        choices: [
          { label: 'Sing back the Hollow Reed\'s phrase', requires: { flags: ['reed_walked'] }, outcomes: [
            { p: 1, text: 'The hall\'s voice answers first, glad. The other voices lean in. The chord opens like a hand.', next: 'gap', data: [400, 900] }] },
          { label: 'Record the chord for the Covenant', outcomes: [
            { p: 1, text: 'Teodor says the recording is a prayer with three missing verses. Ines says the missing verses are the ones that matter.', data: [300, 800], rep: ['covenant', 4], next: 'gap' }] },
          { label: 'Mute the channels before it gets any louder', outcomes: [
            { p: 1, text: 'The ship goes dark and quiet. The chord goes on regardless, a little farther away.', next: 'gap' }] }] },
      { id: 'gap', title: 'The Gap in the Chord',
        text: 'The chord leaves a gap, a rest of exactly one beat, where a fourth voice should be. Whatever is waiting for it has waited for a long time and is willing to wait a little longer. Your ship holds its breath too.',
        choices: [
          { label: 'Fill the gap with the relic\'s hum', outcomes: [
            { p: 0.6, text: 'The relic hums into the gap and the chord resolves, briefly, into something nearly beautiful. A cache of relic fragments dumps into your hold.', cargo: ['relics', 2, 4], data: [300, 800] },
            { p: 0.4, text: 'The note is wrong. The chord flinches, then forgives you, and the static returns to ordinary.', data: [150, 400] }] },
          { label: 'Sing the lectern\'s sentence into the gap', requires: { flags: ['lectern_read'] }, outcomes: [
            { p: 1, text: 'You say the doorbell sentence, badly, in a human voice. The chord takes it as the missing voice, and for one beat the whole sector rings together. The beat ends. Something has been heard.', cargo: ['relics', 2, 4], data: [500, 1100] }] },
          { label: 'Leave the gap empty', outcomes: [
            { p: 1, text: 'The beat passes. The chord ends. You are left with a hold of ordinary air and a feeling you have turned down a very polite invitation.', data: [200, 500] }] }] }] },
];
