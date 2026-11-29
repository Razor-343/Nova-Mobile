import { describe, it, expect, vi } from 'vitest';
import { EventBus, GameEvents } from '../src/core/events';

describe('EventBus', () => {
  it('delivers payloads in subscription order', () => {
    const b = new EventBus<GameEvents>(); const seen: string[] = [];
    b.on('docked', e => seen.push('a' + e.stationId)); b.on('docked', e => seen.push('b' + e.stationId));
    b.emit('docked', { stationId: 's1' });
    expect(seen).toEqual(['as1', 'bs1']);
  });
  it('unsubscribes via the returned function and via off', () => {
    const b = new EventBus<GameEvents>(); const f = vi.fn(), g = vi.fn();
    const un = b.on('creditsChanged', f); b.on('creditsChanged', g);
    un(); b.off('creditsChanged', g);
    b.emit('creditsChanged', { delta: 5 });
    expect(f).not.toHaveBeenCalled(); expect(g).not.toHaveBeenCalled();
    expect(b.listenerCount()).toBe(0);
  });
  it('once fires a single time and can be cancelled', () => {
    const b = new EventBus<GameEvents>(); const f = vi.fn(), g = vi.fn();
    b.once('jumpArrived', f); const off = b.once('jumpArrived', g); off();
    b.emit('jumpArrived', { systemId: 1 }); b.emit('jumpArrived', { systemId: 2 });
    expect(f).toHaveBeenCalledTimes(1); expect(f).toHaveBeenCalledWith({ systemId: 1 }); expect(g).not.toHaveBeenCalled();
  });
  it('a handler that unsubscribes itself or throws does not break the others', () => {
    const b = new EventBus<GameEvents>(); const err = vi.spyOn(console, 'error').mockImplementation(() => { });
    const f = vi.fn();
    const un = b.on('cargoChanged', () => { un(); throw new Error('x'); }); b.on('cargoChanged', f);
    b.emit('cargoChanged', {}); b.emit('cargoChanged', {});
    expect(f).toHaveBeenCalledTimes(2); expect(err).toHaveBeenCalledTimes(1); err.mockRestore();
  });
  it('emit with no listeners is a no-op', () => {
    expect(() => new EventBus<GameEvents>().emit('repChanged', { faction: 'x', delta: 1 })).not.toThrow();
  });
});
