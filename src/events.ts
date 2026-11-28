// Text encounters for surface expeditions and derelict boarding. Pure data: add more by appending to EVENTS.

export interface Outcome {
  p: number; text: string;
  credits?: [number, number]; cargo?: [string, number, number]; hull?: number; // hull: fraction of max hull lost
  data?: [number, number]; rep?: [string, number]; days?: number; fuel?: number;
}
export interface Choice { label: string; need?: string; needLabel?: string; cost?: number; outcomes: Outcome[]; }

/** Returns '' if the choice is available, otherwise the reason. `cost` is the credits the player must be able to pay. */
export function choiceBlock(c: Choice, credits: number, stats: Record<string, number>): string {
  if (c.need && !stats[c.need]) return `Needs ${c.needLabel}`;
  if (c.cost && credits < c.cost) return `Needs ${c.cost.toLocaleString()} cr`;
  return '';
}
export interface GameEvent { id: string; where: 'ruins' | 'wild' | 'derelict'; title: string; text: string; choices: Choice[]; }

export const EVENTS: GameEvent[] = [
  { id: 'door', where: 'ruins', title: 'The Sealed Door',
    text: 'Your team follows a ramp down into the structure and stops at a slab of dark metal three storeys high. Rows of raised glyphs run around its frame. There is no handle, no seam, and no dust on it.',
    choices: [
      { label: 'Cut through it', outcomes: [
        { p: 0.45, text: 'Four hours of cutting opens a gap wide enough to crawl through. The chamber beyond is full of sealed cases.', cargo: ['relics', 2, 4], days: 1 },
        { p: 0.35, text: 'The cutter bites, and the door bites back: a discharge throws the team across the ramp and fries half the ship\'s landing electronics.', hull: 0.18 },
        { p: 0.2, text: 'The slab is a metre thick and the cutters give out first. You leave with scorched tools and a good recording of the glyphs.', data: [300, 700], days: 1 }] },
      { label: 'Decode the glyphs', need: 'scan', needLabel: 'Survey Scanner', outcomes: [
        { p: 0.6, text: 'The glyphs are a sequence. Pressed in order, they sink flush and the slab slides aside without a sound. Whoever built this wanted it opened properly.', cargo: ['relics', 3, 6], data: [400, 900] },
        { p: 0.4, text: 'The pattern never resolves, but the scans alone will keep an archivist busy for a year.', data: [600, 1400] }] },
      { label: 'Send probes into the vents', need: 'probes', needLabel: 'Probe Launcher', outcomes: [
        { p: 0.7, text: 'A probe threads the ventilation shafts and maps the entire sealed level, including a second entrance collapsed open on the far side.', cargo: ['relics', 2, 5], data: [500, 1000] },
        { p: 0.3, text: 'The probe maps two chambers before something in the dark takes it offline. You keep the map.', data: [500, 1100] }] },
      { label: 'Leave it sealed', outcomes: [{ p: 1, text: 'Some doors are closed for a reason. You photograph the frame and go.', data: [80, 200] }] }] },
  { id: 'gallery', where: 'ruins', title: 'Collapsed Gallery',
    text: 'A long hall has fallen in on itself. Between the slabs you can see shelving, and on the shelving, intact objects. The roof above what remains is held up by one cracked pillar.',
    choices: [
      { label: 'Shore it up and dig carefully', outcomes: [
        { p: 0.75, text: 'Two days of bracing and hand-digging. Nothing breaks, nobody dies, and the hold is fuller for it.', cargo: ['relics', 3, 5], days: 2 },
        { p: 0.25, text: 'The bracing holds but the shelves were mostly dust. A few pieces survive.', cargo: ['relics', 1, 2], days: 2 }] },
      { label: 'Grab what you can reach and run', outcomes: [
        { p: 0.5, text: 'You come out with an armful and the pillar is still standing behind you.', cargo: ['relics', 1, 3] },
        { p: 0.5, text: 'The pillar goes while the team is inside. Everyone gets out. The rover, and a section of your landing gear, do not.', hull: 0.22, cargo: ['relics', 1, 1] }] }] },
  { id: 'hum', where: 'ruins', title: 'The Humming Chamber',
    text: 'At the lowest level something is still running. A ring of pale material floats a hand\'s width above a pedestal, turning slowly, and the air around it tastes of metal.',
    choices: [
      { label: 'Take the ring', outcomes: [
        { p: 0.4, text: 'It comes away from the pedestal like lifting a cup. The humming stops. Research stations will fight each other for this.', cargo: ['relics', 5, 8] },
        { p: 0.6, text: 'The moment it leaves the field, every system aboard your ship browns out. By the time you restart the reactor, the ring is inert slag in your hands.', hull: 0.12, cargo: ['rareearth', 2, 5] }] },
      { label: 'Record everything and touch nothing', outcomes: [{ p: 1, text: 'You spend a day measuring fields nobody has a name for. The data is worth more than most cargoes.', data: [1200, 2600], days: 1 }] },
      { label: 'Report it to the Covenant', outcomes: [{ p: 1, text: 'You transmit the coordinates. A Covenant archivist answers within the hour, and the gratitude is sincere.', rep: ['covenant', 8], credits: [1500, 3000] }] }] },
  { id: 'scav', where: 'ruins', title: 'Someone Got Here First',
    text: 'There is another ship on the plateau, and a camp, and six people with crates already packed. Their leader walks out to meet you with open hands and a sidearm.',
    choices: [
      { label: 'Offer to buy their finds', cost: 2600, outcomes: [
        { p: 0.7, text: 'They would rather have credits than cargo they cannot fence. You overpay slightly and everyone leaves happy.', credits: [-2600, -1400], cargo: ['relics', 3, 4] },
        { p: 0.3, text: 'They take the offer, and you later find two of the four crates are packed with rocks.', credits: [-2600, -1400], cargo: ['relics', 1, 2] }] },
      { label: 'Point out whose guns are bigger', outcomes: [
        { p: 0.5, text: 'They look at your ship, look at theirs, and leave half the crates behind.', cargo: ['relics', 2, 4], rep: ['independent', -3] },
        { p: 0.5, text: 'Their ship was better armed than it looked. You lift off under fire.', hull: 0.3 }] },
      { label: 'Share the site', outcomes: [{ p: 1, text: 'You work opposite ends of the ruin for a day and trade notes over their terrible coffee.', cargo: ['relics', 1, 2], data: [300, 600], days: 1 }] }] },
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
