// ISL-42: the music check against design 5.3: a separate docked theme per faction, the precursor ruins theme, the jump stinger.
import { describe, it, expect } from 'vitest';
import { FACTIONS } from '../src/content/tables';
import { stationTheme, scheduleBar, stemGains, chooseState, rootFor, FACTION_ROOT, isMinor } from '../src/audio/musicPlan';
import { attachDirector } from '../src/audio/director';
import { stationInfo } from '../src/audio';
import { MusicPlayer } from '../src/audio/music';
import { EventBus, type GameEvents } from '../src/core/events';
import { galaxy, allSites } from '../src/sim/game/galaxy';
import type { AudioEngine } from '../src/audio/engine';

describe('station themes (design 5.3: a separate docked theme per faction)', () => {
  it('every faction has its own key and every theme is distinct from every other', () => {
    for (const f of FACTIONS) expect(FACTION_ROOT[f.id], f.id).toBeDefined();
    const themes = FACTIONS.map(f => { const th = stationTheme(f.id); return `${th.root}|${th.minor}|${th.motif.join(',')}`; });
    expect(new Set(themes).size).toBe(FACTIONS.length);
    const roots = FACTIONS.map(f => rootFor(f.id)); expect(new Set(roots).size).toBe(roots.length);
  });
  it('the docked loop is the faction motif, so no two factions play the same bars', () => {
    const sig = (id: string) => JSON.stringify([0, 1, 2, 3].map(b => scheduleBar('docked', b, id)));
    const sigs = FACTIONS.map(f => sig(f.id)); expect(new Set(sigs).size).toBe(FACTIONS.length);
  });
  it('the mode follows the faction: Concord and the Free Holds are major, the Hegemony and the pirates minor', () => {
    expect(isMinor('concord')).toBe(false); expect(isMinor('freehold')).toBe(false); expect(isMinor('hegemony')).toBe(true); expect(isMinor('redwake')).toBe(true);
  });
  it('docked plays the station loop; precursor ruins add the eerie theme', () => {
    expect(stemGains('docked').docked).toBe(1); expect(stemGains('docked').eerie).toBe(0);
    const r = stemGains('docked', true); expect(r.eerie).toBe(1); expect(r.docked).toBeGreaterThan(0); expect(r.docked).toBeLessThan(1);
  });
});

describe('jump stinger', () => {
  it('jumping outranks everything else, then the key moves up a fifth on arrival', () => {
    expect(chooseState({ flight: null, docked: true, mapOpen: true, jumping: true })).toBe('jump');
    expect(rootFor('concord', 7) - rootFor('concord')).toBe(7);
  });
  it('the player follows jumpStart and jumpArrived without a running AudioContext', () => {
    const m = new MusicPlayer({ ctx: null, musicBus: null, now: 0 } as unknown as AudioEngine);
    m.onJumpStart(); expect(m.currentState).toBe('jump'); m.onJumpArrived(); expect(m.currentState).toBe('calm');
  });
});

describe('director picks the station theme from where you docked', () => {
  const engine = { setListener() { }, play: () => 1, setLoop() { }, stopLoop() { }, stopAllLoops() { } } as unknown as AudioEngine;
  it('passes the station faction and precursor flag to the music player', () => {
    const bus = new EventBus<GameEvents>(); const calls: unknown[][] = [];
    const music = { onDocked: (...a: unknown[]) => calls.push(a), onFlight() { }, onMap() { }, onJumpStart() { }, onJumpArrived() { } } as unknown as MusicPlayer;
    attachDirector(bus, { engine, music, station: id => (id === 'ruin' ? { faction: 'covenant', precursor: true } : { faction: 'hegemony', precursor: false }) });
    bus.emit('docked', { stationId: 'x' }); bus.emit('docked', { stationId: 'ruin' });
    expect(calls).toEqual([['hegemony', false], ['covenant', true]]);
  });
  it('survives a failing lookup and a director with no lookup at all', () => {
    const bus = new EventBus<GameEvents>(); const calls: unknown[][] = [];
    const music = { onDocked: (...a: unknown[]) => calls.push(a), onFlight() { } } as unknown as MusicPlayer;
    attachDirector(bus, { engine, music, station: () => { throw new Error('boom'); } }); bus.emit('docked', { stationId: 'x' });
    const bus2 = new EventBus<GameEvents>(); attachDirector(bus2, { engine, music }); bus2.emit('docked', { stationId: 'x' });
    expect(calls).toEqual([[undefined, false], [undefined, false]]);
  });
  it('resolves real sites: ruins are precursor, unclaimed ground plays independent, junk ids resolve to nothing', () => {
    const g = galaxy(); let ruin = '', wild = '', claimed = '';
    for (const s of g) for (const site of allSites(s.id)) { if (site.kind === 'ruins' && !ruin) ruin = site.id; if (site.faction === 'none' && !wild) wild = site.id; if (site.faction === 'concord' && !claimed) claimed = site.id; }
    expect(ruin).not.toBe(''); expect(stationInfo(ruin)!.precursor).toBe(true);
    expect(stationInfo(wild)!.faction).toBe('independent'); expect(stationInfo(claimed)).toEqual({ faction: 'concord', precursor: false });
    expect(stationInfo('nope')).toBeNull();
  });
});
