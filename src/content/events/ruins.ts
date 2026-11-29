import type { GameEvent } from '../schema';

export const RUINS_EVENTS: GameEvent[] = [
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
];
