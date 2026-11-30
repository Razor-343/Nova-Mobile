import type { ChainTemplate } from '../schema';

/**
 * Authored chain templates the generator expands (A1). Each template is a small chain graph plus named pools;
 * a `{pool}` token in any text is replaced by one seeded pick per chain. Write so every entry reads right in every spot:
 * use "the {vessel}" with entries like "ore barge", never "a {vessel}". Name-like entries are capitalised so they can start a sentence.
 */
export const CHAIN_TEMPLATES: ChainTemplate[] = [
  // ------------------------------------------------------------ derelict
  { id: 't_claim_dispute', title: 'Whose Wreck Is This', where: 'derelict', tags: ['salvage', 'dispute'], start: 's1',
    pools: {
      vessel: ['ore barge', 'grain hauler', 'pilgrim ferry', 'mail packet', 'tea clipper', 'ice carrier', 'survey tug'],
      claimant: ['Fenwick Recovery', 'Dunmore and Daughters', 'Quill Salvage Partners', 'Okafor Rescue and Resale', 'Brisk and Hollow Ltd', 'Ninth Cousin Guild'],
      goods: ['forty crates of pickled beets', 'three tonnes of ceremonial hats', 'six hundred spare doorknobs', 'a hold of unlabelled jam', 'two pianos and their stools', 'eleven sacks of lucky gravel'],
    },
    steps: [
      { id: 's1', title: 'Whose Wreck Is This',
        text: 'The {vessel} drifts with a claim tag already welded to its hull. Your hail is answered at once by {claimant}, who says the wreck is theirs. The manifest lists {goods}.',
        choices: [
          { label: 'Argue the claim on an open channel', outcomes: [
            { p: 0.5, text: '{claimant} agrees to a joint inspection, which is how they put it when they mean a standoff.', next: 's2' },
            { p: 0.5, text: '{claimant} goes quiet and sends only a bill for your airtime. You log the wreck and go.', data: [80, 220] }] },
          { label: 'Strip the cargo bay before they arrive', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.6, text: 'The rig has the bay open in minutes. You are loading when a cutter comes over the horizon.', cargo: ['machinery', 2, 4], next: 's2' },
            { p: 0.4, text: 'A rotten bulkhead lets go mid-cut and takes your best rail with it.', hull: 0.1, data: [60, 140] }] },
          { label: 'Withdraw and file a counter-claim', outcomes: [
            { p: 1, text: 'A clerk stamps your form with visible reluctance. You are now one of two people who own a wreck.', data: [80, 200] }] }] },
      { id: 's2', title: 'The Tag',
        text: 'The tag is three years old and has been renewed twice, in different handwriting. A cutter from {claimant} docks beside you and its captain offers a cut if you leave the {vessel} alone.',
        choices: [
          { label: 'Take the cut and leave', outcomes: [
            { p: 1, text: 'The money is real, the handshake is damp, and neither of you looks at the wreck again.', credits: [700, 1300], rep: ['local', -2] }] },
          { label: 'Ask to see their paperwork', outcomes: [
            { p: 0.6, text: 'They produce it. It is thorough, notarised and slightly on fire at one corner.', next: 's3', effects: { setFlags: ['tpl_claim_witness'] } },
            { p: 0.4, text: 'They produce nothing and a lot of volume. You part without a deal.', data: [100, 260] }] },
          { label: 'Seize the airlock and refuse to talk', outcomes: [
            { p: 0.5, text: 'They back off, muttering about precedent.', cargo: ['alloys', 2, 5], next: 's3' },
            { p: 0.5, text: 'They ram your docking collar to prove a point about precedent.', hull: 0.15 }] }] },
      { id: 's3', title: 'The Log',
        text: 'The paperwork is real. So is the {vessel}\'s own log, which shows {claimant} sold it for scrap years ago to a buyer who then lost it at cards. Everybody is technically right.',
        choices: [
          { label: 'Side with the paperwork', outcomes: [
            { p: 1, text: '{claimant} pays a finder\'s fee to avoid anyone reading the log aloud.', credits: [1200, 2200], rep: ['local', 2] }] },
          { label: 'Call the card dealer as a witness', requires: { flags: ['tpl_claim_witness'] }, outcomes: [
            { p: 0.7, text: 'The dealer remembers the game, the stakes and the cheating. A magistrate awards you the salvage.', credits: [2200, 3600], rep: ['local', 4] },
            { p: 0.3, text: 'The dealer remembers it differently, for a fee. You pay it.', credits: [300, 700] }] },
          { label: 'Hand the log to the local authority', outcomes: [
            { p: 1, text: 'They file it under "later". The thanks you receive is, fortunately, in cash.', credits: [600, 1100], rep: ['local', 5] }] }] }] },

  { id: 't_last_message', title: 'The Last Message', where: 'derelict', tags: ['message', 'mystery'], requires: { rank: 1 }, start: 's1',
    pools: {
      vessel: ['cargo skiff', 'pilot cutter', 'orchard barge', 'mining tender', 'courier hull', 'water tanker'],
      sender: ['Pilot Oswin Trask', 'Engineer Dabria Loy', 'Cook Hamish Venn', 'Navigator Ines Pruett', 'Deckhand Toba Reyes', 'Captain Mirren Aldous'],
      message: ['tell the cat it was not hers', 'the second drawer, not the first', 'I never liked your brother', 'check the valve before me', 'we were so near the good cheese', 'forgive the mess, I was rushed'],
    },
    steps: [
      { id: 's1', title: 'A Recorder Still Running',
        text: 'The {vessel} is cold and dark, but its recorder has one battery cell left. {sender} left a message. The last line is: "{message}".',
        choices: [
          { label: 'Play it all the way through', outcomes: [
            { p: 0.7, text: 'It ends with an address and a plain request to deliver it. The voice sounds relieved to have asked.', next: 's2' },
            { p: 0.3, text: 'The cell dies halfway. You have the half that matters and a lump in your throat you did not budget for.', next: 's2' }] },
          { label: 'Scan the wreck for a backup', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'A second recorder sits in the sealed bridge. It holds the whole message, plus a ship log worth selling.', data: [200, 480], next: 's2' }] },
          { label: 'Log it and move on', outcomes: [
            { p: 1, text: 'You note the position and leave the voice to its battery.', data: [40, 120] }] }] },
      { id: 's2', title: 'The Addressee',
        text: 'The address belongs to a station two jumps off. A brokerage there would buy the recording as a curiosity. {sender} did not seem to have a brokerage in mind.',
        choices: [
          { label: 'Deliver it in person', outcomes: [
            { p: 1, text: 'The addressee listens twice, says nothing for a long moment, then thanks you formally and offers tea.', rep: ['local', 4], next: 's3', effects: { setFlags: ['tpl_message_kept'] } }] },
          { label: 'Sell the recording to the brokerage', outcomes: [
            { p: 1, text: 'They pay promptly and run it as background music in the lobby. You do not go back.', credits: [900, 1600], rep: ['local', -3] }] },
          { label: 'Ask the brokerage what it is worth first', outcomes: [
            { p: 0.5, text: 'An honest clerk tells you to deliver it. She will not take a fee for the advice.', rep: ['local', 2], next: 's3' },
            { p: 0.5, text: 'A dishonest clerk offers double. You decline, with some effort.', credits: [400, 800], next: 's3' }] }] },
      { id: 's3', title: 'The Estate',
        text: 'Later a small parcel arrives at your berth. It holds {sender}\'s savings, tied in a sock, and a note that says only "for whoever came".',
        choices: [
          { label: 'Keep it, as instructed', outcomes: [
            { p: 1, text: 'It is exactly as much as it looks. You will not mention the sock.', credits: [1000, 1800] }] },
          { label: 'Read the message aloud at the harbour memorial', requires: { flags: ['tpl_message_kept'] }, outcomes: [
            { p: 1, text: 'A dozen strangers stay to listen. Afterwards a harbourmaster slips you a berth voucher and a favour.', rep: ['local', 6], credits: [500, 900], data: [100, 260] }] },
          { label: 'Pass the sock on to the addressee', outcomes: [
            { p: 1, text: 'The addressee refuses it, then accepts half, then insists you take the tea set.', credits: [300, 700], rep: ['local', 3] }] }] }] },

  { id: 't_locked_hold', title: 'The Locked Hold', where: 'derelict', tags: ['salvage', 'hold'], start: 's1',
    pools: {
      vessel: ['bulk freighter', 'grain barge', 'long hauler', 'relief tanker', 'customs hulk', 'cold-store ship'],
      lock: ['a combination dial', 'three padlocks and a chain', 'a lock with no keyhole', 'a wax seal over a welded seam', 'a brass wheel painted red', 'a bar the width of a thigh'],
      stencil: ['FRAGILE DO NOT TILT', 'PROPERTY OF THE CREW', 'NOT FOOD', 'OPEN ONLY IN EMERGENCY', 'THIS WAY UP I MEAN IT', 'DEFINITELY SPARE PARTS'],
    },
    steps: [
      { id: 's1', title: 'The Locked Hold',
        text: 'The {vessel}\'s main hold is shut with {lock}. Stencilled across it, in a hurried hand: "{stencil}". The rest of the ship has been stripped bare.',
        choices: [
          { label: 'Cut the door open', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.65, text: 'The rig bites through in under an hour. Cold air rolls out smelling faintly of pepper.', next: 's2' },
            { p: 0.35, text: 'The door is wired to something. It goes off, mostly sideways.', hull: 0.12, next: 's2' }] },
          { label: 'Try the crew\'s likely codes', outcomes: [
            { p: 0.45, text: 'The third try is the captain\'s birthday. The door sighs open.', next: 's2' },
            { p: 0.55, text: 'Nothing works, and the lock plays a short rude tune. You take the corridor lamps instead.', cargo: ['electronics', 1, 3] }] },
          { label: 'Leave it for the next, braver ship', outcomes: [
            { p: 1, text: 'You write "not today" on the door in chalk and go.', data: [50, 150] }] }] },
      { id: 's2', title: 'Inside',
        text: 'The hold is full of identical crates, all stencilled with the same warning. One of them is ticking, evenly and without hurry.',
        choices: [
          { label: 'Open the ticking crate', outcomes: [
            { p: 0.5, text: 'It is a wind-up clock the size of a goose, wrapped in flannel. The ticking is its only crime.', next: 's3' },
            { p: 0.5, text: 'It is a clock, and it is also an alarm. It goes off at ear height and the ceiling tiles come down.', hull: 0.08, next: 's3' }] },
          { label: 'Pocket the key tag from the nearest crate', outcomes: [
            { p: 1, text: 'The tag is stamped with a berth number and a name you will want later.', next: 's3', effects: { setFlags: ['tpl_hold_keyed'] } }] },
          { label: 'Load the quiet crates and ignore the clock', outcomes: [
            { p: 1, text: 'Heavy, tightly packed and apparently very important to someone. The clock keeps counting after you leave.', cargo: ['machinery', 3, 6] }] }] },
      { id: 's3', title: 'The Berth',
        text: 'The berth stamped on the tag is a long-term bay at a nearby station, empty, with a plaque: "Held for the crew of the {vessel}". The ticking in your hold keeps time.',
        choices: [
          { label: 'Sell the lot to the nearest broker', outcomes: [
            { p: 1, text: 'The broker is delighted by everything except the clock, which he buys anyway.', credits: [1100, 2000] }] },
          { label: 'Show the tag at the bay office', requires: { flags: ['tpl_hold_keyed'] }, outcomes: [
            { p: 0.7, text: 'The office releases the crew\'s deposit, long forgotten and politely compounded.', credits: [2000, 3400], rep: ['local', 3] },
            { p: 0.3, text: 'The deposit went to the bay\'s heating. You get an apology and a muffin.', credits: [200, 500] }] },
          { label: 'Return the clock to the plaque', outcomes: [
            { p: 1, text: 'The harbourmaster hangs it above the desk. Its ticking is declared official time, and you are thanked in writing.', rep: ['local', 4], data: [100, 240] }] }] }] },

  { id: 't_stranded_crew', title: 'Stranded and Stubborn', where: 'derelict', tags: ['rescue', 'crew'], start: 's1',
    pools: {
      vessel: ['salvage sloop', 'orchard lander', 'long-haul tug', 'survey barge', 'ferry hull', 'dredge boat'],
      crew: ['nine pilgrims and a cook', 'four miners and a goat', 'a surveyor and three apprentices', 'six choristers on a long tour', 'two brothers and a huge dog', 'a bowling team and its coach'],
      mood: ['cheerful', 'furious', 'strangely hungry', 'in matching hats', 'mid-argument', 'composed'],
    },
    steps: [
      { id: 's1', title: 'Wave From the Airlock',
        text: 'Heat gone, drive dead, but the {vessel} is alive: {crew} wave from the airlock. They look {mood}. A hand-lettered sign says they have been here nine days.',
        choices: [
          { label: 'Dock and take them aboard', outcomes: [
            { p: 0.7, text: 'The transfer is smooth, if crowded. Your corridor smells of other people\'s dinner.', next: 's2' },
            { p: 0.3, text: 'A coupling jams and tears a plate from your side before it releases.', hull: 0.1, next: 's2' }] },
          { label: 'Send over supplies and a repair kit', cost: 400, outcomes: [
            { p: 0.6, text: 'They get the drive turning by evening. They are grateful, loudly.', rep: ['local', 3], next: 's2' },
            { p: 0.4, text: 'The kit helps, but the real fault is deeper. They ask if you will stay.', next: 's2' }] },
          { label: 'Report the position to the local authority', outcomes: [
            { p: 1, text: 'A clerk promises help within the week. Over the radio, one of the crew calls you a name.', rep: ['local', 2], data: [60, 160] }] }] },
      { id: 's2', title: 'The Fare',
        text: 'Nobody aboard can pay for the lift, but the one who seems in charge offers a promissory note, a favour and the contents of the galley, in that order.',
        choices: [
          { label: 'Accept the promissory note', outcomes: [
            { p: 1, text: 'It is written on the back of a menu. It has a signature, a seal and a gravy stain.', next: 's3', effects: { setFlags: ['tpl_crew_note'] } }] },
          { label: 'Demand a share of whatever they carry', outcomes: [
            { p: 0.6, text: 'They hand over a few crates with the air of people who will remember this.', cargo: ['food', 4, 8], rep: ['local', -2], next: 's3' },
            { p: 0.4, text: 'They have nothing left to hand over but a very good story.', data: [120, 300], next: 's3' }] },
          { label: 'Carry them for free', outcomes: [
            { p: 1, text: 'They sing for most of the trip. Not well, but without pause.', rep: ['local', 5], next: 's3' }] }] },
      { id: 's3', title: 'At the Dock',
        text: 'At the dock the crew scatters, one by one, into the crowd. The {vessel} is already on the harbour board as "recovered, owner unknown".',
        choices: [
          { label: 'Present the promissory note at the harbour office', requires: { flags: ['tpl_crew_note'] }, outcomes: [
            { p: 0.7, text: 'The office honours it, after reading every line of the gravy stain.', credits: [1600, 3000], rep: ['local', 3] },
            { p: 0.3, text: 'The office honours half and files the rest under "sentiment".', credits: [500, 900] }] },
          { label: 'File a salvage claim on the {vessel}', outcomes: [
            { p: 1, text: 'The claim is approved. The crew\'s lawyer, when she turns up, is surprisingly gracious.', credits: [900, 1800] }] },
          { label: 'Just wave them off', outcomes: [
            { p: 1, text: 'They wave back from the crowd, all at once. It is the nicest thing that happens that week.', rep: ['local', 4], data: [80, 200] }] }] }] },

  // ------------------------------------------------------------ ruins
  { id: 't_diggers_camp', title: 'The Diggers\' Camp', where: 'ruins', tags: ['rival', 'dig'], requires: { rep: { freehold: 5 } }, start: 's1',
    pools: {
      camp: ['Camp Mild Optimism', 'Dig Number Nine', 'Camp Second Chance', 'Fort Spade', 'Camp Probably Fine', 'The Hole In Question'],
      foreman: ['Foreman Ada Hobb', 'Boss Tavish Orme', 'Gaffer Lubna Strand', 'Overseer Pip Kell', 'Foreman Dov Marchetti', 'Digmaster Ilka Rue'],
      trouble: ['a missing generator', 'two days behind on soup', 'low on sieves', 'short one very good ladder', 'out of tent pegs', 'in need of a second opinion'],
    },
    steps: [
      { id: 's1', title: 'A Camp at the Door',
        text: '{camp} has been dug in at the foot of the ruin: tents, a generator and one very opinionated flag. {foreman} waves a shovel at you and says the dig is {trouble}.',
        choices: [
          { label: 'Offer to trade supplies for access', outcomes: [
            { p: 0.6, text: '{foreman} accepts, with a look that says the deal is provisional and the shovel is not.', next: 's2', effects: { rival: { id: 'gutter', event: 'met' } } },
            { p: 0.4, text: 'The camp is not feeling generous. They offer you directions to somewhere else, which turn out to be useful.', data: [100, 260] }] },
          { label: 'Fix the problem for them', cost: 300, outcomes: [
            { p: 0.8, text: 'It takes an afternoon and half a kit of spares. By dinner you are a guest instead of a visitor.', next: 's2', effects: { setFlags: ['tpl_dig_trust'], rival: { id: 'gutter', event: 'helped' } } },
            { p: 0.2, text: 'Your fix works but breaks something else. They are polite about it. Mostly.', next: 's2' }] },
          { label: 'Slip past them into the ruin', outcomes: [
            { p: 0.5, text: 'The camp snores. You get in without a word.', next: 's2' },
            { p: 0.5, text: 'A tripwire strung with tin cups gives you away. A rock follows the noise.', hull: 0.07, next: 's2' }] }] },
      { id: 's2', title: 'Night Shift',
        text: 'Deep in the ruin, the diggers\' lamp-line ends at an open niche, and in the niche sit three relics, still wrapped in their dust. Both you and the camp know exactly what that means.',
        choices: [
          { label: 'Split the find with the camp', outcomes: [
            { p: 1, text: 'Everyone takes a share and everyone pretends to be happy about it. It is a good day for ruins law.', cargo: ['relics', 1, 2], rep: ['freehold', 3], next: 's3' }] },
          { label: 'Grab all of it and run', outcomes: [
            { p: 0.6, text: 'You are out before the lamps swing round. The haul is excellent. The shouting is audible from orbit.', cargo: ['relics', 2, 4], next: 's3', effects: { rival: { id: 'gutter', event: 'robbed' } } },
            { p: 0.4, text: 'You are not out before the lamps swing round. They get most of it back and a piece of your hull.', cargo: ['relics', 1, 1], hull: 0.12, next: 's3', effects: { rival: { id: 'gutter', event: 'robbed' } } }] },
          { label: 'Document the niche and leave it untouched', outcomes: [
            { p: 1, text: 'The camp stares. Then {foreman} writes you a testimonial, which is worth more than it sounds.', data: [300, 700], next: 's3' }] }] },
      { id: 's3', title: 'Breakfast',
        text: 'In the morning {foreman} serves what the camp calls porridge. They have a map of the lower levels and have not shown it to anyone, yet.',
        choices: [
          { label: 'Ask about the map', requires: { flags: ['tpl_dig_trust'] }, outcomes: [
            { p: 0.8, text: '{foreman} slides it across without comment. A relic cache is circled twice, in grease pencil.', cargo: ['relics', 2, 4], data: [200, 500] },
            { p: 0.2, text: 'The map is real, but the circled cache was emptied last week. The scans are still valuable.', data: [400, 900] }] },
          { label: 'Eat the porridge and go', outcomes: [
            { p: 1, text: 'It is the worst thing you eat all year. You still tell people about it fondly.', data: [60, 150], rep: ['freehold', 1] }] },
          { label: 'Sell them your own scans of the ruin', outcomes: [
            { p: 1, text: 'They pay in coin, which is rare out here, and a jar of something dubious.', credits: [900, 1700] }] }] }] },

  { id: 't_cursed_relic', title: 'It Is Not Cursed', where: 'ruins', tags: ['relic', 'comedy'], start: 's1',
    pools: {
      relic: ['cracked bowl', 'humming spindle', 'hand-sized prism', 'grey bell', 'ringed key', 'wedge of green glass', 'long flat spoon'],
      legend: ['carriers lose a left sock', 'engines nearby start to sulk', 'owners never again win at cards', 'kettles nearby boil on their own', 'dust settles in your shape', 'it hums a note only dogs like'],
      buyer: ['Collector Cassius Pelt', 'Widow Marguerite Dunn', 'Pawnbroker Orrin Tuck', 'Professor Elodie Marsh', 'Aldgate Curiosity Fund', 'Appraiser Odell Fisk'],
    },
    steps: [
      { id: 's1', title: 'The Plinth',
        text: 'The {relic} rests alone on a low plinth. Local diggers have left a ring of chalk marks and a sign: "Stay back, because {legend}."',
        choices: [
          { label: 'Take it', outcomes: [
            { p: 0.7, text: 'Nothing happens. The {relic} sits in your hands with the dull dignity of a very old paperweight.', next: 's2' },
            { p: 0.3, text: 'A shelf above the plinth drops its load. Not a curse. Just a badly shelved ruin.', hull: 0.08, next: 's2' }] },
          { label: 'Scan it before touching it', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scan shows a stable, inert lattice and no power. Nothing could be less haunted. You pocket the {relic}.', data: [250, 600], next: 's2' }] },
          { label: 'Respect the chalk and leave', outcomes: [
            { p: 1, text: 'The diggers, watching from a ridge, give you a small solemn nod. It is worth precisely nothing.', data: [60, 140] }] }] },
      { id: 's2', title: 'The Offer',
        text: '{buyer} learns you have the {relic} within a day and sends an offer. The offer comes with a polite request: keep the legend going, because it is good for business.',
        choices: [
          { label: 'Sell, and embellish the legend', outcomes: [
            { p: 1, text: 'You add a detail about weather and a second sock. The price goes up by the sentence.', credits: [1400, 2400], next: 's3', effects: { setFlags: ['tpl_relic_legend'] } }] },
          { label: 'Sell, and tell the plain truth', outcomes: [
            { p: 1, text: '{buyer} sighs, deducts a third for lost romance, and pays on time.', credits: [800, 1400], rep: ['local', 3], next: 's3' }] },
          { label: 'Keep the {relic} and carry it as ballast', outcomes: [
            { p: 1, text: 'It is a very good paperweight. Your charts stop sliding.', cargo: ['relics', 1, 2] }] }] },
      { id: 's3', title: 'The Complaint',
        text: 'A week later a complaint arrives. The buyer is not cursed. The buyer is, however, being asked about it constantly, and a rival dealer has taken an interest.',
        choices: [
          { label: 'Double down on the legend', requires: { flags: ['tpl_relic_legend'] }, outcomes: [
            { p: 0.65, text: 'You sell a second, matching legend to the rival dealer. Both of them pay, and neither speaks to the other again.', credits: [1800, 3200] },
            { p: 0.35, text: 'The rival dealer sees through you at once and sends a fine instead of a cheque.', credits: [200, 600], rep: ['local', -3] }] },
          { label: 'Offer a partial refund', outcomes: [
            { p: 1, text: 'The buyer is moved almost to tears and sends back a bottle of something warming.', credits: [300, 700], rep: ['local', 4] }] },
          { label: 'Ignore the complaint', outcomes: [
            { p: 1, text: 'The letters stop after the fifth. The relic business, it appears, was not yours anyway.', data: [60, 150] }] }] }] },

  { id: 't_prospector_will', title: 'The Prospector\'s Will', where: 'ruins', tags: ['will', 'prospector'], requires: { rank: 1 }, start: 's1',
    pools: {
      prospector: ['Old Berrin Hask', 'Tamsin Voe', 'Gideon Thorne-Alva', 'Mother Cobb', 'Hugo Ferreira', 'Joss Ibarra'],
      bequest: ['my good drill and nothing else', 'the claim and the kettle', 'every stone I ever skipped', 'my debts, which I forgive', 'half the ship and all the blame', 'a locked trunk and the wrong key'],
      heir: ['my cousin Pru, who owes me forty', 'whichever stranger finds this', 'the barman at the Slow Ox', 'my sister, feigning surprise', 'the first honest pilot by', 'my rival Orla, to annoy her'],
    },
    steps: [
      { id: 's1', title: 'A Campsite, Abandoned',
        text: 'A lone prospector\'s camp sits in the ruin\'s lee. The prospector, {prospector}, did not leave, and a slate on the table reads: "I leave {bequest} to {heir}."',
        choices: [
          { label: 'Read the whole slate', outcomes: [
            { p: 1, text: 'The slate has two pages. The second is a map and a long, patient apology to someone named Marguerite.', next: 's2', effects: { setFlags: ['tpl_will_read'] } }] },
          { label: 'Honour the will and look for the heir', outcomes: [
            { p: 0.7, text: 'A stamped envelope in the tent names a settlement. You set course.', next: 's2' },
            { p: 0.3, text: 'The envelope names three settlements and no heir. It takes a week of asking.', days: 1, next: 's2' }] },
          { label: 'Take the gear and mark the grave', outcomes: [
            { p: 1, text: 'The drill is excellent. You bury the rest under a cairn and feel exactly as you expected.', cargo: ['ferrous', 3, 6], rep: ['local', -2] }] }] },
      { id: 's2', title: 'The Heir',
        text: 'At the settlement the named heir turns out to be real, exhausted and not pleased. They would rather have {prospector} back than the bequest, but they sign for it.',
        choices: [
          { label: 'Hand over everything, with the receipt', outcomes: [
            { p: 1, text: 'They sign, wipe their eyes and ask you to stay for dinner. The dinner is surprisingly good.', rep: ['local', 4], next: 's3' }] },
          { label: 'Charge a courier fee', outcomes: [
            { p: 0.7, text: 'They pay without complaint. You are not sure what you expected.', credits: [700, 1300], next: 's3' },
            { p: 0.3, text: 'They pay and tell the whole settlement. Nobody speaks to you for a day.', credits: [700, 1300], rep: ['local', -3], next: 's3' }] },
          { label: 'Withhold the map and say nothing', outcomes: [
            { p: 1, text: 'The heir never asks about a map. You may be the only one who knows there was one.', data: [150, 380], next: 's3' }] }] },
      { id: 's3', title: 'The Codicil',
        text: 'The map leads to a hollow behind the ruin\'s outer wall. {prospector} noted what it holds in four short words: "worth the walk, mostly".',
        choices: [
          { label: 'Follow the full map', requires: { flags: ['tpl_will_read'] }, outcomes: [
            { p: 0.7, text: 'A sealed vault, hand-lettered. Inside, a modest hoard of relics and a very old tin of tea.', cargo: ['relics', 2, 4], data: [200, 500] },
            { p: 0.3, text: 'The hollow is empty but for a note: "Told you, mostly". The mapping alone is worth something.', data: [300, 700] }] },
          { label: 'Walk it by guesswork', outcomes: [
            { p: 0.4, text: 'You find the hollow by instinct and a scraped knee.', cargo: ['relics', 1, 3] },
            { p: 0.6, text: 'You find a different hollow, with bats.', hull: 0.05, data: [40, 120] }] },
          { label: 'Leave the hollow for the next prospector', outcomes: [
            { p: 1, text: 'You add your own mark to the map and leave it in the tent. It feels like the right ending.', data: [80, 220], rep: ['local', 2] }] }] }] },

  // ------------------------------------------------------------ wild
  { id: 't_rescue_price', title: 'A Rescue With a Price', where: 'wild', tags: ['rescue', 'price'], start: 's1',
    pools: {
      pilot: ['Hesper Gill', 'Dunstan Ocho', 'Marit Loveday', 'Kofi Anselm', 'Perpetua Wray', 'Ledger Finch'],
      craft: ['ice skiff', 'survey lander', 'tethered rover', 'dune crawler', 'cable car', 'sled tractor'],
      offer: ['an unreliable map', 'a barrel of pickled eel', 'three jars of preserved lemons', 'a very good opinion of you', 'one slightly used reactor', 'a lifetime of free advice'],
    },
    steps: [
      { id: 's1', title: 'Stuck on the Surface',
        text: 'A distress call leads to {pilot}\'s {craft}, buried to the axles in the crust. The pilot is waving from the roof. There is a storm front, and a limited amount of time.',
        choices: [
          { label: 'Winch them out', outcomes: [
            { p: 0.7, text: 'The winch holds and the {craft} comes free with a noise like a very old door.', next: 's2' },
            { p: 0.3, text: 'The cable snaps and takes a section of your fairing with it. The craft is free anyway, which feels unfair.', hull: 0.1, next: 's2' }] },
          { label: 'Scan for solid ground first', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'A rock shelf ten metres off gives a clean anchor. The extraction is a model of efficiency.', data: [150, 360], next: 's2' }] },
          { label: 'Radio a nearer ship and move on', outcomes: [
            { p: 1, text: 'Someone says they will come. You hope they mean it.', data: [60, 160], rep: ['local', 1] }] }] },
      { id: 's2', title: 'The Price',
        text: 'Once on solid ground, {pilot} produces payment: {offer}. It is, they say, all they have. They look at you hopefully, and slightly past you, at your cargo hold.',
        choices: [
          { label: 'Accept {offer} with thanks', outcomes: [
            { p: 1, text: 'It is exactly as useful as it sounds. {pilot} looks enormously relieved.', next: 's3', effects: { setFlags: ['tpl_rescue_chit'] } }] },
          { label: 'Ask for a fair fee instead', outcomes: [
            { p: 0.6, text: '{pilot} finds a few credits sewn in a glove.', credits: [600, 1100], next: 's3' },
            { p: 0.4, text: '{pilot} finds nothing in the glove and a good deal of shame.', rep: ['local', -2], next: 's3' }] },
          { label: 'Refuse payment entirely', outcomes: [
            { p: 1, text: '{pilot} talks about it for a long time afterwards, to everyone.', rep: ['local', 4], next: 's3' }] }] },
      { id: 's3', title: 'The Favour Returns',
        text: 'Some time later you hear from {pilot} again. It seems they work for a small cooperative with a surprising number of contacts and a long memory.',
        choices: [
          { label: 'Call in the chit', requires: { flags: ['tpl_rescue_chit'] }, outcomes: [
            { p: 0.7, text: 'The cooperative honours it at a generous rate. {pilot} insists on carrying your bags personally.', credits: [1500, 2800], rep: ['local', 3] },
            { p: 0.3, text: 'The cooperative honours it in preserves, mostly.', cargo: ['food', 5, 9] }] },
          { label: 'Ask for a recommendation', outcomes: [
            { p: 1, text: 'The recommendation is long, sincere and in the wrong handwriting. It works anyway.', rep: ['local', 5], data: [80, 200] }] },
          { label: 'Let it lie', outcomes: [
            { p: 1, text: 'You hear later that the cooperative named a shed after you. It is a good shed.', data: [60, 140] }] }] }] },

  { id: 't_haunted_beacon', title: 'A Beacon That Whispers', where: 'wild', tags: ['beacon', 'mystery'], start: 's1',
    pools: {
      station: ['Marker Nine', 'Relay Cobalt', 'Lamp Station Brae', 'Buoy Thirty-One', 'Pylon Quiet Harbour', 'Weir Light'],
      sound: ['a child humming a lullaby', 'a woman counting backwards', 'a very patient cough', 'someone asking for the time', 'a choir stuck on one note', 'a man reading out recipes'],
      source: ['a cracked relay and a loose wire', 'a mislabelled maintenance tape', 'a stuck feedback loop', 'a wasp nest in the antenna', 'a cooling fan with opinions', 'a battery with a long memory'],
    },
    steps: [
      { id: 's1', title: 'A Beacon That Whispers',
        text: '{station} is broadcasting {sound}. The charts say it was decommissioned twenty years ago. The signal is faint, regular and extremely hard to ignore.',
        choices: [
          { label: 'Trace the signal', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scan finds a power draw where there should be none. Something is plainly still running.', next: 's2', data: [150, 360] }] },
          { label: 'Approach and listen up close', outcomes: [
            { p: 0.6, text: 'Closer in, the sound resolves into something obviously mechanical. You relax a little.', next: 's2' },
            { p: 0.4, text: 'The sound jumps an octave and your cabin lights flicker. A routine surge, the manual says later.', hull: 0.06, next: 's2' }] },
          { label: 'Mark it as a hazard and move on', outcomes: [
            { p: 1, text: 'You log it with a note: "probably nothing, still unsettling".', data: [60, 160] }] }] },
      { id: 's2', title: 'The Source',
        text: 'The cause is plain once you are alongside: {source}. {station} loops one old recording and has done so, alone, for twenty years. It is almost sad.',
        choices: [
          { label: 'Repair it properly', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.8, text: 'You fix the loop and set it to a nicer, shorter message. A passing hauler dips its lights in thanks.', credits: [700, 1300], rep: ['local', 3], next: 's3' },
            { p: 0.2, text: 'The repair takes, but the beacon is now loud. It sings one long note for the rest of the day.', credits: [500, 800], next: 's3' }] },
          { label: 'Strip the electronics and go', outcomes: [
            { p: 1, text: 'The whispering stops mid-word. The electronics are decent, and the silence is not.', cargo: ['electronics', 2, 5], next: 's3', effects: { setFlags: ['tpl_beacon_dark'] } }] },
          { label: 'Record the whole thing and leave it running', outcomes: [
            { p: 1, text: 'The recording is hours long and, to your embarrassment, rather pleasant.', data: [250, 600], next: 's3' }] }] },
      { id: 's3', title: 'Afterwards',
        text: 'Word gets about. Within a week a hauler guild has asked what happened to {station}, and a certain kind of sailor has started leaving small gifts in its vicinity.',
        choices: [
          { label: 'Tell them the beacon is dark because of you', requires: { flags: ['tpl_beacon_dark'] }, outcomes: [
            { p: 0.6, text: 'The guild is relieved that it was not haunted, and pays you for the electronics report.', credits: [900, 1600], rep: ['local', 2] },
            { p: 0.4, text: 'The sailors are very upset. You are asked, politely, to avoid certain bars.', rep: ['local', -4], data: [100, 240] }] },
          { label: 'Tell them the true, boring story', outcomes: [
            { p: 1, text: 'They are disappointed by the facts. You become, regardless, the person who knows about the beacon.', credits: [500, 900], rep: ['local', 3] }] },
          { label: 'Say nothing and enjoy the mystery', outcomes: [
            { p: 1, text: 'By the next season there is a song. It has a verse about you. It is not accurate and it is a bit better than the truth.', data: [100, 260] }] }] }] },

  { id: 't_toll', title: 'A Toll on the Road', where: 'wild', tags: ['toll', 'trade'], requires: { rank: 2 }, start: 's1',
    pools: {
      toller: ['Sloop Mild Reproach', 'Hulk Fair Dealing', 'Customs Tug Ledger', 'Cutter Small Print', 'Barge Reasonable Fee', 'Hulk Exact Change'],
      levy: ['one crate of anything per hold', 'a flat fee and a signature', 'a tenth of your fuel', 'three credits per hull plate', 'a donation to the lamp fund', 'whatever you can spare'],
      road: ['the Narrow Bend', 'Lantern Pass', 'the Long Shallows', 'Gannet Reach', 'the Quiet Rut', 'Ox Gap'],
    },
    steps: [
      { id: 's1', title: 'A Toll on the Road',
        text: '{toller} sits across {road} with a hand-painted sign and a very confident hail. The toll is {levy}. There is no other road, and no authority that admits to this one.',
        choices: [
          { label: 'Pay the toll', cost: 600, outcomes: [
            { p: 1, text: 'They stamp a receipt in four languages and wave you on with real warmth.', next: 's2', effects: { setFlags: ['tpl_toll_paid'] } }] },
          { label: 'Haggle', outcomes: [
            { p: 0.5, text: 'You meet halfway, which for them means a discount of ten percent and a lecture.', data: [60, 140], next: 's2' },
            { p: 0.5, text: 'They double the toll for the effort. You pay half and call it fair.', next: 's2' }] },
          { label: 'Run the gap at full burn', outcomes: [
            { p: 0.5, text: 'They fire warning shots into empty space. You are through before the second.', next: 's2', effects: { rival: { id: 'needle', event: 'met' } } },
            { p: 0.5, text: 'The warning shots are not entirely into empty space.', hull: 0.14, next: 's2', effects: { rival: { id: 'needle', event: 'met' } } }] }] },
      { id: 's2', title: 'The Second Checkpoint',
        text: 'Three hours down {road}, a second ship hails you with an almost identical sign. The captain squints at you, at your hull and, with great suspicion, at your paperwork.',
        choices: [
          { label: 'Show the first receipt', requires: { flags: ['tpl_toll_paid'] }, outcomes: [
            { p: 0.7, text: 'The captain reads it twice, recognises the stamp and salutes. They are, it turns out, cousins.', rep: ['local', 3], next: 's3' },
            { p: 0.3, text: 'The captain says the stamp is out of date. It is not, but you pay anyway.', next: 's3' }] },
          { label: 'Pay again, with feeling', cost: 400, outcomes: [
            { p: 1, text: 'The captain is so moved by your sigh that they throw in a free map of the road.', data: [100, 260], next: 's3' }] },
          { label: 'Argue the point', outcomes: [
            { p: 0.4, text: 'They concede, abruptly, and are visibly relieved to.', next: 's3' },
            { p: 0.6, text: 'They do not concede. You pay, and they invoice the argument.', next: 's3' }] }] },
      { id: 's3', title: 'The Source of the Toll',
        text: 'At the far end of {road} you find the real culprit: a small office, one clerk, and a stack of unfiled tolls. The whole scheme is, in its own way, a pension plan.',
        choices: [
          { label: 'Report the scheme to the local authority', outcomes: [
            { p: 1, text: 'The authority is grateful, then annoyed to find it has no jurisdiction. You are paid for the effort anyway.', credits: [800, 1500], rep: ['local', 4] }] },
          { label: 'Offer to buy a share', outcomes: [
            { p: 0.6, text: 'The clerk sells you a share and a lifetime pass. It is entirely legal and mostly honest.', credits: [1200, 2200] },
            { p: 0.4, text: 'The clerk declines. The share was a joke, you are told. It was not a joke.', data: [80, 220] }] },
          { label: 'Leave a note and a nicer sign', outcomes: [
            { p: 1, text: 'The clerk hangs your sign at once. For a week the road is almost friendly.', rep: ['local', 3], data: [60, 160] }] }] }] },

  // ------------------------------------------------------------ any
  { id: 't_smuggler_drop', title: 'A Smuggler\'s Drop', where: 'any', tags: ['smuggler', 'drop'], start: 's1',
    pools: {
      drop: ['hollowed ice block', 'tarred barrel', 'sealed drop pod', 'fake navigation buoy', 'whale-marked crate', 'drifting coffin'],
      contraband: ['sixty tins of illegal jam', 'a case of unlicensed cheese', 'a ton of forbidden fireworks', 'rolls of counterfeit tickets', 'thirty sacks of banned beans', 'a crate of very rude postcards'],
      contact: ['Mr Brisk', 'Tenpence', 'Aldo the Apologetic', 'Madam Quartermain', 'Reverend Spare', 'Young Flint'],
    },
    steps: [
      { id: 's1', title: 'A Drop Left in the Dark',
        text: 'The {drop} floats alone in the lane with a beacon hidden in a seam. Under the lid you find {contraband}. It is not yours, and it is not anyone\'s that you would like to meet.',
        choices: [
          { label: 'Take it aboard', outcomes: [
            { p: 0.6, text: 'It is heavier than it looks. Your hold smells of something sharp and secret.', cargo: ['luxuries', 2, 5], next: 's2' },
            { p: 0.4, text: 'The beacon wakes as you lift it and starts broadcasting your position, cheerfully.', next: 's2' }] },
          { label: 'Report it to the local authority', outcomes: [
            { p: 1, text: 'They send a crew and a form. The form is for you. The crew is for the {drop}.', credits: [500, 900], rep: ['local', 3] }] },
          { label: 'Wait and see who comes', outcomes: [
            { p: 0.7, text: 'You wait four hours. Then a cutter appears and flashes a very careful greeting.', next: 's2' },
            { p: 0.3, text: 'Nobody comes. You sleep in the chair and wake with a crick.', data: [60, 160] }] }] },
      { id: 's2', title: 'The Owner',
        text: '{contact} finds you at a docking ring, polite and unarmed in a way that feels deliberate. They want the {drop} back and are willing, they say, to be reasonable.',
        choices: [
          { label: 'Return it, no questions', outcomes: [
            { p: 1, text: 'They take it with a small bow. You get a number to call and the sense of a favour banked.', rep: ['freehold', 3], next: 's3', effects: { setFlags: ['tpl_drop_owed'], rival: { id: 'halo', event: 'helped' } } }] },
          { label: 'Sell it to a fence instead', outcomes: [
            { p: 0.6, text: 'The fence pays well, and quickly. {contact} is going to hear about this.', credits: [1500, 2600], rep: ['freehold', -3], next: 's3', effects: { rival: { id: 'halo', event: 'robbed' } } },
            { p: 0.4, text: 'The fence has already been told. You leave with a bruise and half the price.', credits: [500, 900], hull: 0.07, next: 's3', effects: { rival: { id: 'halo', event: 'robbed' } } }] },
          { label: 'Bluff that you never saw it', outcomes: [
            { p: 0.5, text: '{contact} believes you, to your surprise.', next: 's3' },
            { p: 0.5, text: '{contact} does not believe you, and says so, quietly, three separate ways.', rep: ['freehold', -2], next: 's3' }] }] },
      { id: 's3', title: 'The Favour',
        text: 'A week on, a sealed note finds your berth. It says, in careful handwriting, that the owner of the {drop} remembers who was reasonable, and who was not.',
        choices: [
          { label: 'Call in the favour', requires: { flags: ['tpl_drop_owed'] }, outcomes: [
            { p: 0.7, text: 'A crate of goods arrives with no receipt and no question about where it came from.', cargo: ['arms', 2, 4], credits: [600, 1200] },
            { p: 0.3, text: 'The favour is a rumour about a lane and a shift change. It is worth a lot to the right ear.', data: [400, 900] }] },
          { label: 'Burn the note unread', outcomes: [
            { p: 1, text: 'It burns green. You decide, on reflection, that you did not want to know.', data: [40, 120] }] },
          { label: 'Take the note to the local authority', outcomes: [
            { p: 1, text: 'They pay for the note and ask you to forget the whole thing. You will, eventually.', credits: [700, 1300], rep: ['local', 3] }] }] }] },

  { id: 't_debt_collector', title: 'The Collector', where: 'any', tags: ['debt', 'collector'], start: 's1',
    pools: {
      creditor: ['Ludgate and Prowse', 'Ostrow Mutual Fund', 'First Lantern Credit', 'Harrow and Daughters', 'Tansy Loan Circle', 'Pennywhistle Recovery'],
      collector: ['Collector Imogen Teal', 'Mr Ansel Garrow', 'Agent Dabney Moore', 'Sister Cordelia Voss', 'Bailiff Orrin Pike', 'Tall Clive'],
      debt: ['one overdue ferry ticket', 'a barrel of unpaid anchovies', 'forty cycles of docking fees', 'a library book forty years late', 'the cost of a very large hat', 'an unpaid wager on the weather'],
    },
    steps: [
      { id: 's1', title: 'The Collector',
        text: '{collector} of {creditor} matches speed with you and hails, politely. You owe them {debt}. You do not recall this, and neither does your ledger.',
        choices: [
          { label: 'Dispute the claim', outcomes: [
            { p: 0.5, text: '{collector} produces a signature that is not yours but is very good. The discussion continues.', next: 's2', effects: { rival: { id: 'tally', event: 'met' } } },
            { p: 0.5, text: '{collector} fires a shot across your bow, to make the point. You make the point back.', hull: 0.07, next: 's2', effects: { rival: { id: 'tally', event: 'met' } } }] },
          { label: 'Pay and be done with it', cost: 800, outcomes: [
            { p: 1, text: '{collector} issues a receipt, a handshake and a tin of mints. The mints are good.', rep: ['local', 1], next: 's2' }] },
          { label: 'Cut the channel and burn away', outcomes: [
            { p: 1, text: 'You lose them in a gravel field. You are fairly sure the debt will find you again.', data: [60, 160] }] }] },
      { id: 's2', title: 'A Case of Mistaken Debtor',
        text: 'It emerges that the debt belongs to the ship\'s previous owner, who sold you the hull and a very nice dashboard and left no forwarding address. {collector} would, with some embarrassment, like help finding them.',
        choices: [
          { label: 'Help find the previous owner', outcomes: [
            { p: 0.7, text: 'A harbour clerk remembers the name and a bar. You pass it on with satisfaction.', credits: [700, 1300], next: 's3', effects: { setFlags: ['tpl_collector_ally'] } },
            { p: 0.3, text: 'The trail is cold and the bar has burned down. It takes a week.', days: 1, next: 's3' }] },
          { label: 'Refuse to be involved', outcomes: [
            { p: 1, text: '{collector} writes a note in a very small book and leaves.', rep: ['local', -1], next: 's3' }] },
          { label: 'Offer to pay the debt in cargo', outcomes: [
            { p: 0.6, text: '{collector} weighs the hold, sniffs it and accepts a small crate of something unnamed.', cargo: ['textiles', 2, 4], next: 's3' },
            { p: 0.4, text: '{collector} declines, citing a paragraph of the contract nobody has read.', next: 's3' }] }] },
      { id: 's3', title: 'The Settlement',
        text: '{creditor} sends a letter. It is a model of its kind: contrite, itemised and printed on very good paper. It offers a settlement, and a position on a list.',
        choices: [
          { label: 'Accept the standard settlement', outcomes: [
            { p: 1, text: 'The debt is cancelled. The list is a list of people who are never to be bothered again, and you are first on it.', credits: [600, 1200], rep: ['local', 2] }] },
          { label: 'Ask for a finder\'s commission', requires: { flags: ['tpl_collector_ally'] }, outcomes: [
            { p: 0.7, text: '{collector} signs it off, with a rueful smile. The commission covers your docking fees for the year.', credits: [1600, 2800], rep: ['local', 3] },
            { p: 0.3, text: 'The commission is approved, but it is paid in the creditor\'s own scrip, which has a distinct taste.', credits: [400, 800] }] },
          { label: 'Frame the letter and ignore it', outcomes: [
            { p: 1, text: 'It looks very good on the wall. You will, in due course, be proved wrong about ignoring it.', data: [80, 220] }] }] }] },
];
