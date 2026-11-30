import type { EventChain } from '../../schema';

// Derelict-boarding chains. `static` is the original authored chain and stays first.
export const DERELICT_CHAINS: EventChain[] = [
  { id: 'static', title: 'A Voice in the Static', where: 'derelict', start: 'hail',
    steps: [
      { id: 'hail', title: 'A Voice in the Static',
        text: 'The derelict is dead, but its short-range transmitter is looping a human voice: a name, a berth number, and the word "please".',
        choices: [
          { label: 'Trace the signal', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scan finds a sealed locker in the aft hold, with a battery still alive inside it.', next: 'locker' }] },
          { label: 'Follow the voice blindly', outcomes: [
            { p: 0.6, text: 'You find the locker after an hour of crawling through frozen corridors.', next: 'locker' },
            { p: 0.4, text: 'A bulkhead gives way. You leave with a bruised team and nothing to show for it.', hull: 0.1 }] },
          { label: 'Mark it and move on', outcomes: [{ p: 1, text: 'You log the position for the next ship through.', data: [40, 120] }] }] },
      { id: 'locker', title: 'The Locker',
        text: 'Inside the locker, a pilot\'s survival suit, a ring of keys, and a datapad showing the name of a courier firm that no longer exists.',
        choices: [
          { label: 'Take the datapad to a local authority', outcomes: [
            { p: 1, text: 'A clerk reads the manifest, goes pale, and files a salvage claim in your name.', rep: ['local', 4], credits: [800, 1800], next: 'claim' }] },
          { label: 'Keep the keys and sell the datapad', outcomes: [
            { p: 1, text: 'A broker asks no questions and pays well. You sleep badly for a week.', credits: [1500, 2800], rep: ['local', -2] }] }] },
      { id: 'claim', title: 'The Claim',
        text: 'The salvage claim lists a hold still sealed in a long-term bay at a nearby station, and the berth number matches the voice.',
        choices: [
          { label: 'Open the hold', outcomes: [
            { p: 0.7, text: 'Mail, spares and a small crate of electronics. All yours.', cargo: ['electronics', 3, 6] },
            { p: 0.3, text: 'Empty but for a thank-you note in a stranger\'s handwriting.', data: [100, 250] }] }] }] },

  { id: 'd_ward', title: 'The Ward Ship', where: 'derelict', start: 'dock', tags: ['hospital', 'melancholy'],
    steps: [
      { id: 'dock', title: 'Red Cross, Faded',
        text: 'A hospital ship, hull stripes sun-bleached to pink. Its beacon says it is still accepting patients. The airlock cycles for you on the first knock, which is more manners than most stations manage.',
        choices: [
          { label: 'Walk the wards', outcomes: [
            { p: 0.7, text: 'Forty beds, made. Nobody in them. The charts at the foot of each bed are all filled in, up to the same day.', next: 'wards' },
            { p: 0.3, text: 'A pressure door slams on the way in. You come out the long way, rattled and short a few panels.', hull: 0.05, next: 'wards' }] },
          { label: 'Strip the pharmacy from the dock', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, text: 'The rig peels the pharmacy wall off in one piece. The crates behind it are sealed and in date.', cargo: ['medicine', 3, 6] }] },
          { label: 'Leave it be', outcomes: [{ p: 1, text: 'You log it as a grave and back away. The beacon keeps welcoming people to nobody.', rep: ['local', 2] }] }] },
      { id: 'wards', title: 'The Last Chart',
        text: 'The final entry in the duty log is not a diagnosis. It reads: "Quarantine lifted. Everyone well. Staff gone to look for relatives. Please keep the lights on."',
        choices: [
          { label: 'Copy the logs for the relatives\' registry', outcomes: [
            { p: 1, text: 'You spend a day transcribing names. A registry clerk will be glad of them. A few families will be more than glad.', days: 1, data: [80, 200], rep: ['local', 5], effects: { setFlags: ['lore_ward_logs'] }, next: 'pharmacy' }] },
          { label: 'Take the medical stock and go', outcomes: [
            { p: 1, text: 'It sells easily. The ship goes dark behind you as the power draw drops.', cargo: ['medicine', 2, 5], credits: [600, 1400], next: 'pharmacy' }] }] },
      { id: 'pharmacy', title: 'The Keys to the Dispensary',
        text: 'A locked cabinet in the dispensary has a tag: "Controlled. Return to Matron." The Matron is nowhere. The lock is small and the cabinet is very old.',
        choices: [
          { label: 'Pick the lock', outcomes: [
            { p: 0.6, text: 'Sealed ampoules, valuable and perfectly legal in the right hands. Yours are close enough.', credits: [1200, 2600] },
            { p: 0.4, text: 'The cabinet is trapped with a nasty, old-fashioned gas. You stagger out and lose a day to the cough.', days: 1, hull: 0.05 }] },
          { label: 'Leave it locked for the Matron', outcomes: [
            { p: 1, text: 'You hang the key back on its hook. It seems right. It does not pay.', rep: ['local', 3] }] }] }] },

  { id: 'd_ward_return', title: 'The Ward Ship Wakes', where: 'derelict', start: 'hail', requires: { flags: ['lore_ward_logs'], notFlags: ['fav_ward_closed'] }, tags: ['hospital', 'tender'],
    steps: [
      { id: 'hail', title: 'A Hail From a Name',
        text: 'A shuttle hails you, and the pilot gives a surname you copied from a chart last week. She has been looking for her grandfather for twenty years. She asks if the ward ship is the one you read about.',
        choices: [
          { label: 'Guide her to the ward ship', outcomes: [
            { p: 1, text: 'You dock together and find his bed. She says nothing for a long time, then asks for a moment.', next: 'bed' }] },
          { label: 'Charge for the coordinates', outcomes: [
            { p: 0.5, text: 'She pays without argument, which is worse than an argument.', credits: [700, 1500], rep: ['local', -3] },
            { p: 0.5, text: 'She pays, then reports you. A clerk has opinions about people who sell grief.', credits: [700, 1500], rep: ['local', -5] }] }] },
      { id: 'bed', title: 'Bed Nineteen',
        text: 'Under the pillow is a tin of buttons and a note. The pilot reads it aloud: it names a hidden berth where the old man kept a lifetime of savings, "for whoever comes".',
        choices: [
          { label: 'Help her open the berth', outcomes: [
            { p: 1, text: 'She keeps the lion\'s share and insists you take a cut. Her family sends you a card, quite large.', credits: [900, 1800], rep: ['local', 6], effects: { setFlags: ['fav_ward_closed'], rep: { independent: 3 } }, next: 'berth' }] },
          { label: 'Suggest the ship\'s medical stock is a fair fee', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, text: 'She shrugs. It is his ship and now hers. You load what the rig can reach.', cargo: ['medicine', 3, 6], rep: ['local', -1] }] }] },
      { id: 'berth', title: 'Lights On',
        text: 'Before she leaves, she asks you to restart the ward ship\'s reactor so the beacon is real again. There is just enough fuel in the tanks to do it, or to power your own fusion drive.',
        choices: [
          { label: 'Give the ward the fuel', cost: 150, outcomes: [
            { p: 1, text: 'The lights come on, row by row. She salutes the ship, then you.', rep: ['local', 6], data: [60, 160] }] },
          { label: 'Wish her well and leave', outcomes: [{ p: 1, text: 'She nods. Everybody is busy, and this was never your ship.' }] }] }] },

  { id: 'd_tax', title: 'Somebody\'s Tax Problem', where: 'derelict', start: 'hold', tags: ['cargo', 'comic'],
    steps: [
      { id: 'hold', title: 'Hold Full, Papers Missing',
        text: 'The freighter is crammed to the bulkheads with crates of one thing, and every crate has a customs stamp over a different customs stamp. Whoever lost this ship was avoiding a lot of tax in a very organized way.',
        choices: [
          { label: 'Check the crate contents', outcomes: [
            { p: 0.6, text: 'Luxury goods, sealed and in good order. Somebody\'s retirement.', cargo: ['luxuries', 3, 6], next: 'paper' },
            { p: 0.4, text: 'Machinery parts, which is a disappointing retirement but a real one.', cargo: ['machinery', 3, 5], next: 'paper' }] },
          { label: 'Scan for forged seals', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scanner shows two crate layers: honest goods on top, tax-dodging reliquary beneath.', cargo: ['luxuries', 4, 7], next: 'paper' }] },
          { label: 'Leave it, it smells of paperwork', outcomes: [{ p: 1, text: 'You file a one-line report and fly on, a free person.', rep: ['local', 2] }] }] },
      { id: 'paper', title: 'The Auditor\'s Shuttle',
        text: 'A tax shuttle matches velocity before you can undock. A weary clerk in a rumpled uniform asks, almost apologetically, whether you have been aboard the freighter, and what you found.',
        choices: [
          { label: 'Hand over the manifest and cooperate', outcomes: [
            { p: 1, text: 'He thanks you profusely, stamps something, and quietly lets you keep a share. He remembers you.', credits: [500, 1100], rep: ['local', 4], effects: { setFlags: ['fav_tax_clerk'] }, next: 'penalty' }] },
          { label: 'Insist you found only empty crates', outcomes: [
            { p: 0.5, text: 'He sighs, checks, finds you cleaner than the crates, and leaves.', next: 'penalty' },
            { p: 0.5, text: 'He checks your hold. The fine is calculated to the credit.', credits: [-1500, -600], rep: ['local', -4], next: 'penalty' }] }] },
      { id: 'penalty', title: 'The Receipt',
        text: 'Weeks later, a receipt arrives with a bonus line: a "voluntary disclosure rebate" you did not ask for. It is attached to a complaint form about the ship\'s original owners.',
        choices: [
          { label: 'File the complaint', outcomes: [
            { p: 1, text: 'The owners are fined into oblivion. You get a small cut and a pleasant letter.', credits: [900, 2200], rep: ['local', 3] }] },
          { label: 'Bin the form', outcomes: [
            { p: 1, text: 'You keep the rebate and ignore the rest. Some forms deserve to be lost.', credits: [300, 700] }] }] }] },

  { id: 'd_hulk', title: 'The Smuggler\'s Hulk', where: 'derelict', start: 'approach', tags: ['smuggler', 'tense'],
    steps: [
      { id: 'approach', title: 'Hidden Compartments',
        text: 'The hulk looks like scrap on every scan. That is the point. Its hold has more false floors than a bad accountant. A painted-over sign near the dock reads "Back in five minutes", dated years ago.',
        choices: [
          { label: 'Hunt for the hidden holds', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scanner finds three voids behind the engine casing. The first is empty. The second is not.', next: 'stash' }] },
          { label: 'Cut open the false floors', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.7, text: 'The rig opens the floor in four minutes. You find a trove under it.', next: 'stash' },
            { p: 0.3, text: 'There is a pressure trap under the plating. It lets go all at once.', hull: 0.1, next: 'stash' }] },
          { label: 'Ask the clerk\'s favour', requires: { flags: ['fav_tax_clerk'] }, outcomes: [
            { p: 1, text: 'You mention the tax clerk. A few days later, a sealed packet of the hulk\'s old route book turns up in your mail. He has the right sort of friends.', data: [200, 500], next: 'stash' }] }] },
      { id: 'stash', title: 'The Stash',
        text: 'A crate of arms, a crate of glint, and a ledger in code. A single light blinks in the dark. The hulk is not as dead as it looks: a trigger inside the crate is wired to something large.',
        choices: [
          { label: 'Cut the wiring carefully', outcomes: [
            { p: 0.6, text: 'The wire comes free. Nothing explodes. You breathe again.', cargo: ['glint', 2, 4], credits: [1500, 3200] },
            { p: 0.4, text: 'It was a decoy and the real one is under your feet. The bang is loud.', hull: 0.2, cargo: ['glint', 1, 2] }] },
          { label: 'Take the ledger and run', outcomes: [
            { p: 1, text: 'You leave the crates and go. The ledger is in a code that someone, somewhere, will pay to have read.', next: 'fence' }] },
          { label: 'Report the hulk to the authorities', outcomes: [
            { p: 1, text: 'Patrol cutters tow it away within a day. You get a stamped thank-you and a modest bounty.', credits: [500, 1200], rep: ['local', 6] }] }] },
      { id: 'fence', title: 'The Fence',
        text: 'A broker at the next port reads three lines of the ledger, closes it, and asks where you got it. His hands are very steady, which is how you know.',
        choices: [
          { label: 'Sell it, and say nothing', outcomes: [
            { p: 1, text: 'He pays handsomely, assuming you never meet the original owners. You are now a person who has sold this ledger.', data: [300, 800], credits: [800, 1800], rep: ['local', -2] }] },
          { label: 'Hand it to the port authority instead', outcomes: [
            { p: 0.6, text: 'An officer thanks you with the face of someone who already knew. A modest reward follows.', credits: [500, 1100], rep: ['local', 5] },
            { p: 0.4, text: 'The officer reads three lines, closes it, and asks where you got it. You spend a long afternoon explaining.', days: 1, rep: ['local', 1] }] }] }] },

  { id: 'd_liner', title: 'The Last Gala', where: 'derelict', start: 'ballroom', tags: ['liner', 'melancholy'],
    steps: [
      { id: 'ballroom', title: 'Ballroom, Pressurized',
        text: 'The liner\'s ballroom is perfect. Tables laid, glasses poured, a chamber orchestra in their seats, all of them quite dead and still in tune. The air is thin but you can breathe it, just.',
        choices: [
          { label: 'Take the silver and the wine', outcomes: [
            { p: 0.7, text: 'Gleaming silverware and a case of something vintage. The orchestra does not object.', cargo: ['luxuries', 3, 6], credits: [500, 1200], next: 'suite' },
            { p: 0.3, text: 'A chandelier, held by a single cable, lets go as you lift the tray.', hull: 0.05, cargo: ['luxuries', 1, 3], next: 'suite' }] },
          { label: 'Find the purser\'s office', outcomes: [
            { p: 1, text: 'The office has a safe, and the safe has a ledger: passenger names and the cargo of their private berths.', data: [150, 400], effects: { setFlags: ['lore_liner_ledger'] }, next: 'suite' }] },
          { label: 'Pay your respects and go', outcomes: [{ p: 1, text: 'You bow to the orchestra. Out of nowhere, you feel that you were meant to.', rep: ['local', 3] }] }] },
      { id: 'suite', title: 'The Owner\'s Suite',
        text: 'The owner\'s suite is sealed from inside. A note on the door: "Do not disturb, I am working on my memoirs." The handle is warm, impossibly warm for a dead ship.',
        choices: [
          { label: 'Open the door', outcomes: [
            { p: 0.5, text: 'A small heater, still running on a trickle line, and a manuscript. The first page is a very good joke.', data: [100, 300], next: 'safe' },
            { p: 0.5, text: 'A fire-suppression charge fires on opening. You are fine. The manuscript, less so.', hull: 0.05, next: 'safe' }] },
          { label: 'Use the salvage rig on the wall', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, text: 'The rig makes a new door. You find a wall safe and the heater, both undamaged.', credits: [1200, 2600], next: 'safe' }] }] },
      { id: 'safe', title: 'The Jewel Case',
        text: 'The suite safe holds a jewel case with a card: "For my daughter, to be opened on her wedding day". Next to it, a bank note in a forgotten currency.',
        choices: [
          { label: 'Keep the jewels', outcomes: [
            { p: 1, text: 'The jewels are real. A dealer values them, hands you the money and asks nothing more.', credits: [2000, 4200], rep: ['local', -3] }] },
          { label: 'Match the ledger to the daughter\'s name', requires: { flags: ['lore_liner_ledger'] }, outcomes: [
            { p: 1, text: 'The purser\'s ledger lists her married name and address. She is alive, astonished, and generous.', credits: [1500, 2800], rep: ['local', 7] }] },
          { label: 'Track down the daughter', outcomes: [
            { p: 0.5, text: 'A registry finds her at last. She weeps and insists on a reward.', credits: [1000, 2000], rep: ['local', 7] },
            { p: 0.5, text: 'The daughter died childless. The registry thanks you and offers an official finder\'s fee.', credits: [500, 900], rep: ['local', 4] }] }] }] },

  { id: 'd_warship', title: 'The Gutted Cruiser', where: 'derelict', start: 'breach', tags: ['warship', 'tense'],
    steps: [
      { id: 'breach', title: 'Broken Back',
        text: 'A warship, broken in two, the halves drifting a kilometre apart. Her weapons are gone but her armour is intact. Her transponder wails a call sign that matches a Hegemony talon you know by reputation.',
        choices: [
          { label: 'Pick the armour apart', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.8, text: 'Plate after plate comes free. You haul out a ridiculous tonnage of good alloy.', cargo: ['alloys', 4, 8], next: 'bridge' },
            { p: 0.2, text: 'A tensioned strut lets go. The rig survives; your temper does not.', hull: 0.1, cargo: ['alloys', 1, 3], next: 'bridge' }] },
          { label: 'Slip inside the forward half', outcomes: [
            { p: 0.6, text: 'Dark halls, a chart table, a bridge with a captain\'s chair still occupied by something that was once a captain.', next: 'bridge' },
            { p: 0.4, text: 'Booby-trapped hatch. Not new. Not funny either.', hull: 0.1, next: 'bridge' }] }] },
      { id: 'bridge', title: 'The Captain\'s Seat',
        text: 'The captain\'s log holds a recording: "Longshot will pick this up. Longshot, I told you to wait. The fleet broke because of a rumour. Please tell the Marshal the rumour was true."',
        choices: [
          { label: 'Take the log to Longshot', outcomes: [
            { p: 1, text: 'You broadcast it on his private band. A long silence follows, then a curt "noted".', rep: ['hegemony', 5], effects: { rival: { id: 'longshot', event: 'helped' }, setFlags: ['lore_longshot_log'] }, next: 'rumour' }] },
          { label: 'Sell the log to the highest bidder', outcomes: [
            { p: 1, text: 'A Combine broker pays a fortune. The talon will find out one day.', credits: [1800, 3500], rep: ['hegemony', -5], effects: { rival: { id: 'longshot', event: 'robbed' } }, next: 'rumour' }] },
          { label: 'Erase it. Nobody should hear that', outcomes: [
            { p: 1, text: 'You wipe the log and leave the chair as you found it. It feels like the clean thing, though it is a lie of omission.', rep: ['hegemony', 1], next: 'rumour' }] }] },
      { id: 'rumour', title: 'The Rumour',
        text: 'Longshot\'s ship drops out of lightspeed at the edge of range, hails you once, and holds position. He says nothing about the log. He just asks if you need an escort out.',
        choices: [
          { label: 'Accept the escort', requires: { flags: ['lore_longshot_log'] }, outcomes: [
            { p: 1, text: 'He flies wing for an hour in total silence, then peels away. The silence was the thanks.', rep: ['hegemony', 4], data: [100, 300] }] },
          { label: 'Refuse and power away', outcomes: [
            { p: 0.7, text: 'He lets you go. This time.' },
            { p: 0.3, text: 'He fires a warning shot, a perfect one. You flinch anyway.', hull: 0.05, rep: ['hegemony', -3] }] }] }] },

  { id: 'd_crewlog', title: 'The Log That Won\'t Stop', where: 'derelict', start: 'tune', tags: ['eerie', 'log'],
    steps: [
      { id: 'tune', title: 'Day 3,114',
        text: 'The ship\'s voice recorder is still running. Every few minutes, a flat, tired voice reads a status report: "Day 3,114. Crew of four. Reactor nominal. Morale, unchanged." The crew deck is empty and tidy.',
        choices: [
          { label: 'Listen to the whole log', outcomes: [
            { p: 1, text: 'Four people, two voices. Then one voice. The last entries are cheerful in a way that makes your teeth hurt.', days: 1, next: 'deck' }] },
          { label: 'Trace where the voice comes from', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scanner finds a speaker in the ventilation shaft, and a small power cell running it alone.', next: 'deck' }] },
          { label: 'Cut the recorder', outcomes: [
            { p: 1, text: 'You hold the cut button. It is a very quiet ship after that. You take a data core and go.', data: [100, 260] }] }] },
      { id: 'deck', title: 'The Last Entry',
        text: 'The last entry: "I am the only one. The others are fine, just not here. I keep the log going in case someone needs to know the ship was well run." There is a bunk, tidied, and a coded drawer.',
        choices: [
          { label: 'Open the drawer', outcomes: [
            { p: 0.6, text: 'A life\'s savings in neat bundles. A note: "For anyone who listens to the end."', credits: [1500, 3000], rep: ['local', 3], next: 'end' },
            { p: 0.4, text: 'Just a sheaf of letters, none sent. You carry them out.', data: [60, 180], next: 'end' }] },
          { label: 'Leave it as it is', outcomes: [
            { p: 1, text: 'You leave the drawer alone. It was somebody\'s, and that is enough.', rep: ['local', 4], next: 'end' }] }] },
      { id: 'end', title: 'Say Something',
        text: 'Before you go, the recorder prompts: "End of log. Would you like to add a comment?" A small microphone light blinks, patient, unhurried.',
        choices: [
          { label: 'Say the ship was well run', outcomes: [
            { p: 1, text: 'The recorder thanks you in the same flat voice and finally falls silent. You are not sure who is more relieved.', rep: ['local', 4], data: [40, 120] }] },
          { label: 'Say nothing', outcomes: [
            { p: 1, text: 'The recorder resumes its status report as you undock. Day 3,115.' }] }] }] },

  { id: 'd_probe', title: 'The Old Probe', where: 'derelict', start: 'tumble', tags: ['probe', 'precursor', 'eerie'],
    steps: [
      { id: 'tumble', title: 'Tumbling Metal',
        text: 'A small survey probe, older than any flag you know, tumbles in slow circles. Its casing has no maker\'s mark. It is warm, and beeping in a rhythm you almost recognise.',
        choices: [
          { label: 'Match its spin and capture it', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 0.8, text: 'A clean catch. The probe settles in your bay and goes quiet.', next: 'core' },
            { p: 0.2, text: 'The probe clips your hull on the way in. It is still pleased with itself.', hull: 0.05, next: 'core' }] },
          { label: 'Scan it from a distance', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'A faint, repeating glyph pattern shows in the casing. You record it.', data: [150, 400], next: 'core' }] },
          { label: 'Fire at it', outcomes: [
            { p: 1, text: 'The probe breaks up in a glittering cloud. You collect only noise.', data: [20, 60] }] }] },
      { id: 'core', title: 'The Core',
        text: 'The probe\'s core is a block of crystal that hums when you touch it. The hum matches the one in the ruins. It seems to respond to your breathing.',
        choices: [
          { label: 'Open the core', outcomes: [
            { p: 0.5, text: 'The core splits cleanly. Inside is a thread of data, a single repeated phrase.', data: [400, 900], effects: { codex: ['pre_echo'] }, next: 'answer' },
            { p: 0.5, text: 'The core cracks and releases a pulse that sets every screen aboard flickering. When it ends, your logs contain a message you did not write.', data: [200, 500], effects: { codex: ['pre_echo'] }, next: 'answer' }] },
          { label: 'Sell it sealed to a collector', outcomes: [
            { p: 1, text: 'A Combine buyer pays handsomely and carries it off without opening it.', credits: [2000, 4000], rep: ['combine', 2] }] }] },
      { id: 'answer', title: 'Answer or Not',
        text: 'The phrase repeats until you speak. It sounds like a greeting, or a question. You are not sure which, and the probe seems to be waiting.',
        choices: [
          { label: 'Answer back', outcomes: [
            { p: 0.5, text: 'The core pulses once and goes dark. Whatever it was waiting for, it got it.', data: [300, 700], rep: ['covenant', 3] },
            { p: 0.5, text: 'The core goes dark, and every instrument aboard briefly reads a number that should not exist.', data: [200, 500] }] },
          { label: 'Stay quiet and leave', outcomes: [
            { p: 1, text: 'You stow it and say nothing. It keeps asking all the way to the next system.', data: [100, 300] }] }] }] },

  { id: 'd_reefer', title: 'The Cold Freighter', where: 'derelict', start: 'hull', tags: ['freighter', 'comic'],
    steps: [
      { id: 'hull', title: 'Frost on the Outside',
        text: 'A refrigerated freighter coated in frost. The hold thermostat is broken: it reads minus forty on one side and a lovely twenty on the other. Between those lies either a fortune or a stink.',
        choices: [
          { label: 'Open the cold side', outcomes: [
            { p: 0.7, text: 'Perfectly frozen food, crate after crate. The ship was a very good fridge.', cargo: ['food', 5, 9], next: 'warm' },
            { p: 0.3, text: 'The door is iced shut. You spend a day with a heat torch.', days: 1, cargo: ['food', 3, 5], next: 'warm' }] },
          { label: 'Open the warm side', outcomes: [
            { p: 0.4, text: 'Biologics, still viable, still faintly moving. You close the lid gently.', cargo: ['biologics', 2, 4], next: 'warm' },
            { p: 0.6, text: 'Twenty degrees is not a good temperature for fish. Your nose files a complaint.', hull: 0.05, next: 'warm' }] }] },
      { id: 'warm', title: 'Thermostat Dispute',
        text: 'A voice on the intercom, a recording: "If you are reading this, Captain Fenn did not break the thermostat, whatever the owners say. Please tell them." It sounds quite embarrassed about being a ghost.',
        choices: [
          { label: 'Keep the cargo and ignore the plea', outcomes: [
            { p: 1, text: 'The cargo sells well. The thermostat remains a mystery.', credits: [900, 2000] }] },
          { label: 'Carry the plea to the owners', outcomes: [
            { p: 0.6, text: 'The owners are mortified, pay a gratuity and print an apology in the papers.', credits: [1000, 2400], rep: ['local', 5], next: 'thank' },
            { p: 0.4, text: 'The owners do not read, or care. You get a polite brush-off.', rep: ['local', 1], next: 'thank' }] }] },
      { id: 'thank', title: 'A Dinner Invitation',
        text: 'A week later, a formal invitation: the Fenn family dinner, dress code "smart but forgiving". The family is proud, wants to thank you, and has made far too much casserole.',
        choices: [
          { label: 'Attend', cost: 100, outcomes: [
            { p: 1, text: 'The casserole is awful. The conversation is lovely. They give you a very good tip on a hidden route.', rep: ['local', 4], data: [100, 300] }] },
          { label: 'Send flowers', outcomes: [{ p: 1, text: 'The flowers arrive wilted. The sentiment arrives intact.', rep: ['local', 1] }] }] }] },

  { id: 'd_lifeboat', title: 'The Lifeboat', where: 'derelict', start: 'drift', tags: ['rescue', 'tense'],
    steps: [
      { id: 'drift', title: 'One Seat Taken',
        text: 'A lifeboat built for twelve, drifting in the dark. One seat is occupied and the occupant is breathing. A weak distress call asks, over and over, "is this the lane to Harlow?"',
        choices: [
          { label: 'Take the survivor aboard', outcomes: [
            { p: 1, text: 'She is a purser, delirious and thin, and clutches a leather bag as if it were a baby.', next: 'purser' }] },
          { label: 'Call it in and wait', outcomes: [
            { p: 0.6, text: 'A patrol arrives in time. They take the survivor and file your assistance.', rep: ['local', 4] },
            { p: 0.4, text: 'The patrol arrives late. The lifeboat is silent. You wish you had acted sooner.', rep: ['local', -2] }] },
          { label: 'Scan her for contraband first', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'No weapons, no stowaways, but a heavy sealed bag. Interesting.', next: 'purser' }] }] },
      { id: 'purser', title: 'The Bag',
        text: 'She wakes in your bunk, grips the bag, and says it belongs to a firm in Harlow that will pay for its return. She offers a share if you deliver it. She is evasive about what is inside.',
        choices: [
          { label: 'Look inside', outcomes: [
            { p: 0.5, text: 'Bearer bonds and a coded bank card. Dull, valuable and very probably legal.', next: 'harlow' },
            { p: 0.5, text: 'Rare earth samples, wrapped in a hospital gown. She is a little embarrassed.', cargo: ['rareearth', 1, 3], next: 'harlow' }] },
          { label: 'Deliver it unopened', outcomes: [
            { p: 1, text: 'You keep your word. Her relief is real.', rep: ['local', 3], next: 'harlow' }] }] },
      { id: 'harlow', title: 'Harlow',
        text: 'At the Harlow counter, an official counts the contents, stamps a form, and says the firm closed years ago. The funds belong to "whoever delivers them", under a forgotten clause.',
        choices: [
          { label: 'Claim the funds', outcomes: [
            { p: 1, text: 'The purser shrugs, takes a modest cut, and tips her cap. A tidy outcome.', credits: [2000, 4000] }] },
          { label: 'Give the purser the lot', outcomes: [
            { p: 1, text: 'She stares, then cries. Hers is a story the port hears about for weeks.', rep: ['local', 7], data: [60, 150] }] }] }] },

  { id: 'd_tug', title: 'The Tug That Held On', where: 'derelict', start: 'tow', tags: ['salvage', 'tense'],
    steps: [
      { id: 'tow', title: 'Still Towing',
        text: 'A salvage tug, drive long dead, still locked to a bulk hauler three times her size. The cable has held for years. Both ships are slowly tumbling, and neither wants to let go.',
        choices: [
          { label: 'Cut the cable and take the tug', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.7, text: 'The cable parts with a crack. You pocket the tug\'s engine core.', cargo: ['machinery', 2, 5], next: 'hauler' },
            { p: 0.3, text: 'The cable whips back across your bow. It is a very big cable.', hull: 0.15, next: 'hauler' }] },
          { label: 'Board the hauler along the cable', outcomes: [
            { p: 1, text: 'A long, silent crawl along a cable in the black. You emerge at the hauler\'s cargo door.', next: 'hauler' }] },
          { label: 'Report both and leave', outcomes: [
            { p: 1, text: 'A salvage firm pays for the position. It is a sensible and unsatisfying finish.', credits: [400, 900] }] }] },
      { id: 'hauler', title: 'The Hauler\'s Hold',
        text: 'The hauler\'s hold is stacked with refined ferrous. The cargo is worth a lot, and the tug\'s crew log says they were hauling it to safety when they lost power.',
        choices: [
          { label: 'Take the cargo', outcomes: [
            { p: 0.7, text: 'A big haul, clean and heavy.', cargo: ['ferrous', 6, 12], credits: [500, 1200], next: 'claim' },
            { p: 0.3, text: 'The cargo is welded in place. You take what the rig can separate.', cargo: ['ferrous', 2, 5], days: 1, next: 'claim' }] },
          { label: 'Tag it for the original owners', outcomes: [
            { p: 1, text: 'You tag the hold and send the position to the haulage guild. They pay a finder\'s fee.', credits: [900, 1800], rep: ['local', 4], next: 'claim' }] }] },
      { id: 'claim', title: 'Tug Captain\'s Letter',
        text: 'In the tug\'s cab, a letter in careful print: "If found, the tug is not for sale. If you must, give her a decent burial." A decent burial is expensive.',
        choices: [
          { label: 'Give her a proper burial', cost: 300, outcomes: [
            { p: 1, text: 'You set the tug on a clean trajectory toward the nearest star. It feels right. The star does not respond.', rep: ['local', 6] }] },
          { label: 'Sell her for scrap', outcomes: [
            { p: 1, text: 'The yard pays a fair price and asks no questions about the letter.', credits: [700, 1600], rep: ['local', -2] }] }] }] },

  { id: 'd_survey', title: 'The Survey Ship That Saw Too Much', where: 'derelict', start: 'mast', tags: ['survey', 'precursor', 'eerie'],
    steps: [
      { id: 'mast', title: 'Antenna Out',
        text: 'A research cutter with a huge sensor mast, locked in place and aimed at a spot of empty space. Her crew left in a hurry: coffee mugs, half-finished meals, a screen with a single line of text: "Do not look at it for long."',
        choices: [
          { label: 'Look where the mast points', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 0.7, text: 'There is nothing there, then briefly there is a pattern. It resolves into a ruined arc, and then it is gone.', data: [300, 700], next: 'notes' },
            { p: 0.3, text: 'You look too long. A headache sets in and nothing else.', days: 1, data: [100, 300], next: 'notes' }] },
          { label: 'Read the crew notes instead', outcomes: [
            { p: 1, text: 'The notes talk about a pattern they cannot name, glyphs that shift when watched.', next: 'notes' }] },
          { label: 'Turn the mast away', outcomes: [
            { p: 1, text: 'The mast does not budge. You give up and go home early.', rep: ['local', 1] }] }] },
      { id: 'notes', title: 'The Glyph Sheets',
        text: 'The crew copied the glyphs onto paper: four sheets, each different. The last sheet is crossed out, with a single word written in the margin: "Don\'t".',
        choices: [
          { label: 'Take all four sheets', outcomes: [
            { p: 0.6, text: 'The sheets are brittle, strange and absolutely unlike any script you know.', data: [400, 1000], effects: { codex: ['pre_glyphs'] }, next: 'last' },
            { p: 0.4, text: 'You take them, and for a week you dream in angles.', data: [300, 700], effects: { codex: ['pre_glyphs'] }, days: 1, next: 'last' }] },
          { label: 'Burn the last sheet', outcomes: [
            { p: 1, text: 'The paper curls and glows an odd green. You are satisfied and a little ashamed.', data: [150, 400], effects: { codex: ['pre_glyphs'] }, next: 'last' }] }] },
      { id: 'last', title: 'Who Are You Selling To',
        text: 'A Covenant archivist offers to buy the sheets as sacred text. A Combine buyer offers more, as a curiosity. The cutter\'s crew, you suspect, would have wanted neither.',
        choices: [
          { label: 'Sell to the Covenant', outcomes: [
            { p: 1, text: 'The archivist weeps, praises the sheets, and pays what she can.', credits: [900, 2000], rep: ['covenant', 6] }] },
          { label: 'Sell to the Combine', outcomes: [
            { p: 1, text: 'The buyer examines them under a lamp, nods, and pays double.', credits: [2200, 4200], rep: ['combine', 4] }] },
          { label: 'Keep them', outcomes: [
            { p: 1, text: 'You file them under "unsold" and lock the drawer. Sometimes the right call is to not call.', data: [100, 300] }] }] }] },

  { id: 'd_bait', title: 'The Wreck That Was Bait', where: 'derelict', start: 'signal', tags: ['pirate', 'tense'],
    steps: [
      { id: 'signal', title: 'Too Convenient',
        text: 'A wreck, nicely centred in your path, with a distress beacon and a sticker on the hull reading "Valuable Cargo Inside". The beacon is a model old pirates adore. The paint is fresh.',
        choices: [
          { label: 'Scan for hidden ships', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scanner shows a small ship, powered down, behind the wreck. You were right to wonder.', next: 'standoff' }] },
          { label: 'Board anyway', outcomes: [
            { p: 0.5, text: 'The cargo is a trap. Inside is a crate of bricks and a note: "Nice try".', next: 'standoff' },
            { p: 0.5, text: 'A hatch slams shut. Something large wakes in the dark.', hull: 0.1, next: 'standoff' }] },
          { label: 'Fly on by', outcomes: [{ p: 1, text: 'You skirt wide. Behind you, something small powers up and thinks better of it.' }] }] },
      { id: 'standoff', title: 'Gutter Says Hello',
        text: 'A voice you know from reputation: "Hey, friend. Gutter here, Dessa Rook, redwake of the finest sort. You found my little trap. Congratulations. Now, shall we split what you were carrying?"',
        choices: [
          { label: 'Refuse and open fire', outcomes: [
            { p: 0.5, text: 'Your guns clip her bow, and she breaks off, swearing.', rep: ['redwake', -4], effects: { rival: { id: 'gutter', event: 'met' } }, next: 'chase' },
            { p: 0.5, text: 'She is faster than she looks. You limp away, bruised.', hull: 0.1, rep: ['redwake', -4], effects: { rival: { id: 'gutter', event: 'fled' } }, next: 'chase' }] },
          { label: 'Pay a toll', cost: 400, outcomes: [
            { p: 1, text: 'She counts it twice, pockets it, and wishes you a good day. A model of civility.', rep: ['redwake', 2], effects: { rival: { id: 'gutter', event: 'robbed' } }, next: 'chase' }] },
          { label: 'Offer a deal: a job you both want', outcomes: [
            { p: 0.5, text: 'She grins and shares a tip on a nearby wreck. You like her more than you should.', data: [150, 400], rep: ['redwake', 3], effects: { rival: { id: 'gutter', event: 'helped' } }, next: 'chase' },
            { p: 0.5, text: 'She laughs in your face and takes the toll anyway.', credits: [-600, -300], effects: { rival: { id: 'gutter', event: 'insulted' } }, next: 'chase' }] }] },
      { id: 'chase', title: 'The Real Wreck',
        text: 'Whatever else, the wreck itself is real: a genuine freighter cut in half. Gutter did not touch the hold because she needed the cargo bay as a prop. Nobody has looked behind the prop.',
        choices: [
          { label: 'Search behind the prop', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, text: 'Behind the prop, a real hold of electronics, untouched. Gutter\'s trap hid a prize.', cargo: ['electronics', 4, 8], credits: [800, 1800] }] },
          { label: 'Leave. You have had enough of this', outcomes: [
            { p: 1, text: 'You leave a bit poorer and quite a lot wiser.', rep: ['local', 1] }] }] }] },
];
