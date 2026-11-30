import type { CampaignMission, DialogueChoice, DialogueNode, Effects } from '../schema';

// Act III "Answer". The signal is a doorbell for the Sill; the Antecedents left a refuge, not a weapon.
// Conversation missions put the talking in `brief` (choice effects apply at once) and a short closing line in `debrief`.

const PATRONS = ['concord', 'hegemony', 'combine', 'freehold'] as const;

// ---------------------------------------------------------------- c4 roster chain (reads flags, so the player does the reading)

interface Stage { key: string; flag: string; yesLabel: string; noLabel: string; yes: string; no: string; speaker: string; }
const STAGES: Stage[] = [
  { key: 'cov', flag: 'fleet_covenant', speaker: 'ilse',
    yesLabel: 'Covenant line: check it', noLabel: 'Covenant line: check it',
    yes: 'Teodor\'s people came. Lantern barges, unarmed on paper, with a lot of cargo space that turns out to be gun decks. "They prayed on the way," Ilse says. "Loudly."',
    no: 'No Covenant barges. Teodor sent a blessing in a data packet, which weighs nothing and stops nothing. Ilse reads it twice anyway.' },
  { key: 'drift', flag: 'fleet_drift', speaker: 'ilse',
    yesLabel: 'Driftborn line: check it', noLabel: 'Driftborn line: check it',
    yes: 'Oyelaran\'s clans hold the left flank on wheelships older than the charts. Kesh hails on the open band: "Grandmother says do not scratch the paint." The paint is eleven colours.',
    no: 'The Driftborn are not here. The left flank is empty, and Ilse has put one of the heavier gunships in it and is pretending it was always the plan.' },
  { key: 'ilse', flag: 'fleet_ilse', speaker: 'ilse',
    yesLabel: 'Old wing line: check it', noLabel: 'Old wing line: check it',
    yes: 'Ilse\'s old Concord wing is on the board: six retired pilots, no debts left to hold them back. "They said it was for the pension. It is not for the pension."',
    no: 'Ilse\'s old wing stays home. Some owed the Combine, some owed sleep. She does not blame them, and says so twice.' },
  { key: 'mercs', flag: 'fleet_mercs', speaker: 'ilse',
    yesLabel: 'Hired line: check it', noLabel: 'Hired line: check it',
    yes: 'The hired guns are paid in full and mostly sober. They have already asked where the exits are, which is a fair question for mercenaries and a poor one for a gate.',
    no: 'No hired guns. The five thousand stayed in your account, where it is useless in a different way. Ilse says nothing, which is her way of agreeing.' },
];

const rosterChoices = (i: number): DialogueChoice[] => {
  if (i >= STAGES.length) {
    return [
      { label: 'Hegemony line: check it', requires: { flags: ['hegemony_arrives'] }, next: 'b_hg_a' },
      { label: 'Marshal\'s line: check it', requires: { flags: ['fleet_hegemony'] }, next: 'b_hg_f' },
      { label: 'Skip the roll call', next: 'b_go' }];
  }
  const s = STAGES[i];
  return [
    { label: s.yesLabel, requires: { flags: [s.flag] }, next: `b_${s.key}_y` },
    { label: s.noLabel, requires: { notFlags: [s.flag] }, next: `b_${s.key}_n` },
    { label: 'Skip the roll call', next: 'b_go' }];
};

const stageNodes: DialogueNode[] = STAGES.flatMap((s, i) => [
  { id: `b_${s.key}_y`, speaker: s.speaker, text: s.yes, choices: rosterChoices(i + 1) },
  { id: `b_${s.key}_n`, speaker: s.speaker, text: s.no, choices: rosterChoices(i + 1) },
]);

const patronFleetText: Record<string, string> = {
  concord: 'Hale delivered: a Concord picket squadron in clean grey, with a diplomat aboard the lead ship to explain things afterwards.',
  hegemony: 'Tamsin delivered: a Hegemony line squadron, flags up, engines already warm. Korvath is with them, and for once he is on your side of the board.',
  combine: 'Pell delivered: armed dividend barges and a Combine hire fleet. Every hull has an invoice number painted beside the registry.',
  freehold: 'Brannock delivered: forty Freehold hulls with no two paint jobs alike. Sorrel has flown the approach and sent a chart with all the rude bits marked.',
};

const patronNodes: DialogueNode[] = PATRONS.map((p) => ({
  id: `b_p_${p}`, speaker: 'ilse', text: patronFleetText[p], choices: [
    { label: 'Covenant line: check it', requires: { flags: ['fleet_covenant'] }, next: 'b_cov_y' },
    { label: 'Covenant line: check it', requires: { notFlags: ['fleet_covenant'] }, next: 'b_cov_n' },
    { label: 'Skip the roll call', next: 'b_go' }],
}));

// ---------------------------------------------------------------- c5_faction patron branches

interface Ending { winner: string; loser: string; win: string; bill: string; }
const FACTION_ENDS: Record<string, Ending> = {
  concord: { winner: 'hale', loser: 'korvath',
    win: 'Hale has a table at the Sill and a treaty that fits on one page, which he calls his greatest work. Concord charters the first lanes into the Lee. "Everyone is invited," he says. "In order."',
    bill: 'Korvath sends a single line: his picket is recalled and his bill for the fuel is attached. "I would have held it better," he writes. "You will find that I was right about the weight."' },
  hegemony: { winner: 'korvath', loser: 'hale',
    win: 'Korvath stands on the Sill\'s lip and does not make a speech. Hegemony hulls take the approach and hold it. "A gate is a front line," he says. "Now it has a front."',
    bill: 'Hale writes from Halden Hall, courteously. Concord withdraws its pickets and its patience in the same paragraph. "We trusted you with a door," he says. "Do remember who held it for you."' },
  combine: { winner: 'pell', loser: 'brannock',
    win: 'Pell has already opened a ledger for the Lee. Every lane, claim and toll is itemised, and your name is on the first line as "founding party". "I priced you well," she says. "I was low."',
    bill: 'Brannock does not write. A Freehold courier leaves a crate of your own stolen cargo on your dock, with a note: "Returned. Do not expect the next one to be."' },
  freehold: { winner: 'brannock', loser: 'pell',
    win: 'Brannock throws the Sill open on a handshake and a map nobody can verify. Freehold hulls pour through the approach, singing. "No tolls," he roars. "Well. Small ones. Very small."',
    bill: 'Pell\'s invoice arrives within the hour. It is itemised and polite, and the total is the exact value of the lanes she did not get. "Nothing personal," she writes. "Everything is arithmetic."' },
};

const factionNodes: DialogueNode[] = PATRONS.flatMap((p) => {
  const e = FACTION_ENDS[p];
  return [
    { id: `b_${p}`, speaker: e.winner, text: e.win, choices: [{ label: 'And the other side?', next: `b_${p}_bill` }] },
    { id: `b_${p}_bill`, speaker: e.loser, text: e.bill, choices: [{ label: 'Take the message to Ilse', next: 'b_end' }] },
  ];
});

const factionEnd = (p: string, locked: string): Effects => ({
  ending: 'faction', setFlags: ['end_faction'], rep: { [p]: 25, [locked]: -20 }, codex: ['pre_lee', 'pl_lee'],
});

export const ACT3: CampaignMission[] = [
  // ---------------------------------------------------------------- 1
  { id: 'c1_the_sill', act: 3, order: 1, title: 'Where the Hum Points',
    summary: 'The translation names a place. Ilse wants to see it before anyone else does.',
    giver: 'ilse',
    requires: { flags: ['act2_done', 'has_translation'], rank: 4 },
    brief: { start: 'b_1', nodes: [
      { id: 'b_1', speaker: 'ilse', text: 'I read your translation on the way over. Twice. It is not a prayer and it is not a warning. It is a doorbell, and it has been ringing for three hundred years because nobody answered.', choices: [
        { label: 'A doorbell for what?', next: 'b_2' },
        { label: 'Who rings it?', next: 'b_2' }] },
      { id: 'b_2', speaker: 'ilse', text: '"The Sill," it says. A gate past the last ruin. The ruins hum in sync because they are tuning, all of them, to one note. When the choir is whole, the door opens. From the inside, I think. From the inside is the bit I like least.', choices: [
        { label: 'Then we go and look at it', next: 'b_3' },
        { label: 'Is this where we call someone?', next: 'b_3' }] },
      { id: 'b_3', speaker: 'ilse', text: 'We go and look. Quietly, no flags up. Someone else has read the same sky as you, and I would like to be a surprise.', choices: [
        { label: 'Course laid', next: undefined }] },
    ] },
    debrief: { start: 'd_1', nodes: [
      { id: 'd_1', speaker: 'narrator', text: 'The Sill hangs in a dead patch of sky: a ring of grey metal wider than a city, edge-on, perfectly still. Your instruments find nothing wrong with it. That is the first thing that feels wrong.', choices: [
        { label: 'Hold position and listen', next: 'd_2' }] },
      { id: 'd_2', speaker: 'ilse', text: 'There. Every ruin you have ever scanned is humming right now. They are all pointing here. And that is a Hegemony squadron coming out of the dark, which means Korvath read the same sky.', choices: [
        { label: 'Hail him', next: 'd_3' },
        { label: 'Stay silent and back off', next: 'd_3' }] },
      { id: 'd_3', speaker: 'korvath', text: 'Marshal Korvath. You are standing in front of something that belongs to the species that finds it first. I intend to be that species. We will speak again, when you have thought about what a gate is for.', choices: [
        { label: 'Break off', next: undefined }] },
    ] },
    objective: { kind: 'go', to: { rule: 'gate' } },
    reward: { credits: 9000, xp: 400 },
    onComplete: { setFlags: ['c1_done', 'gate_seen'], codex: ['pre_gate', 'pl_sill', 'p_korvath'] } },

  // ---------------------------------------------------------------- 2
  { id: 'c2_favours', act: 3, order: 2, title: 'Calling In Favours',
    summary: 'The Sill will draw a crowd. Ilse wants a list of who will come, and what you will owe for it.',
    giver: 'ilse',
    requires: { flags: ['c1_done'] },
    brief: { start: 'b_intro', nodes: [
      { id: 'b_intro', speaker: 'ilse', text: 'The Sill will draw a crowd by the end of the month. We have a few days. I want a list: who comes when we call, and what it costs us. Favours, not orders. Orders do not work at a gate.', choices: [
        { label: 'Tell her what the Sill looked like', requires: { flags: ['gate_seen'] }, next: 'b_sill' },
        { label: 'Start with who is coming', next: 'b_korv' }] },
      { id: 'b_sill', speaker: 'ilse', text: 'A ring you could not hit with a fleet, humming a note you could not carry. Good. Then nobody calls it theirs just yet. Start with Korvath, because he is the one name we cannot leave off the list.', choices: [
        { label: 'Fine, Korvath', next: 'b_korv' }] },
      { id: 'b_korv', speaker: 'ilse', text: 'What does Korvath do when the choir finishes? I can plan a fight, or I can plan a fight with him in it. The second one is bigger.', choices: [
        { label: 'He is my patron. His fleet is already coming', requires: { patron: 'hegemony' }, next: 'f_patron' },
        { label: 'Hale says he will send ships whatever we do', requires: { patron: 'concord' }, effects: { setFlags: ['hegemony_arrives'] }, next: 'f_patron' },
        { label: 'Pell priced him in a week ago. He comes', requires: { patron: 'combine' }, effects: { setFlags: ['hegemony_arrives'] }, next: 'f_patron' },
        { label: 'Brannock\'s scouts saw his fleet moving', requires: { patron: 'freehold' }, effects: { setFlags: ['hegemony_arrives'] }, next: 'f_patron' },
        { label: 'Hope he stays home', next: 'f_patron' }] },
      { id: 'f_patron', speaker: 'ilse', text: 'Your patron paid for your seat at this table, so they get asked first. What do you want to call in? They will want a favour back, and they will not say when.', choices: [
        { label: 'Ask Hale for the Concord pickets', requires: { patron: 'concord' }, effects: { setFlags: ['fleet_patron', 'fleet_concord'] }, next: 'f_cov' },
        { label: 'Ask Tamsin for the line squadron', requires: { patron: 'hegemony' }, effects: { setFlags: ['fleet_patron', 'fleet_hegemony'] }, next: 'f_cov' },
        { label: 'Ask Pell for the dividend barges', requires: { patron: 'combine' }, effects: { setFlags: ['fleet_patron', 'fleet_combine'] }, next: 'f_cov' },
        { label: 'Ask Brannock for the Freehold hulls', requires: { patron: 'freehold' }, effects: { setFlags: ['fleet_patron', 'fleet_freehold'] }, next: 'f_cov' },
        { label: 'Go with what you have', next: 'f_cov' }] },
      { id: 'f_cov', speaker: 'ilse', text: 'The Covenant. Teodor does not own ships, but his order does, and they trust you. Trust is a currency with an interest rate. Ask.', choices: [
        { label: 'Ask Teodor for the lantern barges', requires: { rep: { covenant: 20 } }, effects: { setFlags: ['fleet_covenant'] }, next: 'f_drift' },
        { label: 'Go with what you have', next: 'f_drift' }] },
      { id: 'f_drift', speaker: 'ilse', text: 'The Driftborn heard this thing before anyone had a name for it. If Oyelaran puts her wheelships on the line, nobody on this board has a better reason to be there.', choices: [
        { label: 'Ask Oyelaran to bring the clans', requires: { flags: ['oyelaran_ally'] }, effects: { setFlags: ['fleet_drift'] }, next: 'f_ilse' },
        { label: 'Go with what you have', next: 'f_ilse' }] },
      { id: 'f_ilse', speaker: 'ilse', text: 'And me. I still have a wing of old pilots. They all owe me a favour, and I will not ask unless you say so, because I do not like to be a person with a hand out.', choices: [
        { label: 'Ask the old wing, debt-free and loud', requires: { flags: ['ilse_debt_paid'] }, effects: { setFlags: ['fleet_ilse'] }, next: 'f_hire' },
        { label: 'Go with what you have', next: 'f_hire' }] },
      { id: 'f_hire', speaker: 'ilse', text: 'Last: guns for hire. Five thousand up front, clean, no questions. They will leave the moment it turns ugly or the money stops, whichever is sooner. Sometimes that is the best kind of help.', choices: [
        { label: 'Pay the five thousand', requires: { credits: 5000 }, effects: { credits: -5000, setFlags: ['fleet_mercs'] }, next: 'f_close' },
        { label: 'Go with what you have', next: 'f_close' }] },
      { id: 'f_close', speaker: 'ilse', text: 'That is the board. It is not a fleet yet, it is a pile of promises. We will find out which ones are real when the choir finishes.', choices: [
        { label: 'Send the calls', next: undefined }] },
    ] },
    debrief: { start: 'd_1', nodes: [
      { id: 'd_1', speaker: 'ilse', text: 'Calls are out. Some will answer and some will have discovered urgent business elsewhere. Get some sleep. The next person who wants to talk to you will not be on my list.', choices: [
        { label: 'Understood', next: undefined }] },
    ] },
    objective: { kind: 'dialogue' },
    reward: { credits: 10000, xp: 300 },
    onComplete: { setFlags: ['c2_done'] } },

  // ---------------------------------------------------------------- 3
  { id: 'c3_last_question', act: 3, order: 3, title: 'The Last Question',
    summary: 'Cinder asks for a parley at the edge of the Sill. She has one question, and your answer matters.',
    giver: 'cinder',
    requires: { flags: ['c2_done'] },
    brief: { start: 'b_open', nodes: [
      { id: 'b_open', speaker: 'cinder', text: 'You are the one with the translation. I watched you on the approach and did not fire. I would like that remembered.', choices: [
        { label: 'You were at the vigil. I remember', requires: { flags: ['cinder_seen'] }, next: 'b_seen' },
        { label: 'Then you know what it says', requires: { flags: ['has_translation'] }, next: 'b_trans' },
        { label: 'What do you want?', next: 'b_ask' }] },
      { id: 'b_seen', speaker: 'cinder', text: 'The vigil. Yes. You stood at the back and did not look away from it. Most people look away. It told me what kind of person you were, which is why I am asking, and not shooting.', choices: [
        { label: 'Go on', next: 'b_ask' }] },
      { id: 'b_trans', speaker: 'cinder', text: 'I know it opens. I do not know whether it opens for us or whether it opens for what is on the other side. You have read it. I have a survey crew who read less, and none of them came home.', choices: [
        { label: 'What is your question?', next: 'b_ask' }] },
      { id: 'b_ask', speaker: 'cinder', text: 'One question. The Antecedents left, and they locked the door behind them, and the door is ringing for someone to open it. If you are wrong about why they locked it, who pays?', choices: [
        { label: 'Not you alone. I will not decide this without you', effects: { setFlags: ['cinder_promised'], rival: { id: 'cinder', event: 'spared' } }, next: 'b_prom' },
        { label: 'I did not ask you to ask me', effects: { setFlags: ['cinder_defied'], rival: { id: 'cinder', event: 'insulted' } }, next: 'b_def' },
        { label: 'I will answer when it is done', next: 'b_neu' }] },
      { id: 'b_prom', speaker: 'cinder', text: 'You will hear me before you choose. That is all I wanted. It is more than anyone has given me since the crew. I will hold my guns until then. Not because I trust you. Because I want to be heard once.', choices: [
        { label: 'Then we have a deal', next: undefined }] },
      { id: 'b_def', speaker: 'cinder', text: 'No. You did not. That does not make it a bad question. I will be at the gate when the fleets come, and I will be on the other side of whatever you decide. I would rather it were not you.', choices: [
        { label: 'Then be there', next: undefined }] },
      { id: 'b_neu', speaker: 'cinder', text: 'After. That is an honest answer. It is also the one every person gives who has not decided. I will wait, and so will my guns. For a little while.', choices: [
        { label: 'Fair', next: undefined }] },
    ] },
    debrief: { start: 'd_1', nodes: [
      { id: 'd_1', speaker: 'cinder', text: 'The channel closes. Her ship turns slowly, the way a person does who has said what she came to say and would like to say a little more. Then it falls back among the Ashen hulls.', choices: [
        { label: 'End transmission', next: undefined }] },
    ] },
    objective: { kind: 'dialogue' },
    reward: { credits: 12000, xp: 300 },
    onComplete: { setFlags: ['c3_done'] } },

  // ---------------------------------------------------------------- 4
  { id: 'c4_answer', act: 3, order: 4, title: 'Whole Choir',
    summary: 'The ruins sing together and the Sill wakes. Every fleet is here. Hold the gate, then decide what it becomes.',
    giver: 'ilse',
    requires: { flags: ['c3_done'] },
    brief: { start: 'b_start', nodes: [
      { id: 'b_start', speaker: 'ilse', text: 'This is it. Every ruin you ever woke is singing the same note, and it is rising. When it peaks the Sill opens, and everyone who wants a say will already be in the room. Check the roster.', choices: [
        { label: 'Patron line: check it', requires: { flags: ['fleet_concord'] }, next: 'b_p_concord' },
        { label: 'Patron line: check it', requires: { flags: ['fleet_hegemony'] }, next: 'b_p_hegemony' },
        { label: 'Patron line: check it', requires: { flags: ['fleet_combine'] }, next: 'b_p_combine' },
        { label: 'Patron line: check it', requires: { flags: ['fleet_freehold'] }, next: 'b_p_freehold' },
        { label: 'Patron line: check it', requires: { notFlags: ['fleet_patron'] }, next: 'b_p_none' },
        { label: 'Skip the roll call', next: 'b_go' }] },
      ...patronNodes,
      { id: 'b_p_none', speaker: 'ilse', text: 'Your patron sent nothing. Not a hull, not a note. Whatever the reason, they will be at the gate afterwards, asking what they are owed.',
        choices: [
          { label: 'Covenant line: check it', requires: { flags: ['fleet_covenant'] }, next: 'b_cov_y' },
          { label: 'Covenant line: check it', requires: { notFlags: ['fleet_covenant'] }, next: 'b_cov_n' },
          { label: 'Skip the roll call', next: 'b_go' }] },
      ...stageNodes,
      { id: 'b_hg_a', speaker: 'ilse', text: 'And there is Korvath: a Hegemony battle line, closing from the north, running dark. He will wait until the gate opens and then take it. I would put your guns where he will have to cross them.', choices: [
        { label: 'To the guns', next: 'b_go' }] },
      { id: 'b_hg_f', speaker: 'ilse', text: 'Korvath is in the line with you, with every hull your patron could shake loose. He is a useful man to have on your side and a worse one to have on the other. Do not let him see which you prefer.', choices: [
        { label: 'To the guns', next: 'b_go' }] },
      { id: 'b_go', speaker: 'ilse', text: 'Whoever is here, the Ashen are here too, and the gate is not going to wait politely. Four waves, by my count. Hold the ring until it opens. Then you decide, and I will stand wherever you stand.', choices: [
        { label: 'Launch', next: undefined }] },
    ] },
    debrief: { start: 'd_1', nodes: [
      { id: 'd_1', speaker: 'narrator', text: 'The last wave breaks. Nobody fires. The hum swells until it is not a sound but a pressure, and the Sill turns its face toward you, wide as a sea, bright at the rim and dark at the centre. It is waiting for a choice.', choices: [
        { label: 'Look for Cinder', next: 'd_cinder' }] },
      { id: 'd_cinder', speaker: 'cinder', text: 'I am still here. My ship is hurt and so am I. Whatever you do, do it knowing I was right about what it could cost, even if I was wrong about the cure. Say something to me, or do not.', choices: [
        { label: 'Keep your word to her', requires: { flags: ['cinder_promised'] }, effects: { rival: { id: 'cinder', event: 'spared' } }, next: 'd_end' },
        { label: 'Tell her she was warned', requires: { flags: ['cinder_defied'] }, effects: { rival: { id: 'cinder', event: 'insulted' } }, next: 'd_end' },
        { label: 'Let her go', requires: { notFlags: ['cinder_promised'] }, effects: { rival: { id: 'cinder', event: 'spared' } }, next: 'd_end' },
        { label: 'Leave her to the tide', next: 'd_end' }] },
      { id: 'd_end', speaker: 'ilse', text: 'It is yours. Shut it, open it to everyone, or put your name on it for the people who sent you. I have no better advice than the one I gave when we met: whatever you pick, do not apologise.', choices: [
        { label: 'Seal the Sill', effects: { ending: 'seal', setFlags: ['end_seal'] } },
        { label: 'Open it to everyone', effects: { ending: 'open', setFlags: ['end_open'], codex: ['pre_lee', 'pl_lee'] } },
        { label: 'Give it to Concord', requires: { patron: 'concord' }, effects: factionEnd('concord', 'hegemony') },
        { label: 'Give it to the Hegemony', requires: { patron: 'hegemony' }, effects: factionEnd('hegemony', 'concord') },
        { label: 'Give it to the Combine', requires: { patron: 'combine' }, effects: factionEnd('combine', 'freehold') },
        { label: 'Give it to the Freehold', requires: { patron: 'freehold' }, effects: factionEnd('freehold', 'combine') }] },
    ] },
    objective: { kind: 'battle', sys: { rule: 'gate' }, waves: 4 },
    reward: { credits: 25000, xp: 1200 },
    noRetry: false },

  // ---------------------------------------------------------------- 5: seal
  { id: 'c5_seal', act: 3, order: 5, title: 'What Stays Shut',
    summary: 'The Sill is closed. Teodor writes the last page of his order\'s long catalogue, and asks you to read it.',
    giver: 'teodor',
    requires: { ending: 'seal' },
    brief: { start: 'b_1', nodes: [
      { id: 'b_1', speaker: 'teodor', text: 'The Prayer has stopped. I wanted to tell you in person. Not silence: completion. A sentence, finished. I am told that is a poor way to describe it. I am an archivist. I find it a very good one.', choices: [
        { label: 'Do you regret it?', next: 'b_2' },
        { label: 'What happens to the Lee?', next: 'b_3' }] },
      { id: 'b_2', speaker: 'teodor', text: 'I regret that I will not see what was inside. I do not regret that nobody will be hurt trying to take it. You taught me, a little, that a catalogue can be finished and still be a good one.', choices: [
        { label: 'And the others?', next: 'b_3' }] },
      { id: 'b_3', speaker: 'teodor', text: 'The Lee stays as it was: a rumour, and a refuge for someone who needs one more than we do. The Ashen stood down at the next dawn. Their ships went quietly. One of them left a lantern lit on the Lantern House steps.', choices: [
        { label: 'Cinder?', requires: { flags: ['cinder_promised'] }, next: 'b_4p' },
        { label: 'Cinder?', requires: { notFlags: ['cinder_promised'] }, next: 'b_4n' },
        { label: 'Say goodbye', next: 'b_end' }] },
      { id: 'b_4p', speaker: 'teodor', text: 'She kept her word to you. Hers was the last ship through the stand-down line, and she sent no message. Ines says that is a kind of letter. I think Ines is right.', choices: [
        { label: 'Say goodbye', next: 'b_end' }] },
      { id: 'b_4n', speaker: 'teodor', text: 'She left without a word. She took her dead crew\'s names with her, which is a heavier cargo than anything you have hauled. She may come back. I have left the lamp on.', choices: [
        { label: 'Say goodbye', next: 'b_end' }] },
      { id: 'b_end', speaker: 'teodor', text: 'Go well. The sky is quiet, and I find I do not mind it. The doorbell is not ringing, and for once the sector can think. Come and visit. Bring tea. I will bring the last page.', choices: [
        { label: 'Fly on', next: undefined }] },
    ] },
    debrief: { start: 'd_1', nodes: [
      { id: 'd_1', speaker: 'narrator', text: 'Behind you, the Sill is a ring of grey metal in a quiet sky. It does not hum. For the first time in three hundred years, nobody is listening for it, and the silence is not empty. It is kept.', choices: [
        { label: 'Fly on', next: undefined }] },
    ] },
    objective: { kind: 'dialogue' },
    reward: { credits: 15000, xp: 500 },
    onComplete: { setFlags: ['campaign_complete'] } },

  // ---------------------------------------------------------------- 5: open
  { id: 'c5_open', act: 3, order: 5, title: 'Open House',
    summary: 'The Sill is open and the Lee is a land rush. Oyelaran watches it from the old belt, and says what she thinks.',
    giver: 'oyelaran',
    requires: { ending: 'open' },
    brief: { start: 'b_1', nodes: [
      { id: 'b_1', speaker: 'oyelaran', text: 'Listen to that. Forty thousand engines, and every one of them shouting. My grandmother\'s grandmother wrote down a pulse. She never wrote down a stampede. I am not sure she would forgive you.', choices: [
        { label: 'Did I do wrong?', next: 'b_2' },
        { label: 'What is in there?', next: 'b_3' }] },
      { id: 'b_2', speaker: 'oyelaran', text: 'You did something. Wrong is for later. The first three ships did not return. The fourth did, with eleven new flags and a very sore captain. A refuge is a place someone lives, and some of them are not pleased to see us.', choices: [
        { label: 'Then what do we do?', next: 'b_3' }] },
      { id: 'b_3', speaker: 'oyelaran', text: 'We go in. Slowly, and with our eyes open, and with the clans at the front where the old charts are best. Kesh is already through. He sent me a message that was entirely adjectives.', choices: [
        { label: 'Ask Oyelaran to lead', requires: { flags: ['oyelaran_ally'] }, next: 'b_4a' },
        { label: 'Keep your distance', requires: { flags: ['oyelaran_wary'] }, next: 'b_4w' },
        { label: 'Say goodbye', next: 'b_end' }] },
      { id: 'b_4a', speaker: 'oyelaran', text: 'You asked, so I will. The Driftborn will carry the first charts and the first rules, and anyone who breaks the rules will answer to a clan that has not forgotten anything in three hundred years. That is a promise.', choices: [
        { label: 'Say goodbye', next: 'b_end' }] },
      { id: 'b_4w', speaker: 'oyelaran', text: 'You keep your distance, and I do not blame you. I was slow to trust you, and I would not claim to be sorry. But you opened the door, and I walked through it. That is a kind of trust, however grudging.', choices: [
        { label: 'Say goodbye', next: 'b_end' }] },
      { id: 'b_end', speaker: 'oyelaran', text: 'Go and see it, child. It will be loud, and dangerous, and everyone will want something. That is how every good place starts. Come back and tell me what the stars look like from the other side.', choices: [
        { label: 'Fly on', next: undefined }] },
    ] },
    debrief: { start: 'd_1', nodes: [
      { id: 'd_1', speaker: 'narrator', text: 'The Sill glows from rim to centre. Through it, in a long unbroken line, go ships of every flag and no flag, running lights tangled, the Lee beyond them bright with twelve unfamiliar suns. Somebody is already singing. Somebody else is already filing a claim.', choices: [
        { label: 'Fly on', next: undefined }] },
    ] },
    objective: { kind: 'dialogue' },
    reward: { credits: 15000, xp: 500 },
    onComplete: { setFlags: ['campaign_complete'] } },

  // ---------------------------------------------------------------- 5: faction
  { id: 'c5_faction', act: 3, order: 5, title: 'The Winner\'s Bill',
    summary: 'The Sill belongs to your patron now. Ilse comes to see how the winners and the losers are taking it.',
    giver: 'ilse',
    requires: { ending: 'faction' },
    brief: { start: 'b_1', nodes: [
      { id: 'b_1', speaker: 'ilse', text: 'You gave it away. I said I would not apologise for you, and I will not. But I have been listening to the channels, and I would like you to hear how it sounds from outside. Which flag is it?', choices: [
        { label: 'Concord', requires: { patron: 'concord' }, next: 'b_concord' },
        { label: 'Hegemony', requires: { patron: 'hegemony' }, next: 'b_hegemony' },
        { label: 'Combine', requires: { patron: 'combine' }, next: 'b_combine' },
        { label: 'Freehold', requires: { patron: 'freehold' }, next: 'b_freehold' },
        { label: 'Never mind. Tell me what you heard', next: 'b_end' }] },
      ...factionNodes,
      { id: 'b_end', speaker: 'ilse', text: 'There it is. One flag is happy and one has a long memory. A gate is a good thing to own and a poor thing to keep, and now you are in the business. I will fly with you. I always did. Do not make me regret the pension.', choices: [
        { label: 'Fly on', next: undefined }] },
    ] },
    debrief: { start: 'd_1', nodes: [
      { id: 'd_1', speaker: 'narrator', text: 'The Sill is open, by invitation. Ships of one flag pass through it in order, and ships of another wait at the edge with their engines cold and their bills drawn up. The Lee is bright and very close. It belongs to someone now.', choices: [
        { label: 'Fly on', next: undefined }] },
    ] },
    objective: { kind: 'dialogue' },
    reward: { credits: 15000, xp: 500 },
    onComplete: { setFlags: ['campaign_complete'] } },
];
