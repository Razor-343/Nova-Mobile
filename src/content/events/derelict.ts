import type { GameEvent } from '../schema';

export const DERELICT_EVENTS: GameEvent[] = [
  { id: 'cold', where: 'derelict', title: 'Cold Hull',
    text: 'The derelict does not answer hails. Its airlock is intact and its running lights are dead. Frost on the viewports, on the inside.',
    choices: [
      { label: 'Board through the airlock', outcomes: [
        { p: 0.5, text: 'The crew left in a hurry and left the cargo. You take what fits.', cargo: ['electronics', 2, 7] },
        { p: 0.25, text: 'Empty. Someone stripped it long ago and resealed the lock behind them, which is a strange thing to do.', data: [100, 300] },
        { p: 0.25, text: 'The inner door was rigged. The blast takes the docking collar and a piece of your hull with it.', hull: 0.25 }] },
      { label: 'Cut into the cargo bay', need: 'salvage', needLabel: 'Salvage Rig', outcomes: [
        { p: 0.8, text: 'You bypass the interior entirely and open the bay from outside. Containers drift out in a neat line.', cargo: ['machinery', 4, 10], credits: [500, 1500] },
        { p: 0.2, text: 'The bay held fuel cells, still charged. You top off your tanks.', fuel: 3, cargo: ['alloys', 2, 5] }] },
      { label: 'Scan it first', need: 'scan', needLabel: 'Survey Scanner', outcomes: [{ p: 1, text: 'The scan shows a charge wired to the airlock and a safe route in through a maintenance hatch.', cargo: ['electronics', 3, 6], data: [150, 400] }] }] },
  { id: 'beacon', where: 'derelict', title: 'Distress Loop',
    text: 'A weak automated beacon repeats a ship name and a date eleven years gone. The power readings show one system still drawing current: cryogenic storage.',
    choices: [
      { label: 'Recover the cryo pods', outcomes: [
        { p: 0.7, text: 'Three pods, three heartbeats. You hand them to the nearest authority and are told, at length, that you did a good thing.', rep: ['local', 7], credits: [2000, 5000] },
        { p: 0.3, text: 'The pods failed years ago. You log the names so somebody, somewhere, can stop waiting.', rep: ['local', 3] }] },
      { label: 'Strip the ship and go', outcomes: [
        { p: 1, text: 'You take the reactor shielding and the nav core, and try not to look at the cryo bay on the way out.', cargo: ['alloys', 4, 9], credits: [800, 2200], rep: ['local', -2] }] }] },
  { id: 'vault', where: 'derelict', title: 'Courier Wreck',
    text: 'A small, fast hull with its engines shot away. The registry has been burned off the transponder. There is a locked vault amidships.',
    choices: [
      { label: 'Crack the vault', outcomes: [
        { p: 0.4, text: 'Bearer chits. A great many.', credits: [4000, 11000] },
        { p: 0.4, text: 'Sealed cases of something crystalline and extremely illegal.', cargo: ['glint', 3, 7] },
        { p: 0.2, text: 'The vault has a deadman charge. You get clear just in time, mostly.', hull: 0.2 }] },
      { label: 'Leave it', outcomes: [{ p: 1, text: 'Whoever shot this ship wanted what it carried. You decide not to be the next owner.', data: [60, 160] }] }] },
];
