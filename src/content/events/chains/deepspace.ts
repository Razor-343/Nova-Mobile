import type { EventChain } from '../../schema';

// Chains started by following a strange signal in interstellar space (ISL-64, Addendum C3; sim/game/interstellar.ts). The interstellar module
// (sim/game/interstellar.ts) gates them out of ordinary expedition offers: only a followed signal starts them.
export const DEEP_CHAINS: EventChain[] = [
  { id: 'x_deep_carrier', title: 'The Patient Carrier', where: 'any', tags: ['deep', 'signal'], start: 'lock',
    steps: [
      { id: 'lock', title: 'A Carrier Wave',
        text: 'The signal is a bare carrier, eleven minutes long, then silence, then eleven minutes again. Whatever sends it has been sending it since before your ship was a drawing. Somewhere in the pauses there is a message, if you hold the antennas still enough to hear it.',
        choices: [
          { label: 'Hold the antennas still and listen', outcomes: [
            { p: 0.7, text: 'After forty minutes the silences start to repeat as a pattern: a map, in the only language that does not need translating.', next: 'map' },
            { p: 0.3, text: 'You hear nothing you can name. Your sleep that night is full of eleven-minute tides.', data: [30, 70] }] },
          { label: 'Answer it', outcomes: [
            { p: 1, text: 'You answer with your own carrier, eleven minutes long. The next silence is shorter than the others.', next: 'map' }] }] },
      { id: 'map', title: 'The Pattern in the Pauses',
        text: 'The pauses resolve into a chart of three stars and a fourth marked with a hollow ring. The ring is not on any chart you carry. Under it, a repeating cadence: an invitation, or a warning, or both.',
        choices: [
          { label: 'Record it and take the data home', outcomes: [
            { p: 1, text: 'The chart is worth more to the academies than the ship. You hand it over and keep a copy.', data: [180, 420], credits: [600, 1600] }] },
          { label: 'Follow the ring', outcomes: [
            { p: 1, text: 'Two days out, the ring resolves into a vault the size of a freighter, its door open a hand\'s width.', next: 'vault' }] }] },
      { id: 'vault', title: 'The Open Door',
        text: 'The vault is cold and very clean. Sealed cores of something warm sit in racks along the walls, and the carrier wave is coming from a small console by the door. It stops the moment you cross the threshold.',
        choices: [
          { label: 'Take what fits in the hold', outcomes: [
            { p: 0.6, text: 'The cores come out of their racks like fruit. Nothing objects.', cargo: ['relics', 1, 3], data: [100, 240] },
            { p: 0.4, text: 'The vault is empty of guards, but not of defences. You leave with the hull scorched and the cores intact.', cargo: ['relics', 1, 2], hull: 0.18, data: [60, 150] }] },
          { label: 'Copy the console and leave the cores', outcomes: [
            { p: 1, text: 'The console holds a ledger older than any nation: who left what, and when. The academies will pay for a copy.', data: [220, 480], credits: [400, 1200] }] }] }] },

  { id: 'x_deep_choir', title: 'The Wrong Choir', where: 'any', tags: ['deep', 'signal'], start: 'chorus',
    steps: [
      { id: 'chorus', title: 'Forty Voices',
        text: 'The signal splits into forty voices on forty frequencies, each saying the same eleven words at a slightly different time. They are the words of a distress call in an old trade cant, and they are being said by something that does not know what the words mean.',
        choices: [
          { label: 'Trace the loudest voice', outcomes: [
            { p: 0.6, text: 'It leads to a drifting relay whose rescue routine has been looping since the crew left. The crew left in good order; their stores are still aboard.', next: 'relay' },
            { p: 0.4, text: 'The loudest voice is a decoy on a tether. A pirate picket takes a bite out of the plating before you break away.', hull: 0.1, data: [20, 50] }] },
          { label: 'Jam the other thirty-nine', outcomes: [
            { p: 1, text: 'One voice survives the jamming, thin and human, still reading its words. You can find it now.', next: 'relay' }] }] },
      { id: 'relay', title: 'The Relay Keeps Faith',
        text: 'A relay no bigger than a lifeboat, still sending its call to nobody. It has a store of cargo meant for a colony that was never built, and a log that names the colony. The log is worth more than the cargo to the right people.',
        choices: [
          { label: 'Take the cargo and the log', outcomes: [
            { p: 1, text: 'You take both. The relay goes quiet, as if it had been waiting for permission.', cargo: ['machinery', 3, 8], data: [120, 300], credits: [300, 900] }] },
          { label: 'Read the log first', outcomes: [
            { p: 1, text: 'The log names the colony, its charter holders and the date the ship was meant to arrive. That date is eleven years gone.', next: 'charter' }] }] },
      { id: 'charter', title: 'The Charter Holders',
        text: 'The charter holders are a trading house that still exists and still carries the debt. The relay will say nothing until someone tells it the colony is not coming.',
        choices: [
          { label: 'Send the stand-down code and take the log home', outcomes: [
            { p: 1, text: 'The relay powers down with a short run of white noise that might be thanks. The house pays well for a closed account.', data: [200, 450], credits: [500, 1400], rep: ['local', 3] }] },
          { label: 'Sell the log to the highest bidder', outcomes: [
            { p: 0.7, text: 'The bidding is brisk and short. Nobody asks where it came from.', credits: [1200, 2600] },
            { p: 0.3, text: 'The buyer takes the log and keeps the money. The relay keeps calling.', data: [40, 90] }] }] }] },
];
