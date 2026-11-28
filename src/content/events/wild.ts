import type { GameEvent } from '../schema';

export const WILD_EVENTS: GameEvent[] = [
  { id: 'outcrop', where: 'wild', title: 'Exposed Seam',
    text: 'The survey flags a seam of ore breaking the surface along a fault scarp, a few kilometres from where you set down.',
    choices: [
      { label: 'Load what is lying loose', outcomes: [
        { p: 0.7, text: 'Half a day with the loader fills several pallets.', cargo: ['ferrous', 4, 9] },
        { p: 0.3, text: 'The loose material turns out to be the good stuff.', cargo: ['rareearth', 3, 7] }] },
      { label: 'Core-sample the seam first', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
        { p: 0.6, text: 'The cores show a crystal pocket two metres down. You dig exactly there.', cargo: ['crystal', 2, 5], data: [150, 400] },
        { p: 0.4, text: 'Ordinary ore, but now you know exactly how much, and that is worth something to a mining house.', cargo: ['ferrous', 3, 6], data: [300, 700] }] }] },
  { id: 'storm', where: 'wild', title: 'Weather Coming In',
    text: 'The instruments are halfway through a survey pass when the horizon goes dark. Whatever passes for weather here is arriving fast.',
    choices: [
      { label: 'Finish the survey', outcomes: [
        { p: 0.55, text: 'You lift off with the last readings as the first gusts hit. Complete dataset.', data: [500, 1100] },
        { p: 0.45, text: 'The front arrives early. You get the data, and a hull full of abrasive grit.', data: [500, 1100], hull: 0.14 }] },
      { label: 'Launch now', outcomes: [{ p: 1, text: 'You are in orbit before it hits, with half a survey.', data: [120, 300] }] },
      { label: 'Leave probes to ride it out', need: 'probes', needLabel: 'Probe Launcher', outcomes: [{ p: 1, text: 'The probes sit through the whole storm and transmit everything. You watch from orbit.', data: [800, 1600] }] }] },
  { id: 'alive', where: 'wild', title: 'Something Growing',
    text: 'In a sheltered crack in the rock there is a mat of something that is unmistakably alive: grey-violet, slightly warm, and spreading toward your landing lights.',
    choices: [
      { label: 'Collect samples', outcomes: [
        { p: 0.75, text: 'Sealed, chilled and labelled. A lab will pay well for these.', cargo: ['biologics', 3, 8] },
        { p: 0.25, text: 'One container was not sealed properly. You spend a day scrubbing the hold, and lose most of the samples.', cargo: ['biologics', 1, 2], days: 1 }] },
      { label: 'Document it and leave it alone', outcomes: [{ p: 1, text: 'A first-contact record of a new organism, undisturbed.', data: [400, 900] }] }] },
  { id: 'crash', where: 'wild', title: 'Old Crash Site',
    text: 'A long scar in the ground ends in a broken hull, half buried. The markings have weathered off. It has been here a long time.',
    choices: [
      { label: 'Search the wreck', outcomes: [
        { p: 0.5, text: 'The hold split open on impact. Some of what spilled is still good.', cargo: ['machinery', 2, 6] },
        { p: 0.3, text: 'In the cockpit, a strongbox, and in the strongbox, a credit chit that still validates.', credits: [1200, 4200] },
        { p: 0.2, text: 'Nothing left but the frame.', data: [50, 150] }] },
      { label: 'Strip it properly', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [{ p: 1, text: 'With cutters and grapples the whole drive section comes apart into saleable pieces.', cargo: ['alloys', 6, 14], credits: [600, 1800], days: 1 }] }] },
];
