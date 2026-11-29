import type { EventChain } from '../../schema';

// Chains that can fire anywhere. Sandbox flags set here are read here:
// fav_ferry (distress), fav_pilgrims (toll), fav_stowaway (rumour), fav_mutineers (bounty), lore_vault_rumour (beacon).
export const ANY_CHAINS: EventChain[] = [
  { id: 'x_distress_cold', title: 'Cold Distress Call', where: 'any', tags: ['distress', 'tense'], start: 'call',
    steps: [
      { id: 'call', title: 'Cold Distress Call',
        text: 'A distress call, three words long, repeating every nine seconds. The sender gives a position and no ship name. Nobody forgets the ship name when they are really in trouble, which is the problem.',
        choices: [
          { label: 'Answer and approach', outcomes: [
            { p: 0.6, text: 'A small hauler, engines dark, crew waving a lantern at the viewport. Real.', next: 'hauler' },
            { p: 0.4, text: 'Two hidden skiffs light up and take a bite out of your plating before you leave.', hull: 0.12, rep: ['local', -2] }] },
          { label: 'Sweep the area first', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'One hull, one heat signature, no one else for a million kilometres. Honest trouble.', next: 'hauler' }] },
          { label: 'Relay it to the nearest station', outcomes: [
            { p: 1, text: 'Dispatch thanks you and sends someone else. You get a small finder\'s fee for the paperwork.', credits: [300, 700], rep: ['local', 2] }] }] },
      { id: 'hauler', title: 'Dark Hauler',
        text: 'The captain has a dead coupling and a hold of frozen produce that will not wait. Their tow rate is a handshake, a promise and a crate of something that looks edible.',
        choices: [
          { label: 'Tow them to port', cost: 120, outcomes: [
            { p: 0.7, text: 'You burn fuel and a day. The captain weeps, then argues about the tow price.', days: 1, rep: ['local', 5], credits: [900, 1800], next: 'thanks' },
            { p: 0.3, text: 'The tow line snaps and whips across your hull. They still pay.', hull: 0.08, credits: [500, 1000], next: 'thanks' }] },
          { label: 'Fix the coupling with your salvage rig', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, text: 'Twenty minutes of work. The captain tries to pay you in cabbages. You take the cabbages and a real payment.', cargo: ['food', 3, 6], credits: [800, 1500], rep: ['local', 4], next: 'thanks' }] },
          { label: 'Take the cargo as salvage fee', outcomes: [
            { p: 1, text: 'They hand it over with a look you will remember at three in the morning.', cargo: ['food', 8, 14], rep: ['local', -4] }] }] },
      { id: 'thanks', title: 'A Stranger\'s Thanks',
        text: 'The captain presses a worn data chip into your hand. "A lane the survey missed. The ferry pilots use it. Tell them I sent you."',
        choices: [
          { label: 'Keep the chip', outcomes: [
            { p: 1, text: 'The lane saves you two days and a lot of tolls. Someone owes you a drink.', fuel: 8, data: [60, 160], effects: { setFlags: ['fav_ferry'] } }] },
          { label: 'Decline politely', outcomes: [
            { p: 1, text: '"Then take this," says the captain, and sells you cheap spare parts. You feel decent about it.', cargo: ['machinery', 1, 3] }] }] }] },

  { id: 'x_inspector_quota', title: 'The Inspector\'s Quota', where: 'any', tags: ['customs', 'comic'], start: 'hail',
    steps: [
      { id: 'hail', title: 'The Inspector\'s Quota',
        text: 'A customs cutter pulls alongside. The inspector explains, with a straight face, that the monthly quota of violations has not been met and that you look like a ship with potential.',
        choices: [
          { label: 'Submit to inspection', outcomes: [
            { p: 0.5, text: 'Clean. The inspector looks disappointed and issues a citation for "excessive cleanliness".', next: 'ticket' },
            { p: 0.5, text: 'She finds an expired fire tag and a very old sandwich. She writes up both.', next: 'ticket' }] },
          { label: 'Slip a gratuity into the manifest', cost: 600, outcomes: [
            { p: 0.7, text: 'The manifest comes back stamped and warm. She never looked up.', rep: ['concord', -3], next: 'ticket' },
            { p: 0.3, text: 'Wrong inspector to try it on. She logs the bribe and adds a fine.', rep: ['concord', -6], credits: [-900, -500] }] },
          { label: 'Cite the freight code at her', requires: { rep: { concord: 5 } }, outcomes: [
            { p: 1, text: 'You quote the clause. She sighs, closes her tablet, and waves you off. Your reputation arrived first.', rep: ['concord', 3] }] }] },
      { id: 'ticket', title: 'The Ticket',
        text: 'The inspector produces a form in triplicate. "Pay the fine here and now, or I tow you in for a full audit. The audit takes eleven days and the food is bad."',
        choices: [
          { label: 'Pay the fine', cost: 400, outcomes: [
            { p: 1, text: 'She stamps it, thanks you, and points you toward a kiosk that sells decent coffee.', rep: ['local', 1], next: 'tip' }] },
          { label: 'Go in for the audit', outcomes: [
            { p: 0.6, text: 'The auditor drops the fine and, by accident, a rumour. You return rested and slightly informed.', days: 4, data: [100, 280], next: 'tip' },
            { p: 0.4, text: 'They find a fault in your transponder and repair it. Billing you, naturally.', days: 4, credits: [-700, -300], hull: 0.05, next: 'tip' }] }] },
      { id: 'tip', title: 'A Word at the Airlock',
        text: 'Leaving, the inspector mutters, "You are not the worst I have seen. If I were a person who passed tips, there is a hauler running dry on the next lane."',
        choices: [
          { label: 'Check that lane', outcomes: [
            { p: 0.7, text: 'A hauler, dry and grateful. You sell fuel at an honest markup.', fuel: -4, credits: [700, 1500] },
            { p: 0.3, text: 'Nothing there but a sign reading "TIP COURTESY OF CUSTOMS". Someone had a laugh.', rep: ['concord', 1] }] },
          { label: 'Ignore it', outcomes: [{ p: 1, text: 'You do not trust tips from people who write tickets for a living.' }] }] }] },

  { id: 'x_stowaway', title: 'Stowaway in Hold Two', where: 'any', tags: ['crew', 'melancholy'], start: 'noise',
    steps: [
      { id: 'noise', title: 'Stowaway in Hold Two',
        text: 'The hold sensors show a heat bloom where nothing should be warm. Under the crate of rations is a teenager, a bag of schoolbooks, and a very small plan.',
        choices: [
          { label: 'Question them gently', outcomes: [
            { p: 1, text: 'They are heading to family on a station two jumps away. Their ticket money went to a swindler.', next: 'plan' }] },
          { label: 'Scan the bag', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'Books, a lunch, and a real addressed letter. No weapons. The story holds up.', next: 'plan' }] },
          { label: 'Turn the ship around', outcomes: [
            { p: 1, text: 'You drop them at the last station. They do not look at you again. Costs a day, buys nothing.', days: 1, rep: ['local', -1] }] }] },
      { id: 'plan', title: 'What to Do',
        text: 'The station is not on your route. The teen offers the only thing they have: a locked data slate with a late aunt\'s navigation notes, which they cannot read.',
        choices: [
          { label: 'Take them there', outcomes: [
            { p: 0.7, text: 'A relative meets the ship, hugs the kid, and hugs you, which you did not agree to.', days: 2, rep: ['local', 5], next: 'notes', effects: { setFlags: ['fav_stowaway'] } },
            { p: 0.3, text: 'The relative is not there. You wait two days, then leave the kid with the station warden, who promises to look.', days: 2, rep: ['local', 2], next: 'notes' }] },
          { label: 'Drop them at the next stop and wish them luck', outcomes: [
            { p: 1, text: 'You press some credits into their hand. It is not much of a plan, but it is a start.', rep: ['local', 1], next: 'notes' }] },
          { label: 'Ask them to work off the passage', outcomes: [
            { p: 1, text: 'They scrub filters for a week, never complain, and leave your ship cleaner than it has been in years.', days: 1, credits: [300, 600], next: 'notes' }] }] },
      { id: 'notes', title: 'The Aunt\'s Notes',
        text: 'At the gate the teen hands over the slate. "Take it. I cannot read it, and you can." The notes are navigation shorthand, careful and a little proud.',
        choices: [
          { label: 'Take the slate', outcomes: [
            { p: 0.7, text: 'Half of it is shortcuts to places that no longer exist. The other half is gold.', data: [120, 320] },
            { p: 0.3, text: 'Mostly recipes. Good ones.', cargo: ['food', 1, 3], data: [40, 90] }] },
          { label: 'Give it back', outcomes: [
            { p: 1, text: 'They look at you for a long time, then hug the slate. You leave lighter than you came.', rep: ['local', 3] }] }] }] },

  { id: 'x_bad_package', title: 'A Courier With a Bad Package', where: 'any', tags: ['courier', 'tense'], start: 'meet',
    steps: [
      { id: 'meet', title: 'A Courier With a Bad Package',
        text: 'A courier pilot flags you down, sweating through a flight suit. She has a sealed case, no patience left, and a client who now has a different opinion about delivery.',
        choices: [
          { label: 'Take the case for a fee', outcomes: [
            { p: 1, text: 'She pays you, thanks you, and bolts. The case ticks. Faintly.', credits: [800, 1400], next: 'case' }] },
          { label: 'Ask what is inside', outcomes: [
            { p: 1, text: '"Not allowed to say." She says it far too loudly. People in nearby ships are listening.', next: 'case' }] },
          { label: 'Refuse and burn away', outcomes: [
            { p: 1, text: 'She swears at you in an impressive three languages. You feel nothing, mostly.' }] }] },
      { id: 'case', title: 'The Case',
        text: 'The case has a thermal seal and a label: LIVE CULTURE, KEEP BELOW 4 C. The seal is warming. Someone, somewhere, did not read the instructions.',
        choices: [
          { label: 'Vent it into space', outcomes: [
            { p: 0.8, text: 'The culture goes cold and quiet. So does the contract. You eat the loss.', rep: ['local', -2] },
            { p: 0.2, text: 'Whatever it was, it was alive and it was very angry. The hull wears a scorch mark.', hull: 0.1 }] },
          { label: 'Chill it with a cold sleeve from the rig', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, text: 'You rig a cold sleeve in the hold. The label settles. Stable enough to deliver.', next: 'client' }] },
          { label: 'Open it', outcomes: [
            { p: 0.5, text: 'Rows of sealed vials. You close it again quickly. Medicine, probably.', cargo: ['medicine', 1, 3], next: 'client' },
            { p: 0.5, text: 'A cloud of something that smells like regret. The hull is fine; your nose will never recover.', next: 'client' }] }] },
      { id: 'client', title: 'The Client',
        text: 'The delivery address is a rented office above a tire shop. The client is a thin man in a good coat who does not seem to want the case any more. He offers you a tip and a new problem.',
        choices: [
          { label: 'Accept the tip and go', outcomes: [
            { p: 1, text: 'The tip is generous. The problem was clearly not yours.', credits: [1200, 2400], rep: ['local', 2] }] },
          { label: 'Sell the case to a local broker instead', outcomes: [
            { p: 0.7, text: 'The broker pays on the spot and leaves quickly. You do not ask.', credits: [1800, 3200], rep: ['local', -3] },
            { p: 0.3, text: 'The broker tests it and decides it is worthless. He still keeps the case.', credits: [200, 500] }] }] }] },

  { id: 'x_duel_longshot', title: 'The Duel Challenge', where: 'any', tags: ['rival', 'tense'], start: 'challenge',
    steps: [
      { id: 'challenge', title: 'The Duel Challenge',
        text: 'A talon-class fighter slides into your formation. Longshot, Hegemony pilot, broadcasts a formal challenge in the cadence of a man who has practised in the mirror. A friendly bout, he says, to first hull scratch.',
        choices: [
          { label: 'Accept the bout', outcomes: [
            { p: 1, text: 'Longshot salutes and pulls off to a safe distance. Neat. Disciplined. Somewhat theatrical.', next: 'bout', effects: { rival: { id: 'longshot', event: 'met' } } }] },
          { label: 'Insult his navigation', outcomes: [
            { p: 1, text: 'He answers with real anger, which he then regrets, and a muttered "I will remember this."', rep: ['hegemony', -3], effects: { rival: { id: 'longshot', event: 'insulted' } } }] },
          { label: 'Decline and keep flying', outcomes: [
            { p: 1, text: 'He lets you go with a stiff bow. You could have sworn he sounded relieved.', effects: { rival: { id: 'longshot', event: 'fled' } } }] }] },
      { id: 'bout', title: 'First Scratch',
        text: 'Longshot comes in fast and clean, one pass, aimed at your wing. He is good. He is also showing off.',
        choices: [
          { label: 'Fly the line and trade shots', outcomes: [
            { p: 0.5, text: 'You nick his stabilizer first. He applauds on open comms, entirely sincerely.', next: 'after' },
            { p: 0.5, text: 'He grazes your hull. You laugh and the laugh costs you repairs.', hull: 0.1, next: 'after' }] },
          { label: 'Use a probe to trip the nearby field', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'A probe sets off the field. You slip behind him. He admits the trick is unsporting and also beautiful.', next: 'after' }] },
          { label: 'Cut engines and play dead', outcomes: [
            { p: 1, text: 'Silence on the channel. Then: "Is this a thing people do?" You win by confusing him.', rep: ['hegemony', 1], next: 'after' }] }] },
      { id: 'after', title: 'After the Bout',
        text: 'The scratch is done. Longshot is out of breath and visibly proud. He holds a purse of prize credits and wants to know what you will do with it, and with him.',
        choices: [
          { label: 'Accept the purse and shake on it', outcomes: [
            { p: 1, text: 'He pays, hands you a small Hegemony pin, and leaves with his dignity mostly intact.', credits: [800, 1800], rep: ['hegemony', 4], effects: { rival: { id: 'longshot', event: 'spared' } } }] },
          { label: 'Take the purse and his trophy too', outcomes: [
            { p: 1, text: 'You take the purse and one of his ship\'s trophies. He watches you go without a word.', credits: [1500, 2800], rep: ['hegemony', -5], effects: { rival: { id: 'longshot', event: 'robbed' } } }] },
          { label: 'Insist he keep it and buy a round', outcomes: [
            { p: 1, text: 'He blinks, then laughs. It is the first time he has laughed in months.', rep: ['hegemony', 3], effects: { rival: { id: 'longshot', event: 'helped' } } }] }] }] },

  { id: 'x_pilgrim_convoy', title: 'The Pilgrim Convoy', where: 'any', tags: ['pilgrims', 'melancholy'], start: 'sight',
    steps: [
      { id: 'sight', title: 'The Pilgrim Convoy',
        text: 'Eleven ships, none matching, moving in a slow line. They are singing on an open channel, tunelessly, in a way that suggests they have been at it for days.',
        choices: [
          { label: 'Hail them', outcomes: [
            { p: 1, text: 'An elder explains they are walking, in ships, to a ruin they believe has spoken to them. They are low on water.', next: 'ask' }] },
          { label: 'Scan the convoy', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'No weapons, thin shielding, and water tanks at eight percent. They are not lying.', next: 'ask' }] },
          { label: 'Slip past without answering', outcomes: [
            { p: 1, text: 'The singing follows you for an hour on the scanner. Then it stops.' }] }] },
      { id: 'ask', title: 'Water',
        text: 'The elder asks for water and for an escort across the next stretch, where raiders have been seen. They offer the convoy\'s remaining coin and their blessing, which they describe as "the real kind".',
        choices: [
          { label: 'Give them water', outcomes: [
            { p: 1, text: 'You hand over what you can spare. The line of ships swells with relieved noise.', rep: ['covenant', 5], next: 'escort' }] },
          { label: 'Sell them water at a fair price', outcomes: [
            { p: 1, text: 'The elder pays without haggling, which makes you feel worse than if she had.', credits: [800, 1500], rep: ['covenant', 1], next: 'escort' }] },
          { label: 'Demand double and the blessing in writing', outcomes: [
            { p: 1, text: 'They pay. The blessing is on a napkin. You keep both.', credits: [1500, 2600], rep: ['covenant', -4], next: 'escort' }] }] },
      { id: 'escort', title: 'The Next Stretch',
        text: 'Raiders, as promised. Three skiffs wait behind an old buoy. The convoy cannot fight. The elder says nothing; the singing has stopped.',
        choices: [
          { label: 'Fly escort and draw them off', outcomes: [
            { p: 0.7, text: 'You lead the skiffs on a chase and lose them in a gas pocket. The convoy gets through. They sing again.', rep: ['covenant', 6], days: 1, effects: { setFlags: ['fav_pilgrims'] } },
            { p: 0.3, text: 'The skiffs score a few hits before you scatter them. Hull battered, convoy safe.', hull: 0.15, rep: ['covenant', 6], effects: { setFlags: ['fav_pilgrims'] } }] },
          { label: 'Pay the raiders to look away', cost: 800, outcomes: [
            { p: 1, text: 'The skiffs take the credits and shrug. The convoy passes without ever knowing.', rep: ['covenant', 2], effects: { setFlags: ['fav_pilgrims'] } }] },
          { label: 'Leave them to it', outcomes: [
            { p: 1, text: 'You do not look back. The singing, when you listen for it later, is gone.', rep: ['covenant', -6] }] }] }] },

  { id: 'x_broken_ferry', title: 'The Broken Ferry', where: 'any', tags: ['ferry', 'comic'], start: 'drift',
    steps: [
      { id: 'drift', title: 'The Broken Ferry',
        text: 'A passenger ferry, long and bright and completely adrift. Sixty passengers wave from windows. The pilot comes on the radio: "We are fine. Please do not say we are not fine. It is in the contract."',
        choices: [
          { label: 'Offer a tow', outcomes: [
            { p: 1, text: 'The pilot admits the engines have been out for two days and the tea ran out on the first.', next: 'tow' }] },
          { label: 'Fix the drive with the rig', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, text: 'A fried coupler. Your rig does in an hour what their crew could not in two days.', rep: ['local', 4], credits: [900, 1800], next: 'tow' }] },
          { label: 'Use the lane chip from the dark hauler', requires: { flags: ['fav_ferry'] }, outcomes: [
            { p: 1, text: 'The pilot recognises the chip\'s stamp and cheers. A guild tug arrives early and the passengers wave at you instead.', rep: ['local', 3], credits: [500, 1100], next: 'port' }] },
          { label: 'Wave back and keep flying', outcomes: [
            { p: 1, text: 'The passengers continue to wave. It feels worse than it should.', rep: ['local', -1] }] }] },
      { id: 'tow', title: 'The Hitch',
        text: 'The ferry company wants a quote. The pilot wants a miracle. The passengers want to know if there is a dessert menu.',
        choices: [
          { label: 'Charge the company the full tow rate', outcomes: [
            { p: 0.7, text: 'A lawyer appears on the channel and pays at once, afraid of what you might say.', credits: [1500, 2800], next: 'port' },
            { p: 0.3, text: 'The company disputes the invoice for eleven months. You will never see it.', credits: [100, 300], next: 'port' }] },
          { label: 'Ask the passengers to chip in', outcomes: [
            { p: 1, text: 'Sixty small contributions, some in sweets. The pilot passes around a hat. It returns heavier.', credits: [700, 1400], cargo: ['luxuries', 1, 2], rep: ['local', 3], next: 'port' }] },
          { label: 'Tow them for free', outcomes: [
            { p: 1, text: 'The pilot cries. A passenger gives you a seashell from a planet that has no sea. You keep it.', rep: ['drift', 5], next: 'port' }] }] },
      { id: 'port', title: 'Port',
        text: 'The ferry limps into dock under your line. A band of children plays something brass and slightly wrong. Someone has made a banner with your ship\'s name misspelled.',
        choices: [
          { label: 'Take a bow', outcomes: [{ p: 1, text: 'You take the bow. The banner ends up in your cargo hold, where it stays.', rep: ['local', 2] }] },
          { label: 'Slip away quietly', outcomes: [{ p: 1, text: 'You leave by the service gate. The band plays on, unaware.' }] }] }] },

  { id: 'x_beacon_joke', title: 'Beacon With a Punchline', where: 'any', tags: ['beacon', 'eerie', 'comic'], start: 'ping',
    steps: [
      { id: 'ping', title: 'Beacon With a Punchline',
        text: 'A derelict beacon, nailed to a rock, repeats a short phrase in a dead dialect. Your translator renders it as a joke. It is not a good joke. It is a joke someone clearly thought was very good.',
        choices: [
          { label: 'Record it and listen again', outcomes: [
            { p: 1, text: 'The beacon repeats. Each repeat is slightly different, as if told by someone growing more tired.', next: 'layers' }] },
          { label: 'Scan the beacon core', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'A second signal sits beneath the joke, very faint. A longer, quieter message. Not a joke.', next: 'layers' }] },
          { label: 'Smash it for scrap', outcomes: [
            { p: 1, text: 'The beacon stops mid-sentence. You get a little scrap. The silence is oddly rude.', cargo: ['alloys', 1, 3], rep: ['local', -1] }] }] },
      { id: 'layers', title: 'Under the Joke',
        text: 'The long signal is a list of coordinates and a closing line that your translator hesitates over. "Whoever finds this, the vault is not where we said. We put it where it would be funny."',
        choices: [
          { label: 'Follow the coordinates', outcomes: [
            { p: 0.6, text: 'A cargo can in orbit around a dead moon, hand-painted with a grin. Inside, strange glassware.', cargo: ['crystal', 2, 5], next: 'vault' },
            { p: 0.4, text: 'The coordinates lead to a very plain asteroid. Taped to it is a note: "Told you."', data: [80, 200], next: 'vault' }] },
          { label: 'Match it against the bar rumour', requires: { flags: ['lore_vault_rumour'] }, outcomes: [
            { p: 1, text: 'The two sets of coordinates meet at a point on your chart. Somebody did bury something here.', next: 'vault', effects: { codex: ['pre_vaults'] } }] },
          { label: 'Leave it, you have a schedule', outcomes: [{ p: 1, text: 'You file the position. You may never go back.', data: [40, 100] }] }] },
      { id: 'vault', title: 'The Vault, More or Less',
        text: 'A small chamber behind a sliding panel. A shelf of dull relics, and on the wall, in big letters of an old script, the punchline. It is much shorter than the joke.',
        choices: [
          { label: 'Take the relics', outcomes: [
            { p: 0.7, text: 'Three artefacts, still warm to the touch. You climb out grinning, unsure why.', cargo: ['relics', 1, 2], credits: [1200, 2400] },
            { p: 0.3, text: 'The panel closes behind you with a satisfied click. It takes an hour to pry out.', hull: 0.1, cargo: ['relics', 1, 1] }] },
          { label: 'Copy the script and leave the relics', outcomes: [
            { p: 1, text: 'You take rubbings. Scholars will pay handsomely, and may even laugh.', data: [400, 900], effects: { codex: ['pre_echo'] } }] }] }] },

  { id: 'x_bribe_scheme', title: 'The Gentle Scheme', where: 'any', tags: ['bribery', 'comic', 'rival'], start: 'offer',
    steps: [
      { id: 'offer', title: 'The Gentle Scheme',
        text: 'Tally, the Combine\'s ledger with a ship, hails you with a smile you can hear. A fee buoy nearby has been charging a lot and logging nothing. She wants a partner.',
        choices: [
          { label: 'Listen to the plan', outcomes: [
            { p: 1, text: '"We bribe the buoy\'s operator, then split the fees. Not even a crime. Just a tax."', next: 'plan', effects: { rival: { id: 'tally', event: 'met' } } }] },
          { label: 'Report her to the local authority', outcomes: [
            { p: 1, text: 'They thank you, take notes, and promise to investigate. Tally is, by then, three jumps away.', rep: ['local', 4], effects: { rival: { id: 'tally', event: 'insulted' } } }] },
          { label: 'Decline politely', outcomes: [{ p: 1, text: '"Everyone says that the first time," says Tally, and signs off.' }] }] },
      { id: 'plan', title: 'The Operator',
        text: 'The buoy\'s operator is a tired clerk in a sealed booth. A suitcase of credits would help. So would a good reason. Tally nods at you to open the conversation.',
        choices: [
          { label: 'Slip him the bribe', cost: 1000, outcomes: [
            { p: 0.7, text: 'He takes it with practised grace. The fee list changes quietly.', next: 'split' },
            { p: 0.3, text: 'He takes the money and reports you both. Your name lands on a list.', rep: ['local', -5], next: 'split' }] },
          { label: 'Persuade him with the Combine\'s name', requires: { rep: { combine: 10 } }, outcomes: [
            { p: 1, text: 'He knows the name. He knows the paperwork. He signs a quiet reduction.', rep: ['combine', 3], next: 'split' }] },
          { label: 'Rewrite the buoy with a probe', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 0.6, text: 'A probe slips a command through the maintenance port. The fee table rewrites itself.', next: 'split' },
            { p: 0.4, text: 'The buoy fires a deterrent. The probe survives, barely, and your hull does not.', hull: 0.1, next: 'split' }] }] },
      { id: 'split', title: 'The Split',
        text: 'The credits arrive in a neat pile. Tally counts them twice. She proposes a split of seventy-thirty in her favour, with the air of someone being generous.',
        choices: [
          { label: 'Accept seventy-thirty', outcomes: [
            { p: 1, text: 'Fair is fair. You take your cut. She promises you a future favour.', credits: [900, 1700], rep: ['combine', 3], effects: { rival: { id: 'tally', event: 'helped' } } }] },
          { label: 'Take the lot while she looks away', outcomes: [
            { p: 0.6, text: 'You pocket the pile and sail off. Tally\'s outraged transmission is a thing of beauty.', credits: [2800, 4500], rep: ['combine', -6], effects: { rival: { id: 'tally', event: 'robbed' } } },
            { p: 0.4, text: 'She had counted twice for a reason. A marked note gives you away.', credits: [800, 1400], rep: ['combine', -8], effects: { rival: { id: 'tally', event: 'robbed' } } }] }] }] },

  { id: 'x_freighter_mutiny', title: 'Mutiny on the Slow Freighter', where: 'any', tags: ['mutiny', 'tense'], start: 'signal',
    steps: [
      { id: 'signal', title: 'Mutiny on the Slow Freighter',
        text: 'A freighter limps along with half its lights out. Over the comms, two voices argue about who is captain. One is polite. One is holding something loud near a microphone.',
        choices: [
          { label: 'Offer to mediate', outcomes: [
            { p: 1, text: 'Both of them hail you at once. They agree on exactly one thing: you are not welcome to stay long.', next: 'sides' }] },
          { label: 'Scan the freighter', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'Crew of twenty, eleven armed, none of them in the right room. The cargo hold is sealed.', next: 'sides' }] },
          { label: 'Stay out of it', outcomes: [
            { p: 1, text: 'The shouting continues for a while. Then, with a bang, it does not.', rep: ['local', -1] }] }] },
      { id: 'sides', title: 'Whose Side',
        text: 'The captain says the crew has not been paid in six months. The first mate says the captain sold the ship\'s water and drank the proceeds. The ship belongs, on paper, to Gloss and her carrack line.',
        choices: [
          { label: 'Back the captain', outcomes: [
            { p: 0.6, text: 'The mutineers back down. The captain pays you with grateful, thin credits.', credits: [700, 1500], rep: ['aurelian', 3], next: 'cargo' },
            { p: 0.4, text: 'A mutineer opens fire on your hull to make a point.', hull: 0.12, rep: ['aurelian', 3], next: 'cargo' }] },
          { label: 'Back the crew', outcomes: [
            { p: 1, text: 'The captain is locked in a cabin with a comfortable chair. The crew thank you with a share of the cargo.', cargo: ['food', 4, 8], rep: ['aurelian', -4], next: 'cargo', effects: { setFlags: ['fav_mutineers'] } }] },
          { label: 'Pay off the arrears yourself', cost: 1500, outcomes: [
            { p: 1, text: 'The mutiny dissolves into awkward handshakes and one very loud cheer.', rep: ['aurelian', 5], next: 'cargo' }] }] },
      { id: 'cargo', title: 'The Sealed Hold',
        text: 'The hold is opened at last. Inside: a luxury shipment bound for Gloss, in crates that say HANDLE WITH ENVY. The owner is already hailing, in a very nice voice.',
        choices: [
          { label: 'Deliver it to Gloss yourself', outcomes: [
            { p: 1, text: 'Gloss receives you with champagne, a thank-you that smells expensive, and a good fee.', credits: [1800, 3600], rep: ['aurelian', 4], effects: { rival: { id: 'gloss', event: 'helped' } } }] },
          { label: 'Skim a crate', outcomes: [
            { p: 0.7, text: 'One crate, light enough to carry and heavy enough to matter. Nobody notices.', cargo: ['luxuries', 3, 6], rep: ['aurelian', -3] },
            { p: 0.3, text: 'The crates are inventoried twice. Gloss will remember your name.', cargo: ['luxuries', 2, 3], rep: ['aurelian', -7], effects: { rival: { id: 'gloss', event: 'robbed' } } }] }] }] },

  { id: 'x_toll_booth', title: 'The Toll Booth at Nowhere', where: 'any', tags: ['toll', 'comic'], start: 'booth',
    steps: [
      { id: 'booth', title: 'The Toll Booth at Nowhere',
        text: 'A solitary booth floats in empty space, with a striped barrier arm and a tiny sign: TOLL 500, EXACT CHANGE. There is no road. There is, however, an attendant, and the barrier arm has a gun mount.',
        choices: [
          { label: 'Pay the toll', cost: 500, outcomes: [
            { p: 1, text: 'The arm lifts. The attendant gives you a receipt, a nod, and a leaflet for a nearby diner that does not exist.', rep: ['local', 1], next: 'chat' }] },
          { label: 'Drive around it', outcomes: [
            { p: 0.5, text: 'The booth does not care. You glide past with the attendant waving politely.', next: 'chat' },
            { p: 0.5, text: 'The booth cares quite a lot. A warning shot melts a plate off your hull.', hull: 0.1, next: 'chat' }] },
          { label: 'Mention the pilgrims', requires: { flags: ['fav_pilgrims'] }, outcomes: [
            { p: 1, text: 'The attendant\'s face softens. "The convoy lot? They blessed my kettle. Go through." The arm lifts.', rep: ['covenant', 2], next: 'chat' }] }] },
      { id: 'chat', title: 'The Attendant',
        text: 'The attendant has been here eleven years. His shift ends in four. He would like, quietly, to know if you have any news from the outside, or any tea.',
        choices: [
          { label: 'Share the news', outcomes: [
            { p: 1, text: 'You talk for an hour. He gives you a map of the booth\'s monitored lanes, the only worthwhile thing it ever had.', data: [100, 260], days: 1, next: 'secret' }] },
          { label: 'Trade him some food', outcomes: [
            { p: 1, text: 'He cries, a little, and you leave with a share of his toll takings as thanks.', credits: [400, 900], next: 'secret' }] },
          { label: 'Leave him to his booth', outcomes: [{ p: 1, text: 'The arm drops behind you. The sign stays lit for a long time.' }] }] },
      { id: 'secret', title: 'What the Booth Is For',
        text: 'The attendant leans in. "It is not a toll. It is a tripwire. Someone paid me to tell them if anyone ever came this way. Nobody has. Until you."',
        choices: [
          { label: 'Ask who paid him', outcomes: [
            { p: 1, text: 'He gives a name you do not know and an address you do not trust. It still goes in the log.', data: [250, 600], rep: ['independent', 2] }] },
          { label: 'Pay him to stay quiet', cost: 600, outcomes: [
            { p: 0.8, text: 'He pockets it with a soft smile. Nobody will know you were here.', rep: ['independent', 1] },
            { p: 0.2, text: 'He takes the money and reports you anyway. It is the job, he says.', rep: ['local', -3] }] }] }] },

  { id: 'x_bounty_face', title: 'Wanted: Your Face', where: 'any', tags: ['bounty', 'tense', 'rival'], start: 'poster',
    steps: [
      { id: 'poster', title: 'Wanted: Your Face',
        text: 'A bounty board at the edge of a docking ring. A poster shows a flattering likeness of you, a misspelled name, and a sum higher than your ship is worth. Several patrons are studying it with interest.',
        choices: [
          { label: 'Tear it down', outcomes: [
            { p: 0.6, text: 'Nobody notices. You pocket the poster. It looks good over the bunk.', next: 'who' },
            { p: 0.4, text: 'A bystander recognises the face, then you. He reaches for a comm.', rep: ['local', -2], next: 'who' }] },
          { label: 'Trace the poster\'s source', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'A probe tags the poster\'s transmitter back to a one-ship operator\'s drop on the outer ring.', next: 'who' }] },
          { label: 'Sell the poster\'s print file', outcomes: [
            { p: 1, text: 'A collector buys it as folk art. Your portrait now hangs in someone\'s bar.', credits: [300, 800] }] }] },
      { id: 'who', title: 'Who Posted It',
        text: 'The poster is signed by Maw, a Gravewind raider who treats bounty as a hobby. She writes that you cheated her at cards. You have never played cards with her.',
        choices: [
          { label: 'Confront her in person', outcomes: [
            { p: 1, text: 'You find her ship on the edge of the ring. She is genuinely surprised to be recognised.', next: 'face', effects: { rival: { id: 'maw', event: 'met' } } }] },
          { label: 'Pay a ring fixer to withdraw it', cost: 900, outcomes: [
            { p: 0.7, text: 'The poster vanishes by morning. The fixer sends a receipt on a napkin.', rep: ['local', 1] },
            { p: 0.3, text: 'The fixer takes the money and leaves. The poster stays up.', rep: ['local', -1] }] },
          { label: 'Ask the freighter crew for a favour', requires: { flags: ['fav_mutineers'] }, outcomes: [
            { p: 1, text: 'The crew send word along the ring. By evening the poster is covered with a crew notice.', rep: ['local', 3], next: 'face' }] }] },
      { id: 'face', title: 'Face to Face',
        text: 'Maw looks at your face, then at the poster. "That is not the person I meant. I meant someone with a worse ship." She seems embarrassed. She is also armed.',
        choices: [
          { label: 'Accept the apology and part', outcomes: [
            { p: 1, text: 'She pays you a small sum for the inconvenience and promises to pull the poster. She mostly keeps her word.', credits: [600, 1300], effects: { rival: { id: 'maw', event: 'spared' } } }] },
          { label: 'Copy her bounty log', outcomes: [
            { p: 0.7, text: 'The log lists three hundred names. Yours is one. You photograph the whole thing and leave.', data: [300, 700], rep: ['gravewind', -3], effects: { rival: { id: 'maw', event: 'robbed' } } },
            { p: 0.3, text: 'Maw is quicker than she looks. She fires a warning round on the way out.', hull: 0.12, effects: { rival: { id: 'maw', event: 'fled' } } }] }] }] },

  { id: 'x_bar_rumour', title: 'A Rumour at the Bar', where: 'any', tags: ['rumour', 'comic', 'melancholy'], start: 'bar',
    steps: [
      { id: 'bar', title: 'A Rumour at the Bar',
        text: 'A dockside bar where the drinks are unlabelled and the conversation is loud. A stranger leans over and says, with great seriousness, that something lies buried behind the third moon of the next system.',
        choices: [
          { label: 'Buy him a drink', cost: 80, outcomes: [
            { p: 1, text: 'He tells you the full story, then forgets it. You write down every word on a napkin.', next: 'story' }] },
          { label: 'Mention the kid you carried', requires: { flags: ['fav_stowaway'] }, outcomes: [
            { p: 1, text: 'He blinks. "Oh, that kid. Their family told everyone you were an angel." He pays for your drink, and talks.', rep: ['local', 2], next: 'story' }] },
          { label: 'Ignore him', outcomes: [{ p: 1, text: 'You finish your drink in peace. He tells the next person.' }] }] },
      { id: 'story', title: 'The Story',
        text: 'Long ago, according to him, a freighter crew found a door at the back of a ring, marked in a script no one can read. They opened it. They came back changed, and then they came back for their cargo.',
        choices: [
          { label: 'Take it seriously', outcomes: [
            { p: 1, text: 'You note the details: moon, ring, a word that may be a name. It all feels like the start of something.', data: [80, 220], next: 'proof', effects: { setFlags: ['lore_vault_rumour'] } }] },
          { label: 'Check it with a scanner', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The third moon has a thermal oddity in the right place. It might mean nothing. It might mean a vault.', data: [160, 340], next: 'proof', effects: { setFlags: ['lore_vault_rumour'] } }] },
          { label: 'Laugh and leave', outcomes: [{ p: 1, text: 'He looks at his drink and nods slowly. Rumours rarely survive being laughed at.' }] }] },
      { id: 'proof', title: 'Proof, Sort Of',
        text: 'A woman at the end of the bar slides over a battered coin stamped with a ring and an unfamiliar character. She says it came from that very freighter. She wants 900 credits for it.',
        choices: [
          { label: 'Buy the coin', cost: 900, outcomes: [
            { p: 0.6, text: 'It is real. A scrap of old metal, humming faintly against your palm.', cargo: ['relics', 1, 1], data: [100, 300] },
            { p: 0.4, text: 'A well-made fake. The woman is gone before you finish the thought.', rep: ['local', -1] }] },
          { label: 'Haggle her down', outcomes: [
            { p: 0.5, text: 'She takes half. It is probably still a fake. It is a nice coin.', data: [40, 120] },
            { p: 0.5, text: 'She stands, finishes her drink, and leaves. Your reputation for haggling is secure.', rep: ['local', 1] }] }] }] },

  { id: 'x_spark_handout', title: 'The Ember\'s Request', where: 'any', tags: ['rival', 'melancholy'], start: 'hail',
    steps: [
      { id: 'hail', title: 'The Ember\'s Request',
        text: 'A Cinder Front ember-class ship trails you on a slow curve. The pilot, Spark, hails like someone confessing. He has a hold full of leaflets and no fuel to deliver them.',
        choices: [
          { label: 'Answer him', outcomes: [
            { p: 1, text: 'He is younger than his ship. He says the Front pays in promises, and he has run out of them.', next: 'ask', effects: { rival: { id: 'spark', event: 'met' } } }] },
          { label: 'Scan his ship', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'Fuel at three percent. No weapons armed. Just a pilot and a stack of paper.', next: 'ask' }] },
          { label: 'Ignore him', outcomes: [{ p: 1, text: 'He trails you for an hour, then peels off with a clipped "sorry to bother."' }] }] },
      { id: 'ask', title: 'The Request',
        text: 'Spark asks for fuel, or for a tow to the nearest station. He does not ask for forgiveness. He says the leaflets are not what you think, and shows you one. It is a recipe for lentil soup.',
        choices: [
          { label: 'Give him fuel', outcomes: [
            { p: 1, text: 'He thanks you three times, awkwardly. The Front\'s mess hall is, apparently, never short of soup.', fuel: -6, rep: ['cinder', 5], next: 'end', effects: { rival: { id: 'spark', event: 'helped' } } }] },
          { label: 'Take the leaflets as payment', outcomes: [
            { p: 1, text: 'You get a stack of lentil recipes. They also hide a tiny map in the margin.', data: [120, 300], rep: ['cinder', 2], next: 'end' }] },
          { label: 'Report him to local security', outcomes: [
            { p: 1, text: 'Security detains Spark for loitering. He does not resist. He looks at you like he expected it.', rep: ['local', 3], next: 'end', effects: { rival: { id: 'spark', event: 'insulted' } } }] }] },
      { id: 'end', title: 'The Soup',
        text: 'Afterwards, a recipe card turns up in your mail, in his own handwriting. It is a very good recipe. At the bottom, in smaller letters: "For when you are tired of everything."',
        choices: [
          { label: 'Keep it', outcomes: [{ p: 1, text: 'It becomes a ship tradition. Nobody says why.', rep: ['cinder', 1] }] },
          { label: 'Burn it', outcomes: [{ p: 1, text: 'The card curls and goes dark. The galley smells of paper for a day.' }] }] }] },
];
