// String table and t(key, params). English only for now; further locales register a table with addLocale().
// Keys are dotted ids, values may contain {name} placeholders. A missing key renders as the key itself so gaps are visible, never blank.

export type Params = Record<string, string | number>;
export type Table = Record<string, string>;

const tables = new Map<string, Table>();
let locale = 'en';

export function addLocale(code: string, table: Table): void { tables.set(code, { ...(tables.get(code) ?? {}), ...table }); }
export function setLocale(code: string): void { if (tables.has(code)) locale = code; }
export const getLocale = () => locale;

/** Translate. Falls back to English, then to the key. Numbers in params are formatted with thousands separators. */
export function t(key: string, params?: Params): string {
  const s = tables.get(locale)?.[key] ?? tables.get('en')?.[key];
  if (s === undefined) return key;
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => {
    const v = params[k]; return v === undefined ? m : typeof v === 'number' ? v.toLocaleString('en-US') : v;
  });
}
export const hasKey = (key: string): boolean => tables.get('en')?.[key] !== undefined;

addLocale('en', {
  // title and death screens
  'title.tagline': 'Trade, mine, explore and fight across {n} star systems.',
  'title.size': 'Galaxy size',
  'title.continue': 'Continue',
  'title.new': 'New game',
  'title.namePlaceholder': 'Pilot name',
  'title.confirmNew': 'Start a new game? This replaces your saved game.',
  'title.hint': 'Touch: drag on the left side to steer and thrust. Tap a ship, asteroid or world to select it.<br>Keyboard: arrows or WASD, Space fire, F missiles, Tab target, C cruise, G autopilot, E dock or jump, M map.',
  'death.title': 'SHIP LOST',
  'death.body': 'Your ship broke up in {system}.',
  'death.reload': 'Reload last save',
  'death.new': 'New game',
  // HUD
  'hud.map': 'MAP', 'hud.system': 'SYSTEM', 'hud.ship': 'SHIP',
  'hud.auto': 'AUTO', 'hud.cruise': 'CRUISE', 'hud.target': 'TGT', 'hud.missile': 'MSL', 'hud.fire': 'FIRE', 'hud.assist': 'ASSIST', 'hud.assistOn': 'Flight assist on', 'hud.assistOff': 'Flight assist off: pure Newtonian drift',
  'hud.noDestination': 'No destination. Tap a world or use SYSTEM.',
  'hud.cruiseBlocked': 'Cruise drive disrupted: hostile contact nearby',
  'hud.cannotJump': 'Cannot jump: {reason}',
  'hud.asteroid': 'Asteroid',
  // combat HUD (ISL-34)
  'cmb.presets': 'Fire control',
  'cmb.preset.defensive': 'DEF', 'cmb.preset.balanced': 'BAL', 'cmb.preset.alpha': 'ALPHA',
  'cmb.presetName.defensive': 'Defensive', 'cmb.presetName.balanced': 'Balanced', 'cmb.presetName.alpha': 'Alpha strike',
  'cmb.presetDesc.defensive': 'Point defence on incoming ordnance only, early countermeasures, radiators in, launchers hold.',
  'cmb.presetDesc.balanced': 'Point defence first, then close-in ships; guns on the locked target; radiators as needed.',
  'cmb.presetDesc.alpha': 'Everything at the target: PDCs join anti-ship fire, launchers ripple, radiators out.',
  'cmb.presetSet': 'Fire control: {name}',
  'cmb.sum.ammo': 'AMMO {rounds}/{max}', 'cmb.sum.ammoInf': 'AMMO ∞', 'cmb.sum.power': 'PWR {pct}%', 'cmb.sum.title': 'Rounds left across your guns and launchers, and the energy that powers lasers and shields',
  'hud.bar.shield': 'SHLD', 'hud.bar.hull': 'HULL', 'hud.bar.energy': 'PWR', 'hud.bar.fuel': 'FUEL', 'hud.bar.deltav': 'DV',
  'hud.key': 'SHLD shield · HULL armour · PWR weapon energy · FUEL jump fuel · DV thruster fuel. Tap the bars to see this again.',
  'hud.untarget': 'Clear target', 'hud.untargeted': 'Target cleared',
  'out.slotsHelp': 'Each module fits only a slot of its own type, and each ship has a fixed number of each (the W/T/D/C/U counts above). Removing a module moves it to storage at this station (see the Storage tab), where you can refit it or sell it for 60% of its price. Power use is capped by your generators.',
  'out.slotHelp.W': 'Weapon slots hold fixed guns and launchers. They fire along the nose, so you aim by turning the ship.',
  'out.slotHelp.T': 'Turret slots hold swivelling guns and point defence. They track the target without you turning.',
  'out.slotHelp.D': 'Defence slots hold shields, armour, point defence and stealth gear.',
  'out.slotHelp.C': 'Core slots hold the ship\'s engines, power generators and capacitors, fuel tanks and jump drives.',
  'out.slotHelp.U': 'Utility slots hold cargo, cabins, scanners, scoops, tractors and mining or salvage tools.',
  'cmb.status': 'STATUS', 'cmb.statusHide': 'HIDE',
  'cmb.lock': 'LOCK WARNING', 'cmb.lockTti': 'LOCK WARNING · impact {tti}', 'cmb.incoming': 'INCOMING · impact {tti}',
  'cmb.self': 'Own ship', 'cmb.target': 'Target', 'cmb.mounts': 'Weapons',
  'cmb.armour': 'Armour', 'cmb.facing.fore': 'F', 'cmb.facing.port': 'P', 'cmb.facing.aft': 'A', 'cmb.facing.starboard': 'S',
  'cmb.facingFull.fore': 'Fore', 'cmb.facingFull.port': 'Port', 'cmb.facingFull.aft': 'Aft', 'cmb.facingFull.starboard': 'Starboard',
  'cmb.structure': 'STR', 'cmb.heat': 'HEAT', 'cmb.fatigue': 'G', 'cmb.radiators': 'Radiators {state}', 'cmb.out': 'out', 'cmb.in': 'in',
  'cmb.flag.blackout': 'BLACKOUT', 'cmb.flag.crippled': 'CRIPPLED', 'cmb.flag.mobilityKill': 'MOBILITY KILL', 'cmb.flag.firepowerKill': 'FIREPOWER KILL',
  'cmb.components': 'Damaged: {list}', 'cmb.componentsOk': 'Components nominal',
  'cmb.zone.drive': 'drive', 'cmb.zone.reactor': 'reactor', 'cmb.zone.magazine': 'magazine', 'cmb.zone.bridge': 'bridge',
  'cmb.zone.hardpoint': 'hardpoint', 'cmb.zone.crew': 'crew', 'cmb.zone.cargo': 'cargo', 'cmb.zone.radiator': 'radiator',
  'cmb.cm': 'CM chaff {chaff} · flare {flare} · decoy {decoy}',
  'cmb.mount.ready': 'READY', 'cmb.mount.busy': 'CYCLING', 'cmb.mount.empty': 'EMPTY', 'cmb.mount.hot': 'OVERHEAT',
  'cmb.ammoSwap': 'Loading {ammo} on {mount}', 'cmb.ammoRefused': 'Cannot load that ammunition', 'cmb.ammoOnly': 'No other ammunition fits {mount}',
  'cmb.ammoTitle': 'Tap to load the next ammunition type on {mount}',
  'cmb.track.missile': 'MSL', 'cmb.track.torpedo': 'TORP', 'cmb.track.rocket': 'RKT', 'cmb.track.slug': 'SLUG',
  'cmb.ring.pd': 'Point-defence envelope', 'cmb.ring.gun': 'Gun envelope', 'cmb.ring.missile': 'Missile envelope', 'cmb.ring.threat': 'Hostile reach',
  'hud.menu': 'Menu', 'hud.controls': 'Controls: close the panel and show the flight buttons', 'hud.shake': 'SHAKE', 'hud.damageNumbers': 'DMG#', 'hud.shakeOn': 'Screen shake on', 'hud.shakeOff': 'Screen shake off', 'hud.dmgOn': 'Damage numbers on', 'hud.dmgOff': 'Damage numbers off', 'hud.incoming': 'Incoming missile',
  'interior.enter': 'INSIDE', 'interior.exit': 'LEAVE', 'interior.hint': 'Left side: move · right side: look · WASD, Q/E or Space/C in zero-g, Esc to leave', 'interior.sealed': '{room}: sealed. This section is still under construction.', 'interior.restricted': '{room}: restricted. {faction} only lets in pilots with standing {need} or better. Yours is {have}.',
  'interior.notDocked': 'Not docked here: no counter to open.', 'interior.use': 'Open: {what}', 'interior.pickTitle': 'Go inside', 'interior.pickShip': 'Your ship', 'interior.pickCancel': 'Cancel', 'interior.zerog': 'Zero-g', 'interior.gravity': 'Docked',
  'interior.hintFirst': 'Left: move · right: look · aim the dot, tap the button · WASD, mouse, F use, Esc leave',
  'interior.hintFloat': 'Left: move · right: look · ▲▼ rise/sink, ⟲⟳ roll · Space/C, Q/E roll, Esc leave',
  'interior.rise': 'Rise', 'interior.sink': 'Sink', 'interior.rollLeft': 'Roll left', 'interior.rollRight': 'Roll right',
  'interior.up': '{kind} up', 'interior.down': '{kind} down', 'interior.ladder': 'Ladder', 'interior.lift': 'Lift',
  'interior.toStation': 'Airlock: into {name}', 'interior.toShip': 'Airlock: back to your ship',
  'interior.viewLabel': 'Interior view', 'interior.viewFirst': 'First person', 'interior.viewThird': 'Third person',
  'hud.face': 'FACE', 'hud.faceOn': 'Face target: the nose follows the lead point', 'hud.faceOff': 'Face target off', 'hud.frame': 'FRAME', 'hud.frameOn': 'Combat framing on', 'hud.frameOff': 'Combat framing off', 'hud.zoomIn': 'Zoom in', 'hud.zoomOut': 'Zoom out',
  'hud.reticle': 'Ship ring: chevron = nose, circle = where you are drifting, cross = reverse drift, wedge = where guns can follow',
  // in-flight menu
  'menu.tab.ship': 'Ship', 'menu.tab.cargo': 'Cargo', 'menu.tab.missions': 'Contracts', 'menu.tab.factions': 'Standing', 'menu.tab.log': 'Log', 'menu.tab.game': 'Game',
  'menu.resume': 'Resume',
  'menu.save': 'Save game', 'menu.saved': 'Game saved.',
  'menu.saveManual': 'Save to manual slot', 'menu.savedManual': 'Saved to the manual slot.', 'menu.saveManualFailed': 'Could not write the manual slot.',
  'menu.loadManual': 'Load manual slot', 'menu.loadManualConfirm': 'Load the manual slot? Progress since you saved it is lost.', 'menu.manualEmpty': 'The manual slot is empty or damaged.',
  'menu.quit': 'Quit to title',
  'menu.autosaveNote': 'The game saves automatically when you land, dock, launch and jump, keeping the last three autosaves plus one manual slot.',
  'menu.transfer': 'Move your save to another device',
  'menu.export': 'Export save code', 'menu.exportNote': 'Copy this code and keep it somewhere safe.', 'menu.copy': 'Copy',
  'menu.import': 'Import save code', 'menu.importPlaceholder': 'Paste a save code here', 'menu.importConfirm': "Replace your current game with {name}'s save?",
  'menu.savingUnavailable': 'Saving is not available.',
  // site screens
  'site.tab.overview': 'Overview', 'site.tab.services': 'Services', 'site.tab.market': 'Market', 'site.tab.outfit': 'Outfitter',
  'site.tab.shipyard': 'Shipyard', 'site.tab.storage': 'Storage', 'site.tab.base': 'Holding', 'site.tab.crew': 'Crew', 'site.tab.missions': 'Missions', 'site.tab.bar': 'Cantina', 'site.tab.explore': 'Expedition',
  'site.depart': 'Depart', 'site.enter': 'Enter station',
  'site.kind.city': 'Port city', 'site.kind.colony': 'Colony', 'site.kind.outpost': 'Outpost', 'site.kind.dig': 'Mining camp', 'site.kind.ruins': 'Precursor ruins', 'site.kind.wild': 'Unclaimed ground', 'site.kind.station': 'Station',
  'svc.market': 'Market', 'svc.outfit': 'Outfitter', 'svc.shipyard': 'Shipyard', 'svc.missions': 'Missions', 'svc.repair': 'Repairs', 'svc.fuel': 'Fuel', 'svc.bar': 'Cantina',
  'svc.carto': 'Cartographers', 'svc.refine': 'Refinery', 'svc.black': 'Black market', 'svc.explore': 'Expedition', 'svc.drill': 'Dig site',
  // trade
  'trade.holdFull': 'Your hold is full.', 'trade.cannotAfford': 'You cannot afford that.', 'trade.refineFee': 'You cannot cover the refining fee.',
  'trade.dataSold': 'The guild pays {amount} for your records.',
  // game start
  'start.welcome': 'Welcome, {name}. You own a Skiff and 6,000 credits.',
  'start.dockHint': 'Fly to the station ahead and press DOCK to find work.',
  'start.arrived': 'Arrived in {system}',
  'start.awayReturn': 'Welcome back. {days} galaxy days passed while you were away ({time}). Your crew were on leave and no one touched your ships.',
  'start.saveRestored': 'A damaged save was set aside and an earlier one restored.',
  // tutorial (design 7.1): every instruction is one sentence
  'tut.skip': 'Skip tutorial', 'tut.mentor': 'Mentor', 'tut.coach': 'Tutorial',
  'tut.step.steer': 'Turn the ship: drag on the left side of the screen, or use the arrow keys.',
  'tut.step.thrust': 'Assist is off for this lesson (ASSIST toggles it): hold thrust to build speed.',
  'tut.step.drift': 'Now let go of thrust: with no drag in space and assist off, the ship keeps drifting.',
  'tut.step.fire': 'Raiders ahead: hold FIRE, aiming the nose ring at the pip.',
  'tut.step.pd': 'Missile inbound: point defence shoots it down for you, but only so many at once.',
  'tut.step.escape': 'More raiders are inbound, so jump out now.',
  'tut.step.dock': 'Fly to the station ahead and press DOCK.',
  'tut.step.buy': 'Open the Market tab and buy a tonne of anything.',
  'tut.step.sell': 'Sell it again: prices differ at every station, and the arrows show where it pays.',
  'tut.step.contract': 'Open the Missions tab and accept the parcel delivery.',
  'tut.step.map': 'Depart, then open MAP from the menu button to plan your route.',
  'tut.step.jump': 'Plot the route, fly clear of the star and jump: each jump burns fuel.',
  'tut.step.deliver': 'Dock at the destination to hand over the parcel.',
  'tut.step.branch': 'Pick one of three introductory contracts; the others stay available.',
  'tut.hello': 'Welcome to {system}, {pilot}: I am {name}, and I will show you the ropes.',
  'tut.assistOn': 'Flight assist is back on: it brakes the ship when you let go.',
  'tut.driven': 'The station guns drive the raiders off.',
  'tut.jumpNow': 'Emergency jump engaged.',
  'tut.done': 'The sandbox is yours: trade, mine, hunt or explore.',
  'tut.skipped': 'Tutorial skipped. Tips are in the menu under Game.',
  'tut.branch.title': 'Three jobs from {name}',
  'tut.accept': 'Accept',
  'tut.loanNote': 'You fly a borrowed Pickaxe for this job; your own ship waits at the station.',
  'tut.loanBlock': 'Sell some cargo first: the Pickaxe cannot take your current load.',
  'tut.loanReturned': 'You hand the Pickaxe back and take your own ship.',
  'tut.introBoard': 'Introductory contracts',
  'tut.first.title': 'Parcel to {dest}', 'tut.first.desc': 'Carry two tonnes of medicine to {dest}.',
  'tut.mine.title': 'Mining job (Pickaxe loaner)', 'tut.mine.desc': 'Mine 6 t of ferrous ore in a loaned Pickaxe and bring it to {site}.',
  'tut.bounty.title': 'Small bounty: {name}', 'tut.bounty.desc': 'Destroy the raider {name} in {system}.',
  'tut.survey.title': 'Survey {body}', 'tut.survey.desc': 'Orbit {body} in {system} and run a full scan.',
  'tips.label': 'Tips', 'tips.on': 'Tips on', 'tips.off': 'Tips off',
  'tip.gas': 'Gas giants hold free fuel: fit a scoop and skim the atmosphere.',
  'tip.derelict': 'Derelicts hide salvage, but boarding one can bite back.',
  'tip.customs': 'Customs scans your hold when you land, and contraband is seized and fined.',
  'tip.asteroids': 'Lock a rock, mine it with a mining laser and sweep up the ore with a tractor beam.',
  'tip.ruins': 'Ruins reward patient crews: each expedition goes a level deeper.',
  // market (design 6.3)
  'mkt.buy': 'Buy', 'mkt.sell': 'Sell', 'mkt.sellAll': 'Sell all', 'mkt.noBuyer': 'No buyer here', 'mkt.low': 'low', 'mkt.high': 'high', 'mkt.illegal': 'illegal', 'mkt.hold': 'hold {n} t',
  'mkt.hint': 'Tap Buy or Sell for one tonne; press and hold for the most you can.',
  'mkt.lastStop': 'Arrows compare with {site}, your last stop.',
  'mkt.vsLast': 'vs {site}', 'mkt.vsAvg': 'vs galaxy average', 'mkt.avgLocked': 'The Trade III perk shows the galaxy average price.',
  'mkt.paid': 'You bought at {price} cr', 'mkt.sellsFor': 'sells here for {price} cr', 'mkt.perTonne': 'per t', 'mkt.profit': 'Profit or loss per tonne against what you paid',
  'mkt.empty': 'Nothing is traded here.', 'mkt.econNote': '"low" marks what this economy exports cheaply and "high" what it pays extra for.',
  // outfitter (design 6.3)
  'out.power': 'Power {used} of {total} used, {free} spare', 'out.hint': 'Tap a slot on the diagram to list what fits it. Green and red chips show what a change does to your ship.',
  'out.installed': 'Installed', 'out.forSale': 'For sale', 'out.sell': 'Sell', 'out.store': 'Store', 'out.buyStore': 'Buy to storage', 'out.empty': 'Empty.', 'out.none': 'Nothing in this category at this tech level.',
  // shipyard (design 6.3)
  'yard.buyPark': 'Buy and park', 'yard.intro': 'Your {ship} and its fittings trade in for {value}. New ships come with a standard fit; hull damage and fuel level carry over. Or buy and park a hull at full price to keep your current ship.',
  'yard.preview': 'Preview', 'yard.previewing': 'Shown', 'yard.price': 'Ship and standard fit', 'yard.tradeIn': 'Trade-in: your {ship} and fittings',
  'yard.youPay': 'You pay', 'yard.youReceive': 'You receive', 'yard.yours': 'Yours', 'yard.note': 'Stats are for the standard fit, with your cargo not counted.',
  'yard.turntableLabel': 'A {name} turning on a turntable', 'yard.no3d': '3D preview is not available on this device.', 'yard.none': 'No ships for sale here.',
  'yard.classFacts': '{cls} class · about {len} m · crew {crew}', 'yard.builtBy': 'Built by {maker} in the {language} manner',
  // rank, perks, reputation (design 9)
  'rank.title': 'Pilot rank {n} of {max}', 'rank.xp': '{xp} / {next} XP', 'rank.max': 'Maximum rank', 'rank.titles': 'Titles',
  'rep.discount': 'Prices {pct}% lower', 'rep.markup': 'Prices {pct}% higher', 'rep.listPrice': 'List prices', 'rep.modules': 'Faction modules', 'rep.hulls': 'Faction hulls up to class {n}',
  'rep.missions': 'Faction contracts', 'rep.elite': 'Elite contracts', 'rep.title': 'Title: {title}', 'rep.next': 'At {tier} ({at})',
  'menu.tab.skills': 'Skills', 'menu.tab.assets': 'Assets', 'menu.tab.jobs': 'Jobs', 'jobs.ready': '{n} ready', 'jobs.done': '{n} job(s) finished: collect them in the Jobs tab',
  // galaxy map and route autopilot (design 6.3)
  'route.none': 'No route plotted.', 'route.plotting': 'Plotting course…', 'route.noFuel': 'Not enough fuel for the next jump.', 'route.done': 'Route complete.', 'route.off': 'Autopilot off.',
  'route.hostile': 'Hostile contact: the jump drive cannot spool.', 'route.jumpPoint': 'Jump point: {system}', 'route.engaged': 'Autopilot engaged.',
  'map.interstellar': 'Interstellar', 'map.dist': '{ly} ly from here', 'map.dark': 'Dark system: no Antecedent gates reach it. Arrive by the interstellar drive or a long haul, or build a gate pair of your own.', 'map.title': 'Galaxy map', 'map.hint': 'Drag to pan, pinch or scroll to zoom, tap a system to plan a route.', 'map.here': 'You are here', 'map.unexplored': 'Unexplored',
  'map.plot': 'Plot route', 'map.routeSet': 'Route set', 'map.autopilot': 'Autopilot', 'map.fuel': 'Fuel {need} needed, you have {have}', 'map.short': 'Short by {n} fuel: refuel before you go.',
  'map.chain': 'Jump chain', 'map.leg': '{from} to {to}: fuel {fuel}, {left} left', 'map.range': 'Range', 'map.trade': 'Trade', 'map.territory': 'Territory',
  'map.bestTrade': 'Best trade from here: {good} to {dest}, about {gain} cr per tonne', 'map.noTrade': 'No profitable run in range.', 'map.rangeNote': 'Lit systems are in fuel range.',
  // story: dialogue, campaign board, codex, rival hails (ISL-56)
  'story.brief': 'Briefing', 'story.debrief': 'Debrief', 'story.act': 'Act {act}', 'story.actNow': 'Act {act}', 'story.narrator': 'Narration',
  'story.unavailable': 'Not available', 'story.notYet': 'Not available yet', 'story.needRank': 'Requires pilot rank {n}', 'story.needRep': 'Requires {faction} standing {n}', 'story.needRepBelow': 'Requires {faction} standing below {n}', 'story.needCredits': 'Requires {n} cr', 'story.leave': 'Leave conversation', 'story.continue': 'Continue', 'story.noTalk': 'The conversation has ended.',
  'story.accepted': 'Mission accepted', 'story.complete': 'Mission complete', 'story.objective': 'Objective', 'story.noReward': 'No further reward.',
  'story.credits': '{n} cr', 'story.rep': '{faction} standing {n}', 'story.xp': '{n} experience', 'story.codexNew': 'Codex entry unlocked: {title}',
  'story.patron': 'Patron: {faction}', 'story.actAdvance': 'Act {act} begins', 'story.ending': 'Ending reached: {ending}',
  'story.board': 'Campaign', 'story.talk': 'Talk', 'story.reportIn': 'Report in', 'story.abandon': 'Abandon', 'story.active': 'In progress', 'story.ready': 'Ready to report', 'story.missing': 'Still to do',
  'story.objMet': 'Objective complete: report in.', 'story.campaign': 'Campaign', 'story.noActive': 'No campaign mission under way.',
  'story.confirmAbandon': 'Abandon this mission? It can be offered again later.', 'story.cannotTalk': 'They have nothing for you right now.',
  'menu.tab.codex': 'Codex',
  'menu.tab.frontier': 'Frontier',
  'codex.title': 'Codex', 'codex.count': '{n} of {total} entries', 'codex.new': 'New', 'codex.newN': '{n} new', 'codex.locked': 'Locked entry',
  'codex.lockedHint': 'Keep exploring to unlock it.',
  'codex.cat.faction': 'Factions', 'codex.cat.place': 'Places', 'codex.cat.star': 'Stars', 'codex.cat.commodity': 'Commodities',
  'codex.cat.maker': 'Makers', 'codex.cat.precursor': 'Precursors', 'codex.cat.character': 'People',
  'hail.title': 'Incoming hail', 'hail.hostile': 'They are closing to attack.', 'hail.friendly': 'They mean you no harm.',
  'hail.beaten': 'Their ship is crippled and breaking off.', 'hail.fight': 'Stand and fight', 'hail.wave': 'Wave back',
  'hail.spare': 'Let them go', 'hail.press': 'Press the attack', 'hail.spared': 'You let them go.',
  // boarding (ISL-59, design 8.2)
  'board.title': 'Boarding the {ship}', 'board.piracy': 'Piracy', 'board.odds': '{p}%', 'board.force': 'Boarding party {s} against about {d} defenders',
  'board.done': 'Return to flight', 'board.nothing': 'Nothing gained.', 'board.credits': '{cr} credits', 'board.cargo': '{n} t {name}',
  'board.prize': '{pilot} flies the {ship} in your fleet', 'board.prisoners': '{n} prisoners taken', 'board.freed': '{n} captives freed',
  'board.rep': '{faction} standing {v}', 'board.lost': '{n} of the boarding party lost', 'board.hull': '{p}% hull lost in the fighting', 'board.hullHit': 'Hull damaged in the boarding: -{p}%',
  // quality
  'hudLayout.reset': 'Reset HUD layout', 'hudLayout.label': 'HUD windows', 'hudLayout.done': 'HUD layout reset: windows are back in their default places.',
  'quality.label': 'Graphics quality', 'quality.low': 'Low', 'quality.medium': 'Medium', 'quality.high': 'High',
});
