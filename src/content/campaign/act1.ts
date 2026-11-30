import type { CampaignMission } from '../schema';

// Act I "Static". Concord and Covenant space, rank 0-2. Flags set here are read by the next mission's requires or by Act II/III.
export const ACT1: CampaignMission[] = [
  { id: 'a1_01_dead_letter', act: 1, order: 1, title: 'Dead Letter',
    summary: 'Ilse needs two crates of electronics handed to a Concord harbour office, and does not say why she cannot do it herself.',
    giver: 'ilse', requires: {},
    brief: { start: 'b_a', nodes: [
      { id: 'b_a', speaker: 'ilse', text: 'Two crates of electronics, a Concord harbour office, a signature. It pays. I would go myself, but there are people at the Combine desk with my name on a list.',
        choices: [
          { label: 'What kind of list?', next: 'b_b' },
          { label: 'Fine. Where do I sign?', next: 'b_c' }] },
      { id: 'b_b', speaker: 'ilse', text: 'The kind with a number at the bottom. I am working on the number. Take the crates, keep the receipt, and do not open anything marked fragile. Especially the ones that are not marked.',
        choices: [{ label: 'I will be quick.', next: 'b_c' }] },
      { id: 'b_c', speaker: 'ilse', text: 'Good. Fly straight, fly boring. Boring is how I got to retire.',
        choices: [{ label: 'Understood.' }] }] },
    debrief: { start: 'd_a', nodes: [
      { id: 'd_a', speaker: 'ilse', text: 'Signed, stamped, no questions. That makes you the first courier in a decade to finish a run for me without a story. Here is your cut.',
        choices: [
          { label: 'The unmarked crate was warm.', next: 'd_b' },
          { label: 'Anything else going?', next: 'd_c' }] },
      { id: 'd_b', speaker: 'ilse', text: 'It is an old crate. Old crates are warm. Go and eat something.',
        choices: [{ label: 'If you say so.', next: 'd_c' }] },
      { id: 'd_c', speaker: 'ilse', text: 'There is one more job. A wreck drifting out near the lanes. I will mark it on your chart. Come and find me when you have a clear hold.',
        choices: [{ label: 'I will be back.' }] }] },
    objective: { kind: 'deliver', cargo: 'electronics', qty: 2, to: { rule: 'faction', faction: 'concord' } },
    reward: { credits: 600, rep: { concord: 5 }, xp: 40 },
    onComplete: { setFlags: ['a1_01_dead_letter_done'], codex: ['p_ilse'] } },

  { id: 'a1_02_wrong_crate', act: 1, order: 2, title: 'The Wrong Crate',
    summary: 'A wreck near the lanes holds a sealed case that is not on any manifest. It is humming. Search it, then report back to Ilse.',
    giver: 'ilse', requires: { flags: ['a1_01_dead_letter_done'] },
    brief: { start: 'b_a', nodes: [
      { id: 'b_a', speaker: 'ilse', text: 'Harbourmaster Lindqvist logged a wreck on the lanes near here, and I have put it on your chart. Salvage claim is open to anyone with a rig and a pulse. Ship manifest says grain. I do not believe the manifest.',
        choices: [
          { label: 'Why not?', next: 'b_b' },
          { label: 'Grain pays too.', next: 'b_b' }] },
      { id: 'b_b', speaker: 'ilse', text: 'Grain does not make a Concord scanner scream. Board the wreck and work through it: two stages at the least, go in, look, come out. If something hums, leave the lid on. Then come and tell me what you found.',
        choices: [{ label: 'Leaving now.' }] }] },
    debrief: { start: 'd_a', nodes: [
      { id: 'd_a', speaker: 'lindqvist', text: 'Ilse tells me you are the one carrying that thing in from the wreck. I have forty ships on my board and every compass on them is leaning toward your hold. Please explain.',
        choices: [
          { label: 'It was in the wreck. I did not touch it.', next: 'd_b' },
          { label: 'Can I park somewhere quiet?', next: 'd_c' }] },
      { id: 'd_b', speaker: 'lindqvist', text: 'Nobody touches anything, and yet here it is. Fine. Berth nine, away from the fuel. I will log it as grain.',
        choices: [{ label: 'Thank you.', next: 'd_c' }] },
      { id: 'd_c', speaker: 'ilse', text: 'It is a relic. A small one. It hums on a note I have heard in my teeth before and never found the source of. Someone official will want it by tomorrow.',
        choices: [{ label: 'Someone official?' }] }] },
    objective: { kind: 'expedition', sys: { rule: 'near', jumps: 1 }, stages: 2, chain: 'q_wreck' },
    reward: { credits: 900, rep: { concord: 5 }, xp: 60 },
    onComplete: { setFlags: ['a1_02_wrong_crate_done', 'a1_relic'], codex: ['p_lindqvist', 'pre_relic_hum'] } },

  { id: 'a1_03_customs', act: 1, order: 3, title: 'Customs Hold',
    summary: 'Commissioner Dray wants the relic and your scan logs. You decide how much of either she gets.',
    giver: 'dray', requires: { flags: ['a1_relic', 'a1_02_wrong_crate_done'] },
    brief: { start: 'b_a', nodes: [
      { id: 'b_a', speaker: 'dray', text: 'Commissioner Rhea Dray, Concord customs. Item: one relic, undeclared. Under statute it is held pending review. I will also need your scan logs. Procedure.',
        choices: [
          { label: 'Take the logs. The relic stays with me.', next: 'b_b' },
          { label: 'No logs and no relic. Write it down.', next: 'b_c' },
          { label: 'I will appeal, in writing, at rank.', requires: { rank: 1 }, next: 'b_d' }] },
      { id: 'b_b', speaker: 'dray', text: 'Logs received. The relic remains a matter for the board, and I note that you were cooperative. That will appear on the form.',
        choices: [{ label: 'Fine.', effects: { setFlags: ['a1_scan_shared'], rep: { concord: 10 } } }] },
      { id: 'b_c', speaker: 'dray', text: 'Noted. Refusal to supply logs, refusal to surrender goods. Both carry a surcharge. You are free to go, and I am free to be thorough.',
        choices: [{ label: 'Goodbye, Commissioner.', effects: { setFlags: ['a1_defied'], rep: { concord: -10 } } }] },
      { id: 'b_d', speaker: 'dray', text: 'An appeal. Form nine, three copies, and I will read every page. In the meantime the logs stay yours and my file stays open.',
        choices: [{ label: 'Take your time.', effects: { setFlags: ['a1_defied'], rep: { concord: -5 } } }] }] },
    debrief: { start: 'd_a', nodes: [
      { id: 'd_a', speaker: 'dray', text: 'The relic is a hazard to navigation and I want it confiscated. I do not have the paper for that today. I will have it. Good day.',
        choices: [
          { label: 'You have my logs. Remember that.', requires: { flags: ['a1_scan_shared'] }, next: 'd_b' },
          { label: 'Write that down too.', requires: { flags: ['a1_defied'] }, next: 'd_c' },
          { label: 'Good day.' }] },
      { id: 'd_b', speaker: 'dray', text: 'I do remember. It is the only reason this conversation has been short.',
        choices: [{ label: 'Good day, Commissioner.' }] },
      { id: 'd_c', speaker: 'dray', text: 'Nobody has ever beaten a form of mine. I will be thorough, and so will the Concord.',
        choices: [{ label: 'We will see.' }] }] },
    objective: { kind: 'dialogue' },
    reward: { credits: 500, xp: 40 },
    onComplete: { setFlags: ['a1_03_customs_done'], codex: ['p_dray'] } },

  { id: 'a1_04_lantern', act: 1, order: 4, title: 'The Lantern',
    summary: 'A Covenant archivist asks you to bring the humming relic to a Covenant house, where someone might understand it.',
    giver: 'teodor', requires: { flags: ['a1_relic'] },
    brief: { start: 'b_a', nodes: [
      { id: 'b_a', speaker: 'teodor', text: 'Forgive the intrusion. Brother Teodor Ashe, archivist. Your relic hums in a pattern I have heard before, once, in a ruin I was not supposed to enter. May I ask you to bring it to one of our houses? I have marked the nearest on your chart.',
        choices: [
          { label: 'What do you think it is?', next: 'b_b' },
          { label: 'Is it safe there?', next: 'b_c' }] },
      { id: 'b_b', speaker: 'teodor', text: 'A prayer, I believe. Others say a warning. I say the honest answer is that I have listened for forty years and understood perhaps a quarter of one line.',
        choices: [{ label: 'I will bring it.', next: 'b_c' }] },
      { id: 'b_c', speaker: 'teodor', text: 'Safer than a Concord impound. We keep the lamps lit and the doors unlocked. That is a joke, mostly. Come into Covenant space and ask for me.',
        choices: [{ label: 'On my way.' }] }] },
    debrief: { start: 'd_a', nodes: [
      { id: 'd_a', speaker: 'ines', text: 'Sister Ines Calloway. Brother Teodor is on the stairs and will arrive shortly. He has been practising what to say, which is why he is late.',
        choices: [
          { label: 'Is he always like this?', next: 'd_b' },
          { label: 'Where do I put the relic?', next: 'd_c' }] },
      { id: 'd_b', speaker: 'ines', text: 'Only when something matters. Mostly he is calm. Mostly.',
        choices: [{ label: 'Understood.', next: 'd_c' }] },
      { id: 'd_c', speaker: 'teodor', text: 'There. Set it on the table and be still a moment. Do you hear it settle? That is the Quiet Signal. We have prayed to it for years. It has never once replied. Until you came.',
        choices: [{ label: 'It is answering something.' }] }] },
    objective: { kind: 'go', to: { rule: 'faction', faction: 'covenant' } },
    reward: { credits: 700, rep: { covenant: 10 }, xp: 50 },
    onComplete: { setFlags: ['a1_04_lantern_done'], codex: ['p_teodor', 'p_ines', 'pl_lantern_house', 'pre_quiet_signal'] } },

  { id: 'a1_05_first_descent', act: 1, order: 5, title: 'First Descent',
    summary: 'Teodor leads you into a ruin in Covenant space to listen at its lowest level.',
    giver: 'teodor', requires: { flags: ['a1_03_customs_done', 'a1_04_lantern_done'], rank: 1 },
    brief: { start: 'b_a', nodes: [
      { id: 'b_a', speaker: 'teodor', text: 'The relic points. I have followed the pointing on a chart, and it ends at a ruin in covenant space. I need a pilot who can land, wait, and leave quickly. I will bring tea.',
        choices: [
          { label: 'Tea is not protection.', next: 'b_b' },
          { label: 'Show me the chart.', next: 'b_b' }] },
      { id: 'b_b', speaker: 'teodor', text: 'Quite right. Two descents then: one to listen, one to look. A Vesper astronomer has agreed to read the instruments. She is brilliant and very easily annoyed.',
        choices: [{ label: 'Let us go.' }] }] },
    debrief: { start: 'd_a', nodes: [
      { id: 'd_a', speaker: 'achterberg', text: 'Dr Noor Achterberg. The relic and the ruin are the same instrument, one tuned a hair flat of the other. Whoever made them wanted a choir. This is one voice of several.',
        choices: [
          { label: 'A choir?', next: 'd_b' },
          { label: 'Is that bad?', next: 'd_c' }] },
      { id: 'd_b', speaker: 'achterberg', text: 'The pulses are synchronising across the sector. Slowly. I have eleven plots that say so and no one who wants to look at them.',
        choices: [{ label: 'I will look.', next: 'd_c' }] },
      { id: 'd_c', speaker: 'teodor', text: 'The Antecedents were not careless, whatever else they were. I think they left something that wants to be finished. Whether we should finish it is a different question.',
        choices: [{ label: 'Keep that question handy.' }] }] },
    objective: { kind: 'expedition', sys: { rule: 'faction', faction: 'covenant' }, stages: 2, chain: 'q_first_descent' },
    reward: { credits: 1500, rep: { covenant: 10 }, xp: 90 },
    onComplete: { setFlags: ['a1_05_first_descent_done'], codex: ['p_achterberg', 'pre_antecedents'] } },

  { id: 'a1_06_ledger', act: 1, order: 6, title: 'The Ledger',
    summary: 'Auditor Pell has itemised Ilse\'s debt and your part in it. You may settle the account, or not.',
    giver: 'pell', requires: { flags: ['a1_05_first_descent_done'] },
    brief: { start: 'b_a', nodes: [
      { id: 'b_a', speaker: 'pell', text: 'Auditor Pell, Combine. Item one: Ms Varga owes us 2000 credits, aged. Item two: you are her most recent associate. Item three: the Combine prefers settlement to unpleasantness. Shall we?',
        choices: [
          { label: 'I will pay it. All 2000.', requires: { credits: 2000 }, effects: { setFlags: ['ilse_debt_paid'], credits: -2000, rep: { combine: 10 } } },
          { label: 'Make it 1400 and we are done.', requires: { rank: 2, credits: 1400 }, effects: { setFlags: ['ilse_debt_paid'], credits: -1400, rep: { combine: 5 } } },
          { label: 'Her debt is her business.', effects: { setFlags: ['ilse_debt_open'], rep: { combine: -5 } } }] }] },
    debrief: { start: 'd_a', nodes: [
      { id: 'd_a', speaker: 'pell', text: 'Item four: the ledger is updated. I will say only that your decision has been recorded to the nearest credit. Is there anything further?',
        choices: [
          { label: 'Ask what the full payment bought.', requires: { flags: ['ilse_debt_paid'] }, next: 'd_b' },
          { label: 'Ask what leaving it open costs.', requires: { flags: ['ilse_debt_open'] }, next: 'd_c' },
          { label: 'Nothing further.' }] },
      { id: 'd_b', speaker: 'pell', text: 'Closed account, receipted, and Ms Varga will be told it was you. I have also noted that you are the sort of associate who pays. That will be priced in.',
        choices: [{ label: 'Priced in how?' }] },
      { id: 'd_c', speaker: 'pell', text: 'Interest continues at the rate in the contract Ms Varga signed without reading. I will not chase. The ledger will.',
        choices: [{ label: 'Understood.' }] }] },
    objective: { kind: 'dialogue' },
    reward: { credits: 800, xp: 50 },
    onComplete: { setFlags: ['a1_06_ledger_done'], codex: ['p_pell'] } },

  { id: 'a1_07_vigil', act: 1, order: 7, title: 'Vigil',
    summary: 'Escort two Covenant pilgrim ships to a vigil near the ruin. A stranger is waiting beyond the beacon.',
    giver: 'teodor', requires: { flags: ['a1_06_ledger_done'], rank: 2 },
    brief: { start: 'b_a', nodes: [
      { id: 'b_a', speaker: 'teodor', text: 'The faithful will gather at the ruin tonight and sing back to the signal. Two ships, both slow, both full. I would be easier in my mind if someone armed flew beside them.',
        choices: [
          { label: 'Expecting trouble?', next: 'b_b' },
          { label: 'I will keep them alive.', next: 'b_c' }] },
      { id: 'b_b', speaker: 'teodor', text: 'There are those who call the signal a dirge and want it silenced. I have always thought them mistaken. Lately I find I cannot sleep.',
        choices: [{ label: 'I will watch the beacon.', next: 'b_c' }] },
      { id: 'b_c', speaker: 'teodor', text: 'Thank you. Please do not shoot first. It frightens the pilgrims.',
        choices: [{ label: 'No promises.' }] }] },
    debrief: { start: 'd_a', nodes: [
      { id: 'd_a', speaker: 'marrow', text: 'Deacon Marrow, Ashen Court. We came to watch, not to touch. She wishes to speak with the pilot who woke the relic. She will not speak long.',
        choices: [
          { label: 'Let her speak.', next: 'd_b' },
          { label: 'Tell her to speak to my guns.', effects: { rep: { ashen: -5 } }, next: 'd_b' }] },
      { id: 'd_b', speaker: 'cinder', text: 'I am called Cinder. I led a survey crew into a ruin once. It answered us. I am the only one who walked out. You have a relic that is louder than that one was.',
        choices: [
          { label: 'What do you want?', next: 'd_c' },
          { label: 'It is not yours to take.', next: 'd_c' }] },
      { id: 'd_c', speaker: 'cinder', text: 'The relic destroyed. Quietly, soon, by you if you have sense. I will ask again. The second time I will not ask.',
        choices: [{ label: 'I heard you.' }] }] },
    objective: { kind: 'escort', sys: { rule: 'near', jumps: 1 }, ships: 2 },
    reward: { credits: 2000, rep: { covenant: 15 }, xp: 120 },
    onComplete: { setFlags: ['a1_07_vigil_done', 'cinder_seen'], codex: ['p_cinder', 'p_marrow'], rival: { id: 'cinder', event: 'met' } } },

  { id: 'a1_08_static', act: 1, order: 8, title: 'Static',
    summary: 'The relic is loud now, and an Ashen squadron has come to put it out. Ilse wants you to hold them off.',
    giver: 'ilse', requires: { flags: ['cinder_seen', 'a1_07_vigil_done'], rank: 2 },
    brief: { start: 'b_a', nodes: [
      { id: 'b_a', speaker: 'ilse', text: 'Three Ashen waves are inbound on your relic. I flew against worse in Concord uniform and for worse reasons. I will call the lanes. You hold the line.',
        choices: [
          { label: 'Why me?', next: 'b_b' },
          { label: 'Waves of what?', next: 'b_c' }] },
      { id: 'b_b', speaker: 'ilse', text: 'Because the relic answers to you. I do not know why and I stopped arguing with it. Stay close to the beacon.',
        choices: [{ label: 'On it.', next: 'b_c' }] },
      { id: 'b_c', speaker: 'ilse', text: 'Fighters first, then heavier, then whatever Cinder flies. Pick your angles. Do not take them in order if you can help it.',
        choices: [{ label: 'Understood.' }] }] },
    debrief: { start: 'd_a', nodes: [
      { id: 'd_a', speaker: 'narrator', text: 'The last Ashen hull breaks off and burns for the dark. In your hold the relic flares once, and a fragment of it sheds into your hand, cool and exact. The hum steadies into something almost like speech.',
        choices: [{ label: 'Pick it up.', next: 'd_b' }] },
      { id: 'd_b', speaker: 'cinder', text: 'You are better than I allowed for. Mark this: the signal must stop. Not for my crew. For everyone who will answer it after you. I will not come at you again. I will find you at the end of it.',
        choices: [
          { label: 'Then we will talk at the end.', next: 'd_c' },
          { label: 'Stay out of my way.', next: 'd_c' }] },
      { id: 'd_c', speaker: 'ilse', text: 'She withdrew, and she meant it. Now, that fragment. Four patrons will want it and every one of them will be polite. Come and see me. We should decide who to be polite back to.',
        choices: [{ label: 'Act one is over, then.' }] }] },
    objective: { kind: 'battle', sys: { rule: 'near', jumps: 1 }, waves: 3 },
    reward: { credits: 3000, rep: { concord: 10, covenant: 10 }, xp: 200 },
    onComplete: { setFlags: ['act1_done', 'has_fragment'], codex: ['pre_choir'] } },
];
