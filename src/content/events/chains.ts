import type { EventChain } from '../schema';

// Authored multi-step event chains. A chain is a graph of steps; an outcome's `next` names the step it leads to,
// and an outcome without `next` ends the chain. The validator checks links resolve and every step is reachable.
export const CHAINS: EventChain[] = [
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
];
