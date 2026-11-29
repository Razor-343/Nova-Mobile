import type { EventChain } from '../../schema';

// Surface-expedition chains in Antecedent ruins (M5, ISL-51). Prefix r_.
// Sandbox flags set here: lore_glyph_order (read by r_second_hall), fav_hermit (r_hermit_return),
// lore_scan_answered (r_in_step), lore_wall_song (r_echo_stair).
export const RUINS_CHAINS: EventChain[] = [
  { id: 'r_glyph_hall', title: 'The Hall of Counted Glyphs', where: 'ruins', tags: ['glyphs', 'eerie'], start: 'hall',
    steps: [
      { id: 'hall', title: 'The Hall of Counted Glyphs',
        text: 'A hall two hundred paces long. Every wall is covered in glyphs, and every glyph has a small raised dot beside it. Some dots are pressed flat. Most are not.',
        choices: [
          { label: 'Map the pressed dots', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The flat dots form a path from the door to the far wall. Someone, or something, has walked this before you. Nothing has walked it recently.', data: [200, 420], next: 'far_wall' }] },
          { label: 'Press dots at random', outcomes: [
            { p: 0.5, text: 'Nothing happens, then a great deal of nothing happens in a very confident way. The hall does not mind.', data: [60, 180], next: 'far_wall' },
            { p: 0.5, text: 'A pressed dot sends a hard pulse through the floor. The team lands in a heap and the rover will never be the same.', hull: 0.1, next: 'far_wall' }] },
          { label: 'Photograph everything and leave', outcomes: [
            { p: 1, text: 'Six hundred images. A Covenant archivist will pay by the glyph.', credits: [500, 900], effects: { rep: { covenant: 2 } } }] }] },
      { id: 'far_wall', title: 'The Far Wall',
        text: 'The far wall holds a single large glyph, unpressed, with a dot the size of a fist. Whatever the hall has been counting towards, this is the end of the sum.',
        choices: [
          { label: 'Press it', outcomes: [
            { p: 0.6, next: 'after', text: 'The wall opens on a shallow niche. Inside, four relics sit in a row, cold and precisely spaced. The hall goes quiet, as if it had been waiting for applause.', cargo: ['relics', 2, 4], effects: { setFlags: ['lore_glyph_order'], codex: ['pre_glyphs'] } },
            { p: 0.4, next: 'after', text: 'The dot sinks and the lights in the glyphs go out, one row at a time, down the hall behind you. You make the door by the last row.', data: [300, 650], effects: { setFlags: ['lore_glyph_order'], codex: ['pre_glyphs'] } }] },
          { label: 'Copy the glyph and leave the dot alone', outcomes: [
            { p: 1, next: 'after', text: 'You take a rubbing and a bearing. It is the sort of caution that never gets a statue.', data: [250, 500], effects: { setFlags: ['lore_glyph_order'] } }] }] },
      { id: 'after', title: 'The Walk Back',
        text: 'The hall is quiet on the way out, but the glyphs you passed are now all pressed flat, in a line behind you. Whatever you did, it has been recorded. A small raised dot by the door is still unpressed, and it looks pointed at you.',
        choices: [
          { label: 'Press it on the way out', outcomes: [
            { p: 0.5, text: 'The door seals behind you with a soft note of approval. A drawer slides out of the frame with a single relic in it.', cargo: ['relics', 1, 2] },
            { p: 0.5, text: 'Nothing. The hall has finished with you, and it has the manners not to mention it.', data: [100, 250] }] },
          { label: 'Leave it unpressed', outcomes: [
            { p: 1, text: 'You step out into the daylight with the dot still waiting. It is the sort of thing that will bother you at three in the morning.', data: [150, 350], rep: ['covenant', 1] }] }] },
      ] },

  { id: 'r_second_hall', title: 'The Second Hall', where: 'ruins', tags: ['glyphs', 'tense'],
    requires: { flags: ['lore_glyph_order'] }, start: 'match',
    steps: [
      { id: 'match', title: 'The Same Count',
        text: 'Another ruin, another hall. The glyph order you copied is here too, on the lintel, but run backwards. The dots are all pressed. Someone finished this one a very long time ago.',
        choices: [
          { label: 'Press them in your order, reversed', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 0.7, text: 'The floor lowers a hand\'s width and the far wall slides open, perfectly dry. The relics inside are labelled, in a manner of speaking.', cargo: ['relics', 3, 5], next: 'hush' },
            { p: 0.3, text: 'The order is right but the scanner is not welcome. The glyphs flicker and refuse. You get a decent scan of the refusal.', data: [350, 700], next: 'hush' }] },
          { label: 'Break the door and skip the manners', outcomes: [
            { p: 0.5, text: 'The slab gives. Behind it, scattered shelving and two intact relics.', cargo: ['relics', 1, 3], hull: 0.08, next: 'hush' },
            { p: 0.5, text: 'The slab gives, and the roof of the antechamber follows it.', hull: 0.2, next: 'hush' }] }] },
      { id: 'hush', title: 'Hush',
        text: 'Wherever your team walks, the floor has begun to hum, a thin steady note under the boots. Back at the ship, the instruments say two other ruins are humming the same note. At the same time.',
        choices: [
          { label: 'Log it and tell no one', outcomes: [
            { p: 1, next: 'answer', text: 'You file the readings under "equipment fault". The readings do not file themselves under anything.', data: [400, 800] }] },
          { label: 'Sell the readings to the Covenant', requires: { rep: { covenant: 0 } }, outcomes: [
            { p: 1, next: 'answer', text: 'An archivist reads them in silence, then asks you to say nothing, and pays a little extra for the silence.', credits: [1500, 2600], rep: ['covenant', 4], effects: { codex: ['pre_echo'] } }] },
          { label: 'Hold a vigil and listen', cost: 0, outcomes: [
            { p: 0.5, next: 'answer', text: 'Two days of listening. The note shifts once, as if something had been counted. You write it down and feel unaccountably watched.', data: [700, 1300], days: 2 },
            { p: 0.5, next: 'answer', text: 'Two days, and the note never changes. You admit to yourself that you are not sure what you expected.', data: [150, 350], days: 2 }] }] },
      { id: 'answer', title: 'The Note Changes',
        text: 'On the second night the hum drops a third, and every instrument on the ship logs it at the same instant. The ruins are no longer humming together. One of them has stopped. The silence has a shape, and it is yours to look at.',
        choices: [
          { label: 'Go and look at the quiet ruin', outcomes: [
            { p: 0.6, text: 'The ruin is intact and entirely still, and the racks are bare. Someone has been through it very tidily. You find a single relic left on the sill.', cargo: ['relics', 1, 2], data: [200, 450] },
            { p: 0.4, text: 'The door is shut and will stay shut. You sit outside it for an hour, feeling like a visitor who came a day too late.', data: [100, 250], days: 1 }] },
          { label: 'Stay at the hum and take notes', outcomes: [
            { p: 1, text: 'The two remaining ruins keep their note. You pick up a clean three-voice recording that the Covenant will treasure.', data: [400, 800] }] }] },
      ] },

  { id: 'r_hermit', title: 'The Man Who Stayed', where: 'ruins', tags: ['squatters', 'comic'], start: 'camp',
    steps: [
      { id: 'camp', title: 'The Man Who Stayed',
        text: 'A tent, a stove, laundry on a line strung between two relic pillars. An old man in a scholar\'s robe waves a ladle at your team. He says he has been here eleven years and the rent is overdue.',
        choices: [
          { label: 'Ask what he has learned', outcomes: [
            { p: 1, text: 'Everything, he says, and nothing he can prove. The walls are warm on the third day of each month. He wants you to stay for supper.', next: 'supper' }] },
          { label: 'Ask him to leave the site', outcomes: [
            { p: 0.4, text: 'He packs, sighing, and the tent is a wreck of poles in four minutes. He leaves a note taped to the stove: "Wrong."', rep: ['covenant', -2], next: 'notes' },
            { p: 0.6, text: 'He refuses with great dignity and chases your team off with the ladle. It is a good ladle.', days: 1 }] },
          { label: 'Leave a crate of rations at the tent', cost: 150, outcomes: [
            { p: 1, text: 'He weeps a little, and blames the stove smoke. He presses a folded chart on you before you can leave.', data: [200, 420], effects: { setFlags: ['fav_hermit'] }, next: 'notes' }] }] },
      { id: 'supper', title: 'Supper',
        text: 'Lentils, flat bread, and a floor plan scratched into the table with a nail. He circles one room: sealed, never opened, and he has never dared. He asks if you would, and if you would tell him what is inside.',
        choices: [
          { label: 'Open it, and tell him everything', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.7, text: 'The cutter gets through. A small shelf of relics and a seat worn smooth by something that did not sit like a person. He sits in it, and laughs for a long while.', cargo: ['relics', 2, 3], effects: { setFlags: ['fav_hermit'], rep: { covenant: 3 } } },
            { p: 0.3, text: 'The room is empty. The old man looks relieved, which is the odd part. He keeps the seat.', data: [150, 300], effects: { setFlags: ['fav_hermit'] } }] },
          { label: 'Take the plan and open it without him', outcomes: [
            { p: 1, text: 'Four relics and a recording of a man shouting your name down the ramp. You are somewhere else by then.', cargo: ['relics', 2, 4], rep: ['covenant', -3] }] }] },
      { id: 'notes', title: 'His Notes',
        text: 'The chart is a surface survey in a careful, tiny hand: pressure plates, humming schedules, three sites marked with the word "answered". It is worth money to the right reader.',
        choices: [
          { label: 'Sell it to the Combine', outcomes: [
            { p: 1, text: 'A clerk prices it by the page and does not ask whose hand drew it.', credits: [1800, 3000], rep: ['combine', 3] }] },
          { label: 'Give a copy to the Covenant', outcomes: [
            { p: 1, text: 'Brother Teodor\'s office files it with real tenderness and sends a modest stipend.', credits: [600, 1100], rep: ['covenant', 5] }] }] },
      ] },

  { id: 'r_hermit_return', title: 'The Hermit\'s Debt', where: 'ruins', tags: ['squatters', 'melancholy'],
    requires: { flags: ['fav_hermit'] }, start: 'tent',
    steps: [
      { id: 'tent', title: 'The Cold Stove',
        text: 'The tent is still there. The stove is cold. The ladle hangs from its hook, and a letter is pinned under it, addressed to whoever brought the rations. He has gone down into the ruin and has not come up.',
        choices: [
          { label: 'Follow him down', outcomes: [
            { p: 0.7, text: 'He is sitting in a side chamber, quite well, listening to a wall. He says he is almost done. He says that three times, and gives you a relic to shut you up.', cargo: ['relics', 1, 2], rep: ['covenant', 2], next: 'what_wall' },
            { p: 0.3, text: 'The passage drops without warning. You find him, but it costs your team a rope, a lamp, and some skin.', hull: 0.06, rep: ['covenant', 2], next: 'what_wall' }] },
          { label: 'Read the letter and leave', outcomes: [
            { p: 1, text: 'It says thank you, and that the best of his notes are in the stove. You find them in the stove.', data: [400, 800] }] }] },
      { id: 'what_wall', title: 'What the Wall Said',
        text: 'He will not say what the wall said. He says only that it was not a message, more like being checked off a list. He asks you, very politely, to take him off this rock before the next third of the month.',
        choices: [
          { label: 'Take him aboard', outcomes: [
            { p: 1, next: 'farewell', text: 'He gets off at the next port, shakes your hand, and presses a purse into it that must be his life savings. He does not look back.', credits: [800, 1500], days: 1, rep: ['local', 3] }] },
          { label: 'Leave him to it', outcomes: [
            { p: 1, next: 'farewell', text: 'He nods as though you had said something wise, and goes back to the wall. You have the relic, at least.', data: [100, 300] }] }] },
      { id: 'farewell', title: 'The Long Way Home',
        text: 'The next port is a day off, and the old man spends it at the viewport, watching the planet turn. He says he expected to feel worse. He says the third of the month will come and go without him, and that it is a very strange thing to be forgiven by a calendar.',
        choices: [
          { label: 'Ask what he will do now', outcomes: [
            { p: 1, text: 'He will open a small shop, he says, for scholars who have been wrong for a long time. He leaves you the ladle, with some ceremony.', data: [150, 350], rep: ['covenant', 2] }] },
          { label: 'Leave him to his thoughts', outcomes: [
            { p: 1, text: 'You pilot in silence. At the dock he thanks the ship, the stove, and the wall, in that order, and you are the fourth.', rep: ['local', 2] }] }] },
      ] },

  { id: 'r_prospectors', title: 'Claim Jumpers', where: 'ruins', tags: ['squatters', 'tense'], start: 'crew',
    steps: [
      { id: 'crew', title: 'A Crew at the Gate',
        text: 'Five prospectors, two crawlers, one flag. They arrived first, they say, and the gate they are sitting on is theirs. They also say they have been trying to open it for six days.',
        choices: [
          { label: 'Offer to open it for a share', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 0.75, text: 'Your scanner finds the latch. Their foreman looks at the screen and then at his crew, and no one says a word in his defence.', cargo: ['relics', 2, 4], next: 'split' },
            { p: 0.25, text: 'The scanner finds the latch and also something behind it that disagrees with being found. The crew hurries back to the crawlers.', data: [200, 450], next: 'split' }] },
          { label: 'Pull rank and demand they clear off', requires: { rank: 1 }, outcomes: [
            { p: 0.5, text: 'They go, grumbling. You get the gate to yourself, and the grumbling follows you to the next port.', rep: ['local', -3], data: [300, 600] },
            { p: 0.5, text: 'They do not go. There is an exchange of tools. It ends with a bent hull plate and a draw.', hull: 0.12, rep: ['local', -2] }] },
          { label: 'Share their stove and talk', outcomes: [
            { p: 1, text: 'They know four things about the site and are wrong about three of them. The fourth is useful.', data: [120, 300], next: 'split' }] }] },
      { id: 'split', title: 'The Split',
        text: 'The door is open, and inside is a modest chamber of racks and a long, still silence. There is enough for everyone, but not by much, and the foreman is counting heads again.',
        choices: [
          { label: 'Split it fairly', outcomes: [
            { p: 1, next: 'after', text: 'Everyone leaves a little poorer than hoped and a little more cheerful than expected. The foreman gives you a spare coil of cable and a name to ask for at the next port.', cargo: ['relics', 1, 2], rep: ['local', 4], effects: { rep: { freehold: 2 } } }] },
          { label: 'Take the lot while they argue', outcomes: [
            { p: 0.7, next: 'after', text: 'It takes eight minutes and four carrying frames. They realise on the ramp. By then you are a speck.', cargo: ['relics', 3, 5], rep: ['local', -4], effects: { rival: { id: 'gutter', event: 'robbed' } } },
            { p: 0.3, next: 'after', text: 'They realise early. A crawler gets in the way of your own, and you leave with half of what you took, and some bruises.', cargo: ['relics', 1, 2], hull: 0.1, rep: ['local', -4] }] }] },
      { id: 'after', title: 'The Foreman\'s Offer',
        text: 'Two days later the foreman finds you at a port bar, still smelling of crawler grease. He has a map of three more gates, and no scanner to open them. He says the crew voted. He does not say which way.',
        choices: [
          { label: 'Take the map and a share', outcomes: [
            { p: 0.7, text: 'The first gate is a bust and the second is a closet. The third holds a modest rack of relics, and the crew cheers as if it were a banquet.', cargo: ['relics', 1, 3], rep: ['local', 2] },
            { p: 0.3, text: 'All three gates are bust. The crew buys you a drink in apology, and the drink is the best part.', rep: ['local', 1], credits: [100, 250] }] },
          { label: 'Wish them luck and decline', outcomes: [
            { p: 1, text: 'He shrugs, and pays for your drink anyway. It is a very small, decent thing.', rep: ['local', 1] }] }] },
      ] },

  { id: 'r_covenant_dig', title: 'The Covenant Dig', where: 'ruins', tags: ['covenant', 'melancholy'], start: 'dig',
    steps: [
      { id: 'dig', title: 'A Quiet Dig',
        text: 'A neat grid of string and stakes. Lumen Covenant diggers in grey work with brushes, not tools. Their lead asks you not to talk above a whisper, and not to step on the tape.',
        choices: [
          { label: 'Offer your scanner to the dig', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scanner finds a void under the third square. The lead thanks you very quietly and writes your name in the margin of the survey.', rep: ['covenant', 5], data: [200, 400], next: 'void' }] },
          { label: 'Help with the brushes', outcomes: [
            { p: 1, text: 'Two days, one trowel. They are grateful in the way people are when someone has done a dull thing well.', days: 2, rep: ['covenant', 4], next: 'void' }] },
          { label: 'Ask about the Prayer', outcomes: [
            { p: 0.6, text: 'The lead lights up, and speaks for an hour. It is gentle, wrong about nothing in particular, and quite lovely.', rep: ['covenant', 2], data: [100, 250], next: 'void' },
            { p: 0.4, text: 'The lead goes quiet and asks you to leave. The word was not meant to be said on site.', rep: ['covenant', -2] }] }] },
      { id: 'void', title: 'The Void',
        text: 'Under the third square: a shaft, lined with glyphs, and a ladder of the dig\'s own rope. The lead says the order is to wait for Brother Teodor\'s approval. That is two weeks away. The diggers are looking at you.',
        choices: [
          { label: 'Go down for them', outcomes: [
            { p: 0.6, next: 'record', text: 'The shaft ends in a room of small objects, set out like a table laid for guests. You photograph all of it and take one thing, and put it back, and take it again.', cargo: ['relics', 1, 2], data: [500, 900], rep: ['covenant', 4], effects: { codex: ['pre_vaults'] } },
            { p: 0.4, next: 'record', text: 'Halfway down, the glyphs light and the ladder shakes loose. You climb out with the team\'s hands, and nothing else.', hull: 0.06, rep: ['covenant', 2] }] },
          { label: 'Wait for the approval', outcomes: [
            { p: 1, next: 'record', text: 'You wait, and the diggers give you tea. The approval comes, and the shaft is theirs. The thanks are warm. The tea is better.', days: 2, rep: ['covenant', 6], credits: [500, 900] }] }] },
      { id: 'record', title: 'The Margin Note',
        text: 'Weeks on, a Covenant courier finds you with a sealed note. Brother Teodor has read the survey, and the margin where your name was written. He asks whether you would be willing to carry the next stage of the dig to its source, or simply to keep quiet about it.',
        choices: [
          { label: 'Carry the next stage', outcomes: [
            { p: 0.7, text: 'You ferry sample cases and two exhausted diggers, and are fed very well. The Covenant is generous in the way of people who consider generosity a duty.', credits: [900, 1600], rep: ['covenant', 4] },
            { p: 0.3, text: 'The cases are not as light as stated. You land hard, and Teodor\'s thanks arrive with an invoice for the dent.', hull: 0.06, credits: [400, 800], rep: ['covenant', 3] }] },
          { label: 'Keep quiet and keep your distance', outcomes: [
            { p: 1, text: 'You say nothing, and the dig carries on without you. The courier looks relieved on your behalf.', rep: ['covenant', 2], data: [100, 250] }] }] },
      ] },

  { id: 'r_smuggler_cache', title: 'Someone Else\'s Cache', where: 'ruins', tags: ['smugglers', 'comic'], start: 'cache',
    steps: [
      { id: 'cache', title: 'Someone Else\'s Cache',
        text: 'Behind a fallen slab, a tarp over twenty sealed crates, and a scrawled sign: "NOT HERE". The tarp has been moved recently. There are bootprints, and they are wearing the same sort of boots as your crew.',
        choices: [
          { label: 'Open a crate', outcomes: [
            { p: 0.5, text: 'Crates of arms, stacked and labelled in three languages. The labels are almost certainly lies.', cargo: ['arms', 2, 4], next: 'owners' },
            { p: 0.5, text: 'Luxuries, sealed in foam. Someone has been wintering in style at the expense of the law.', cargo: ['luxuries', 2, 4], next: 'owners' }] },
          { label: 'Scan the crates first', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'One crate hums. The others do not. It is a relic with a smuggler\'s tag on it, which is somehow worse.', cargo: ['relics', 1, 2], next: 'owners' }] },
          { label: 'Leave it and note the position', outcomes: [
            { p: 1, text: 'You file the position with the nearest authority and get a polite receipt and a small finder\'s fee.', credits: [400, 800], rep: ['local', 3], effects: { rep: { freehold: -2 } } }] }] },
      { id: 'owners', title: 'The Owners',
        text: 'Engine noise from the sky. A small freehold hull lands behind your ship, and a woman in a flight jacket steps out holding a very large wrench. She is not smiling. She is not not smiling.',
        choices: [
          { label: 'Return what you took, with apologies', outcomes: [
            { p: 1, next: 'tip', text: 'She weighs the wrench in her hand, and nods. She lets you keep one crate as a tax, and a name: Halo.', rep: ['freehold', 4], credits: [300, 700], effects: { rival: { id: 'halo', event: 'met' } } }] },
          { label: 'Lift off before she gets close', outcomes: [
            { p: 0.6, next: 'tip', text: 'You clear the ridge. She does not shoot. She waves, and it is not a friendly wave.', rep: ['freehold', -4], effects: { rival: { id: 'halo', event: 'robbed' } } },
            { p: 0.4, next: 'tip', text: 'She does shoot. A single round across your landing gear, which is more polite than it sounds.', hull: 0.12, rep: ['freehold', -4], effects: { rival: { id: 'halo', event: 'robbed' } } }] },
          { label: 'Offer to carry her cargo to market', requires: { rep: { freehold: 5 } }, outcomes: [
            { p: 1, next: 'tip', text: 'A deal, quickly done. She names a drop at a quiet dock. It pays, and she remembers you.', credits: [1500, 2800], rep: ['freehold', 5], effects: { rival: { id: 'halo', event: 'helped' } } }] }] },
      { id: 'tip', title: 'A Name in the Dock',
        text: 'At the next port a dockhand slips you a folded paper: Halo has a job, if you are the sort who returns things. The paper has a time, a berth, and a drawing of a wrench. Whether this is an invitation or a summons is hard to say.',
        choices: [
          { label: 'Go to the berth', outcomes: [
            { p: 0.7, text: 'Halo has a small cargo and no questions. You deliver it to a quiet dock, and the pay is exactly as agreed. It is a slightly unnerving experience.', credits: [900, 1800], rep: ['freehold', 3] },
            { p: 0.3, text: 'The berth is empty. Someone has left a bill for the crate you did not take. It is a very small bill.' }] },
          { label: 'Pretend not to have seen it', outcomes: [
            { p: 1, text: 'You burn the paper in a galley sink. It burns slowly, as if reading itself.', rep: ['freehold', -1] }] }] },
      ] },

  { id: 'r_rival_diggers', title: 'The Other Expedition', where: 'ruins', tags: ['rival', 'tense'], start: 'smoke',
    steps: [
      { id: 'smoke', title: 'Smoke on the Ridge',
        text: 'A column of dust, rising from the next valley. A heavy lander has set down beside a ruin with its ramp open, and a Combine dividend wing is flying overhead. The ruin is half-lit. They got there first by an hour.',
        choices: [
          { label: 'Go over and introduce yourself', outcomes: [
            { p: 1, text: 'A woman with a very good coat offers you a ledger and a smile. She introduces herself as Tally, and she introduces the ledger first.', effects: { rival: { id: 'tally', event: 'met' } }, next: 'ledger' }] },
          { label: 'Slip in the back way', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 0.7, text: 'A probe finds the old service stair. You are in and out in an hour, with a case under each arm.', cargo: ['relics', 2, 4], next: 'ledger' },
            { p: 0.3, text: 'The probe finds the stair, and also their sentry. It is awkward all round.', rep: ['combine', -3], next: 'ledger' }] },
          { label: 'Stay on the ridge and watch', outcomes: [
            { p: 1, text: 'Four hours of binoculars and a sandwich. They find what they came for. They are not able to carry it.', data: [150, 350], next: 'ledger' }] }] },
      { id: 'ledger', title: 'The Ledger',
        text: 'The Combine crew has found a vault they cannot lift. Seven tonnes of relics, no ramp, and a clock running on the lander\'s lease. Tally says it could be a partnership, or a very short rivalry.',
        choices: [
          { label: 'Haul the vault with her, split down the middle', cost: 400, outcomes: [
            { p: 0.8, next: 'postscript', text: 'Your winches and her cranes get it out. She itemises the split, and the split is fair, which is irritating.', cargo: ['relics', 3, 5], credits: [800, 1600], rep: ['combine', 5], effects: { rival: { id: 'tally', event: 'helped' } } },
            { p: 0.2, next: 'postscript', text: 'A cable snaps and the vault takes the side of your lander. Nobody is hurt. She itemises that too.', hull: 0.15, rep: ['combine', 2], effects: { rival: { id: 'tally', event: 'helped' } } }] },
          { label: 'Wait until she leaves and take what is left', outcomes: [
            { p: 0.6, next: 'postscript', text: 'She leaves a third behind, as she would. You take it, and she notes the shortfall in a very small ledger.', cargo: ['relics', 1, 3], effects: { rival: { id: 'tally', event: 'robbed' } } },
            { p: 0.4, next: 'postscript', text: 'She leaves a guard. He is polite about it, and so is your retreat.', rep: ['combine', -2], effects: { rival: { id: 'tally', event: 'insulted' } } }] }] },
      { id: 'postscript', title: 'Tally\'s Ledger',
        text: 'A package arrives at the next port, sealed in Combine wax. Inside, a page from Tally\'s ledger, an itemised account of the vault job, and one line circled: a name, a berth, and a fee. It is either a job offer or a receipt.',
        choices: [
          { label: 'Take the job she circled', outcomes: [
            { p: 0.7, text: 'A short Combine run, crates in, crates out. It pays well, and the invoice has your name spelled right.', credits: [1000, 2000], rep: ['combine', 3] },
            { p: 0.3, text: 'The crates are heavier than listed and the clerk is unhelpful. You earn a little, and learn how a ledger sounds when closed.', credits: [300, 700], rep: ['combine', 1] }] },
          { label: 'File the page and ignore it', outcomes: [
            { p: 1, text: 'The page goes in a drawer. It will be there when you need a lesson in terms and conditions.', data: [100, 250] }] }] },
      ] },

  { id: 'r_singing_wall', title: 'The Singing Wall', where: 'ruins', tags: ['eerie', 'glyphs'], start: 'wall',
    steps: [
      { id: 'wall', title: 'The Singing Wall',
        text: 'A curved wall, glossy and black, cold to the glove. When the wind crosses its seams it sings, a long soft chord, and the glyphs along its base brighten and fade with it.',
        choices: [
          { label: 'Record the chord', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The scanner pulls out three notes. A fourth sits under them, too low to hear, and the instruments agree there is a fourth.', data: [300, 650], effects: { codex: ['pre_echo'] }, next: 'duet' }] },
          { label: 'Sing back', outcomes: [
            { p: 0.4, text: 'It stops. The wall waits, and your team finds that they are all holding their breath. It resumes in a different key. Nobody says anything.', data: [100, 250], next: 'duet' },
            { p: 0.6, text: 'It does not care. The team\'s harmonies are impressive, and an hour is lost.', days: 1, next: 'duet' }] },
          { label: 'Chip a sample off the base', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.6, text: 'The glyph course lifts like a lid. Under it, a groove packed with beads of a dense blue stone.', cargo: ['crystal', 2, 4], next: 'duet' },
            { p: 0.4, text: 'The wall rings out a single sour note. Every loose tool for a hundred paces tries to leave.', hull: 0.1, next: 'duet' }] }] },
      { id: 'duet', title: 'A Second Voice',
        text: 'At dusk a second chord answers the first, from far off over the ridge. The wall holds its note and bends it to meet it. The glyphs flicker together, and you are not certain they were not meant to.',
        choices: [
          { label: 'Walk towards the answering voice', outcomes: [
            { p: 0.5, next: 'third', text: 'Three hours of dark ground. A second wall, identical, singing back. Between them, a thin line of lit glyphs in the dust.', data: [500, 1000], effects: { setFlags: ['lore_wall_song'] } },
            { p: 0.5, next: 'third', text: 'The ridge is steeper than it looks. You turn back at midnight with a twisted ankle and a bearing to follow.', days: 1, effects: { setFlags: ['lore_wall_song'] } }] },
          { label: 'Stay and listen all night', outcomes: [
            { p: 1, next: 'third', text: 'The chords braid for five hours, then stop at once. The silence afterwards is entirely worse. You sell the recording for a surprising sum.', credits: [1200, 2200], days: 1, effects: { setFlags: ['lore_wall_song'] } }] }] },
      { id: 'third', title: 'The Third Voice',
        text: 'On the way back you hear it: a third chord, much lower, from beneath your feet. The glyphs under the dust are lit, in a line, between the two walls. It is not a message. It is a ruler, laid across the valley, and your ship is on it.',
        choices: [
          { label: 'Follow the line to the end', outcomes: [
            { p: 0.5, text: 'At the end of the line, a flat stone with a pressed dot. Under it, a small cache of blue beads, warm and humming gently.', cargo: ['crystal', 2, 3] },
            { p: 0.5, text: 'The line runs under a rockfall. You photograph the glyphs as far as they go, and the ending is a surprise left for someone else.', data: [300, 650] }] },
          { label: 'Take off and plot it from orbit', outcomes: [
            { p: 1, text: 'From above the line is plain: a spoke, with the walls as hubs. You file the plot, and it looks like a sentence you cannot read.', data: [500, 950] }] }] },
      ] },

  { id: 'r_echo_stair', title: 'The Stair That Answers', where: 'ruins', tags: ['eerie', 'melancholy'], start: 'stair',
    steps: [
      { id: 'stair', title: 'The Stair That Answers',
        text: 'A spiral stair drops into a chamber the size of a cathedral, perfectly round. Whatever you say is returned a half second late, in your own voice, with the sentences slightly reordered.',
        choices: [
          { label: 'Speak your name', outcomes: [
            { p: 0.5, text: 'It returns your name, and then the name of someone you have not mentioned in some years. You go on down, rather quickly.', data: [100, 250], next: 'floor' },
            { p: 0.5, text: 'It returns your name, wrong by one syllable. Your second officer finds this hysterical.', next: 'floor' }] },
          { label: 'Hold a tone and listen to the return', requires: { flags: ['lore_wall_song'] }, outcomes: [
            { p: 1, text: 'You hold the fourth note, the low one from the wall. The chamber hums with you, and a seam opens in the floor, wide enough for one person.', data: [400, 800], next: 'seam' }] },
          { label: 'Descend in silence, scan only', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The chamber has nothing to say to a silent visitor. The scanner maps the floor and finds a hatch.', data: [150, 350], next: 'floor' }] }] },
      { id: 'floor', title: 'The Floor',
        text: 'The floor is scattered with small bronze-coloured discs, each etched with a face-sized hollow. They hum when lifted. They stop humming when set down.',
        choices: [
          { label: 'Pocket a handful', outcomes: [
            { p: 0.7, text: 'They hum the whole way up the stair. At the top they stop, and your pocket is much lighter, as if something had been taken back.', cargo: ['relics', 1, 2] },
            { p: 0.3, text: 'The chamber objects. Everyone in the team hears their own voice, loudly, saying a thing they would rather not have said.', hull: 0.05, cargo: ['relics', 2, 3] }] },
          { label: 'Leave them where they are', outcomes: [
            { p: 1, text: 'You step out with empty hands. At the door your voice comes back once more, softly: a thank you, probably.', rep: ['covenant', 3], data: [100, 250] }] }] },
      { id: 'seam', title: 'The Seam',
        text: 'The seam leads to a narrow room with one object in it: a long, thin relic standing upright, like a tuning rod, and warm. It hums your note back to you, perfectly.',
        choices: [
          { label: 'Take it', outcomes: [
            { p: 0.6, text: 'It comes away from its mount and the room goes quiet, instantly and completely. It is very light, and it keeps humming in the hold.', cargo: ['relics', 3, 5], credits: [800, 1500] },
            { p: 0.4, text: 'It will not come away. The mount holds, the humming rises, and the team retreats up the stair, deafened.', hull: 0.08, data: [300, 600] }] },
          { label: 'Record it and leave it', outcomes: [
            { p: 1, text: 'You record it for an hour. When you stop, it hums once more, as if to say goodbye.', data: [600, 1100], rep: ['covenant', 4] }] }] },
      ] },

  { id: 'r_keeper', title: 'The Keeper', where: 'ruins', tags: ['guardian', 'comic'], start: 'keeper',
    steps: [
      { id: 'keeper', title: 'The Keeper',
        text: 'A tall machine, slow and many-limbed, steps out of an alcove as your team enters. It is not armed. It carries a broom, or something with the same opinion about dust, and begins sweeping around your boots.',
        choices: [
          { label: 'Back away, weapons ready', outcomes: [
            { p: 0.5, text: 'It follows, sweeping. The team backs into a wall, a corridor, and finally the ship. It sweeps the ramp clean and goes inside.', days: 1, next: 'ritual' },
            { p: 0.5, text: 'A jumpy gunner fires. The machine stops, regards the hole in itself, and quietly dismantles a doorframe in revenge.', hull: 0.08, next: 'ritual' }] },
          { label: 'Stand still and let it work', outcomes: [
            { p: 1, text: 'It sweeps you, your gear, and the case you were meant to steal. It then holds up a small tray: a gift, or a bill.', next: 'ritual' }] },
          { label: 'Scan it', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'No weapons. No sensors worth the name. A maintenance schedule, thousands of years long, of which it is on cycle nine hundred and something.', data: [300, 650], effects: { codex: ['pre_vaults'] }, next: 'ritual' }] }] },
      { id: 'ritual', title: 'The Rounds',
        text: 'It leads you through its rounds: oiling hinges, polishing floors, laying small lamps. Each room is perfect and empty. In the last one, it opens a cabinet and gestures at the contents, with no hurry whatever.',
        choices: [
          { label: 'Take what it offers', outcomes: [
            { p: 0.7, next: 'last', text: 'A set of relics, cleaned and aligned. It seems pleased. You have the odd sense you have been audited, and passed.', cargo: ['relics', 2, 4] },
            { p: 0.3, next: 'last', text: 'Dust, and a lamp. It is very proud of the lamp.', data: [100, 250] }] },
          { label: 'Refuse and tidy up after it', outcomes: [
            { p: 1, next: 'last', text: 'It watches you sweep, tilts its head, and hands you its broom. You decline, and a small, unreasonable pang follows you up the ramp.', rep: ['covenant', 3], data: [150, 300] }] },
          { label: 'Switch it off', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 0.5, next: 'last', text: 'Its limbs fold, politely. Its core is a salvageable lump of alloy, and nothing in the hall will ever be swept again.', cargo: ['alloys', 3, 6], rep: ['covenant', -4] },
            { p: 0.5, next: 'last', text: 'The rig cuts something it should not have. Every lamp in the ruin goes out at once, and the team gets out by hand.', hull: 0.1, days: 1 }] }] },
      { id: 'last', title: 'The Last Lamp',
        text: 'On the way out, the Keeper catches up and sets a small lamp on the ramp, lit. It points at the ship, then at the ruin, then at the lamp again. It seems to want a promise. It does not seem to be fussy about the wording.',
        choices: [
          { label: 'Promise to come back', outcomes: [
            { p: 1, text: 'It nods, a slow, ancient gesture, and returns to its rounds. You leave the lamp burning on the ramp, and it burns for a very long time.', rep: ['covenant', 3], data: [100, 250] }] },
          { label: 'Take the lamp as payment', outcomes: [
            { p: 0.6, text: 'The lamp is a warm, steady light, worth a fortune to the right collector. The Keeper watches you go.', credits: [800, 1500] },
            { p: 0.4, text: 'The lamp goes dark in the hold, and does not relight. The Keeper will certainly find that out.', credits: [100, 300], rep: ['covenant', -2] }] }] },
      ] },

  { id: 'r_ice_tilt', title: 'The Tilted Vault', where: 'ruins', tags: ['ice', 'tense'], start: 'tilt',
    steps: [
      { id: 'tilt', title: 'The Tilted Vault',
        text: 'The ruin has slid off its foundation and rests at thirty degrees on a sheet of old ice. Doors that opened sideways now open downward. Meltwater drips from a lintel, and the whole structure creaks.',
        choices: [
          { label: 'Scan the ice before stepping on it', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'A crevasse runs under the east wing. The scan marks a safe line to the main door, and tells you how long it has.', data: [200, 450], next: 'inside' }] },
          { label: 'Rope up and go in', outcomes: [
            { p: 0.7, text: 'Slow, wet, miserable. The team reaches the door on its backs and is far from graceful.', days: 1, next: 'inside' },
            { p: 0.3, text: 'The ice shifts. A crawler goes through, and takes a section of ramp with it.', hull: 0.1, next: 'inside' }] },
          { label: 'Drop probes through the roof', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'The probes bounce, roll, and come to rest in the main hall. They send back a clear picture of what is within reach.', data: [250, 550], next: 'inside' }] }] },
      { id: 'inside', title: 'The Low Side',
        text: 'The main hall has settled into a corner: a slope of fallen cases, sliding very slowly. At the bottom, in an inch of meltwater, a single sealed vault door has landed face up. It could be a floor, or a lid.',
        choices: [
          { label: 'Open the vault and hope', outcomes: [
            { p: 0.5, next: 'thaw', text: 'The door lifts like a trapdoor. Under it, a dry chamber, a rack of relics, and not a speck of ice.', cargo: ['relics', 3, 5], effects: { codex: ['pre_vaults'] } },
            { p: 0.5, next: 'thaw', text: 'It lifts, and the whole hall slides. The team scrambles out with what it can carry.', hull: 0.2, cargo: ['relics', 1, 2] }] },
          { label: 'Anchor the structure first', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
            { p: 1, next: 'thaw', text: 'Three hours, a dozen anchors. The hall stops creaking. The vault opens, and everything inside is accounted for. The ice watches.', cargo: ['relics', 3, 5], days: 1, rep: ['covenant', 2] }] },
          { label: 'Take the loose cases and go', outcomes: [
            { p: 1, next: 'thaw', text: 'Nothing is lost that was not already lost. The cases are scuffed and the contents mostly fine.', cargo: ['relics', 1, 3] }] }] },
      { id: 'thaw', title: 'The Thaw',
        text: 'You are back at the ship when the ruin finally lets go. It slides another ten metres, sighs, and settles into the ice with a sound like a held breath being released. A new door has opened in the uphill side, dry, and unclaimed.',
        choices: [
          { label: 'Go back for the new door', outcomes: [
            { p: 0.6, text: 'A second vault, undamaged by the slide. The relics inside are neat and cold, and not at all surprised to see you.', cargo: ['relics', 2, 4] },
            { p: 0.4, text: 'The door is the lid of a flooded stairwell. You get nothing but wet, and a good story for later.', days: 1, data: [100, 250] }] },
          { label: 'Record the slide and go', outcomes: [
            { p: 1, text: 'The footage is remarkable: a ruin moving like a glacier, and no one in it. The Covenant pays for that sort of thing.', credits: [700, 1300] }] }] },
      ] },

  { id: 'r_scanner_wakes', title: 'It Likes Being Looked At', where: 'ruins', tags: ['scanner', 'eerie'], start: 'ping',
    steps: [
      { id: 'ping', title: 'It Likes Being Looked At',
        text: 'The first sweep of your scanner goes out over the ruin and comes back late, and different. The second sweep is answered before it is sent. The ruin has begun to light itself in the shape of your scan pattern.',
        choices: [
          { label: 'Keep scanning', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 0.7, text: 'It lights wherever you point. By the fortieth sweep you have a full map and a distinct sense of being petted.', data: [500, 1000], effects: { setFlags: ['lore_scan_answered'] }, next: 'reply' },
            { p: 0.3, text: 'The reply is too much. A feedback spike fries your scanner head, and nothing in the ruin dims.', hull: 0.08, data: [200, 400], effects: { setFlags: ['lore_scan_answered'] }, next: 'reply' }] },
          { label: 'Switch the scanner off', outcomes: [
            { p: 1, text: 'The lights fade. After a moment they brighten again, uncertainly, as if asking whether you had gone.', data: [60, 160], next: 'reply' }] },
          { label: 'Scan with the probe array instead', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'Each probe is answered in turn. The ruin lights up to follow the probes like a nervous host. The map is excellent.', data: [400, 800], effects: { setFlags: ['lore_scan_answered'] }, next: 'reply' }] }] },
      { id: 'reply', title: 'The Reply',
        text: 'The ruin has opened a single door, plain, no glyphs, at the end of the lit path. Beyond it, a small round room. In the centre, a pedestal the exact height of your scanner mount.',
        choices: [
          { label: 'Mount the scanner on the pedestal', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 0.6, next: 'after', text: 'The scanner reads itself. The ruin reads the scanner. What passes between them takes four seconds, and comes out as a short clean tone and a relic in the dispenser slot.', cargo: ['relics', 3, 6], data: [300, 600] },
            { p: 0.4, next: 'after', text: 'The scanner reads itself, and keeps reading. It takes two hours to coax it back to normal.', data: [700, 1200], days: 1 }] },
          { label: 'Step in and look around', outcomes: [
            { p: 1, next: 'after', text: 'Nothing happens. The room is warm. The pedestal hums gently. You have the feeling of having arrived at the wrong party and being forgiven for it.', data: [150, 350] }] },
          { label: 'Go back to the ship', outcomes: [
            { p: 1, next: 'after', text: 'You walk out. The lights follow you to the ramp, dimming behind you one by one, like a host seeing you off.', data: [100, 250] }] }] },
      { id: 'after', title: 'A Fond Farewell',
        text: 'Back in orbit, the scanner is still pinging, softly, on its own. It is listening for the ruin, and the ruin is listening back, three hundred kilometres down. You could cut the link, or you could see what the ruin is now trying to say.',
        choices: [
          { label: 'Let it ping and read the traffic', outcomes: [
            { p: 0.6, text: 'Nothing so grand as a message: a pattern of thanks, repeated, that is somehow also a map. Worth a fortune to the right reader.', data: [500, 1000] },
            { p: 0.4, text: 'The pings turn to static, and then a single clean tone. You decide it was a goodbye, and treat it as one.', data: [200, 450] }] },
          { label: 'Cut the link', outcomes: [
            { p: 1, text: 'The scanner falls silent. For a moment the ship feels oddly empty, as though a passenger had stepped off.', data: [60, 150] }] }] },
      ] },

  { id: 'r_in_step', title: 'In Step', where: 'ruins', tags: ['signal', 'eerie'],
    requires: { flags: ['lore_scan_answered'] }, start: 'quiet',
    steps: [
      { id: 'quiet', title: 'In Step',
        text: 'A new ruin, and your scanner has barely woken before the lights come on. Not in your pattern, this time. In the pattern of the last one. The hum is the same, to the beat.',
        choices: [
          { label: 'Compare the two recordings', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'Overlaid, the two traces are one trace. The ruins are not near each other. They are not talking, either. It is closer to breathing.', data: [500, 1000], effects: { codex: ['pre_echo'] }, next: 'listen' }] },
          { label: 'Ignore it and dig', outcomes: [
            { p: 0.6, text: 'The relics come out of their racks without protest. The hum rises a little as they leave.', cargo: ['relics', 2, 4], next: 'listen' },
            { p: 0.4, text: 'The hum rises, and rises. The ruin shuts three doors at once, and takes a lot of your team\'s dignity with them.', hull: 0.1, next: 'listen' }] }] },
      { id: 'listen', title: 'The Long Beat',
        text: 'Every thirty seconds the hum falters, then resumes, as if something far away has skipped a breath. Your instruments log it. The Covenant would pay a great deal for the log. So would someone who wants it kept quiet.',
        choices: [
          { label: 'Sell it to the Covenant', outcomes: [
            { p: 1, next: 'third', text: 'Brother Teodor reads the log without moving. He thanks you, in the voice of a man who has just been told his prayer has a rhythm.', credits: [1500, 2800], rep: ['covenant', 6] }] },
          { label: 'Sell it to the Ashen Court', outcomes: [
            { p: 1, next: 'third', text: 'A hard-faced clerk takes the log and returns your coin, plus a little. A nasty little expression crosses her face.', credits: [2000, 3500], rep: ['ashen', 5], effects: { rep: { covenant: -3 } } }] },
          { label: 'Keep it', outcomes: [
            { p: 1, next: 'third', text: 'Some things are worth more unsold. You file it, and sleep a little worse and a little richer in nothing at all.', data: [800, 1400] }] }] },
      { id: 'third', title: 'The Third Ruin',
        text: 'Weeks later, in a third ruin, the hum starts before you have even landed. It is the same trace, and now it is late by exactly one beat. The pause every thirty seconds arrives on time. You notice that your own pulse has been counting along.',
        choices: [
          { label: 'Walk to the beat and see what opens', outcomes: [
            { p: 0.5, text: 'A door opens on the beat, two paces ahead of you, and shuts one beat after. Behind it, a rack of relics, in rows of precisely thirty.', cargo: ['relics', 2, 4] },
            { p: 0.5, text: 'The beat slips by a second, and every door in the ruin shuts with a bang. You leave quickly and do not run.', hull: 0.05, data: [200, 450] }] },
          { label: 'Leave before it learns you', outcomes: [
            { p: 1, text: 'You lift off and the hum follows to the edge of the atmosphere, then stops, politely, at the exact moment you stop listening.', data: [300, 650] }] }] },
      ] },

  { id: 'r_vault_dispute', title: 'The Vault That Says No', where: 'ruins', tags: ['vault', 'tense'], start: 'vault',
    steps: [
      { id: 'vault', title: 'The Vault That Says No',
        text: 'A vault door, newly scarred. Someone tried a cutter on it, and a shaped charge, and a drill, and the door is as pristine as before. A scratched message on the frame reads: "TRY THE OTHER ONE".',
        choices: [
          { label: 'Find the other one', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
            { p: 1, text: 'A second door, round the back, unmarked and unlocked. Whoever wrote the message wanted help, and was shy of saying so.', cargo: ['relics', 2, 4], next: 'inside' }] },
          { label: 'Cut through it anyway', outcomes: [
            { p: 0.2, text: 'It opens, to the cutter. Whatever was meant to stay shut is now very much open.', cargo: ['relics', 3, 6], hull: 0.1, next: 'inside' },
            { p: 0.8, text: 'It does not open. The cutter dies and the team is covered in a fine metal dust. They look festive.', days: 1 }] },
          { label: 'Read the message again', outcomes: [
            { p: 1, text: 'Beneath the scratch is another, older mark, deeper: a small glyph, a handprint. You press your hand to it, and nothing happens, politely.', data: [150, 350], next: 'inside' }] }] },
      { id: 'inside', title: 'Inside',
        text: 'The vault is a long low room of racks. Most are empty, and the cases that remain are marked with a single glyph repeating, which your recording software insists means "return".',
        choices: [
          { label: 'Take everything', outcomes: [
            { p: 0.6, next: 'claim', text: 'Ten cases, in two trips. The door does not close behind you. Nothing seems to mind.', cargo: ['relics', 3, 6] },
            { p: 0.4, next: 'claim', text: 'Halfway through the second trip, the racks lock. The cases in your arms become very heavy, and then very light.', cargo: ['relics', 1, 2], hull: 0.06 }] },
          { label: 'Take one and leave a payment', cost: 300, outcomes: [
            { p: 1, next: 'claim', text: 'You leave a few coins on the rack, feeling absurd. The vault hums, and drops a small case into your palm. It is oddly warm.', cargo: ['relics', 1, 2], data: [300, 600], effects: { codex: ['pre_vaults'] } }] },
          { label: 'Take nothing', outcomes: [
            { p: 1, next: 'claim', text: 'You record the room and go. The recording is crisp, and the silence in the vault shifts, as if it was holding its breath.', data: [400, 900], rep: ['covenant', 3] }] }] },
      { id: 'claim', title: 'A Rival Claim',
        text: 'Back at the ship, a hailing signal: a salvage crew that says it paid for a survey of this vault last season, and would like a share of whatever you took. They are polite, well-lawyered, and four days away.',
        choices: [
          { label: 'Pay them a token share', outcomes: [
            { p: 1, text: 'They send a receipt, a thank you, and a note that they never expected to see a cent. The relationship is cordial and the receipt is useful.', rep: ['local', 3] }] },
          { label: 'Tell them to read the door', outcomes: [
            { p: 0.6, text: 'They go quiet, then send a single line: "Fair." The matter is closed.', rep: ['local', 1] },
            { p: 0.4, text: 'They send a formal complaint to the nearest port authority. It costs you a fine and a quiet week.', rep: ['local', -3], days: 1 }] }] },
      ] },

  { id: 'r_cinder_camp', title: 'A Camp Left in a Hurry', where: 'ruins', tags: ['ashen', 'melancholy'], start: 'camp',
    steps: [
      { id: 'camp', title: 'A Camp Left in a Hurry',
        text: 'Tents slashed, cups still on the table, a pot of something gone to stone. Ashen Court markings on the crates. Whoever was here left without their boots. The ruin behind the camp is dark and very still.',
        choices: [
          { label: 'Search the tents', outcomes: [
            { p: 0.7, text: 'Notes, mostly. A cramped hand listing glyph pairs, each crossed out with a hard line. One says: "It answers. Stop."', data: [300, 650], next: 'door' },
            { p: 0.3, text: 'The tents hold a trap, set against the camp\'s own people, by someone who disliked them. It is a poor way to find out.', hull: 0.07, data: [150, 350], next: 'door' }] },
          { label: 'Scan the ruin from the ramp', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
            { p: 1, text: 'The ruin is quiet, but warm. Whatever the camp woke, it has not gone back to sleep. It is listening.', data: [250, 500], next: 'door' }] },
          { label: 'Take the crates and go', outcomes: [
            { p: 1, text: 'The crates hold ration packs and good tools. You tell yourself the dead have no use for tools.', cargo: ['machinery', 2, 4], rep: ['ashen', -3] }] }] },
      { id: 'door', title: 'The Open Door',
        text: 'The ruin\'s door is open, with a trail of dropped gear leading in. A hand-lamp lies at the threshold, still lit. From inside, faintly, comes the hum, and under it a human voice, repeating a short phrase.',
        choices: [
          { label: 'Go in after the voice', outcomes: [
            { p: 0.5, next: 'after', text: 'It is a recording, left on a loop in a dead surveyor\'s helmet. It says: "Do not answer it." You take the helmet, and you do not answer.', data: [500, 900], rep: ['ashen', 4], effects: { rival: { id: 'sexton', event: 'helped' } } },
            { p: 0.5, next: 'after', text: 'The voice is a recording. The hum is not. You come out with a hard headache and the helmet.', hull: 0.07, data: [400, 800], rep: ['ashen', 4], effects: { rival: { id: 'sexton', event: 'helped' } } }] },
          { label: 'Close the door and mark the site', outcomes: [
            { p: 1, next: 'after', text: 'It closes with a clean, small sound. You mark the site as dangerous. The Ashen Court will find the mark and think of you. This may be good or bad.', rep: ['ashen', 5], data: [100, 250], effects: { rival: { id: 'sexton', event: 'met' } } }] },
          { label: 'Leave a light and go', outcomes: [
            { p: 1, next: 'after', text: 'You leave the lamp lit. It is a small, useless courtesy, and you feel better for it.', data: [60, 150] }] }] },
      { id: 'after', title: 'The Camp Roll',
        text: 'At the next Ashen outpost, a quartermaster asks for names. The camp had twelve. You have the notes, and the helmet, and a very clear idea of how many left. She says there is a fund for the families, and a reward for the notes.',
        choices: [
          { label: 'Hand over the notes and the helmet', outcomes: [
            { p: 1, text: 'She reads the list in silence, and writes something on a card. The reward is fair and the card is a small, decent thing.', credits: [600, 1100], rep: ['ashen', 4] }] },
          { label: 'Give her the names and keep the helmet', outcomes: [
            { p: 0.7, text: 'She nods as if she had expected it. You keep the helmet, and the camp is, at least, written down.', rep: ['ashen', 2], data: [200, 450] },
            { p: 0.3, text: 'She asks for the helmet again, with an expression that says she will ask a third time. You give it up.', rep: ['ashen', 1] }] }] },
      ] },
];
