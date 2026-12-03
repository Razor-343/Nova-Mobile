// Interior input: touch (left half = virtual joystick, right half = drag to look) and keyboard (WASD / arrows, Space / C to rise and sink, Esc to leave).
// First person (ISL-198): a mouse drags to look anywhere, and a click on the scene locks the pointer for free mouse look (Esc or the browser releases it).
// In zero-g first person Q / E roll; in third person they rise and sink as before. Touch players get hold buttons ([data-hold]) for rise, sink and roll.
import type { InteriorView } from './view';

export interface Controls { dispose(): void; /** Let go of every held key and the stick (a panel opened over the interior). */ reset(): void; /** Keyboard events, forwarded by index.ts (which owns the first window listener so the flight keys never see them). */ key(e: KeyboardEvent, down: boolean): void; }

/** Release every held flight control. The interior swallows keyup, so a key held across entry or exit would otherwise stay latched in the flight input. */
export function releaseFlightInput(input: Record<string, unknown>): void {
  for (const k of Object.keys(input)) { if (k === 'face') continue; /* a toggle, not a held control */ if (typeof input[k] === 'boolean') input[k] = false; else if (typeof input[k] === 'number') input[k] = 0; }
}

export function attachControls(el: HTMLElement, view: InteriorView, onExit: () => void, onUse: () => void = () => { }): Controls {
  const keys = new Set<string>(), held = new Map<number, string>(); let stick: { id: number; x: number; y: number } | null = null, look: { id: number; x: number; y: number } | null = null; let sx = 0, sy = 0;
  const knob = el.querySelector<HTMLElement>('.i-knob'), base = el.querySelector<HTMLElement>('.i-stick');
  const rollKeys = view.firstPerson && view.zeroG;
  const apply = () => {
    const k = (a: string, b: string) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0);
    const hold = (what: string) => [...held.values()].reduce((n, v) => { const [w, s] = v.split(':'); return w === what ? n + Number(s) : n; }, 0);
    view.input.move = Math.max(-1, Math.min(1, k('w', 's') + k('arrowup', 'arrowdown') - sy));
    view.input.strafe = Math.max(-1, Math.min(1, k('d', 'a') + k('arrowright', 'arrowleft') + sx));
    view.input.rise = Math.max(-1, Math.min(1, k(' ', 'c') + (rollKeys ? 0 : k('e', 'q')) + hold('rise')));
    view.input.roll = Math.max(-1, Math.min(1, (rollKeys ? k('e', 'q') : 0) + hold('roll')));
  };
  const down = (e: PointerEvent) => {
    const t = e.target as HTMLElement, h = t.closest<HTMLElement>('[data-hold]');
    if (h) { held.set(e.pointerId, h.dataset.hold!); h.classList.add('on'); el.setPointerCapture(e.pointerId); apply(); return; }
    if (t.closest('button')) return;
    const mouse = e.pointerType === 'mouse', left = !mouse && e.clientX < innerWidth / 2;
    if (mouse && view.firstPerson && !document.pointerLockElement) el.requestPointerLock?.()?.catch?.(() => { }); // free mouse look; drag still works where lock is refused
    if (left && !stick) { stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; if (base) { base.style.left = `${e.clientX}px`; base.style.top = `${e.clientY}px`; base.classList.add('on'); } }
    else if (!left && !look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    else return;
    el.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (document.pointerLockElement === el && e.pointerType === 'mouse') { view.look(e.movementX, e.movementY); return; }
    if (stick && e.pointerId === stick.id) {
      const R = 48, dx = e.clientX - stick.x, dy = e.clientY - stick.y, len = Math.hypot(dx, dy), k = len > R ? R / len : 1;
      sx = (dx * k) / R; sy = (dy * k) / R; if (knob) knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; apply();
    } else if (look && e.pointerId === look.id) {
      view.look(e.clientX - look.x, e.clientY - look.y); look.x = e.clientX; look.y = e.clientY;
    }
  };
  const up = (e: PointerEvent) => {
    const h = held.get(e.pointerId); if (h !== undefined) { held.delete(e.pointerId); el.querySelectorAll(`[data-hold="${h}"]`).forEach(b => b.classList.remove('on')); apply(); }
    if (stick && e.pointerId === stick.id) { stick = null; sx = sy = 0; base?.classList.remove('on'); if (knob) knob.style.transform = ''; apply(); }
    if (look && e.pointerId === look.id) look = null;
  };
  const key = (e: KeyboardEvent, isDown: boolean) => {
    if (isDown && e.key === 'Escape') { if (document.pointerLockElement) { document.exitPointerLock(); return; } onExit(); return; }
    if (isDown && !e.repeat && (e.key === 'f' || e.key === 'F' || e.key === 'Enter')) { onUse(); return; }
    if (isDown) { keys.add(e.key.toLowerCase()); if (e.key === ' ') e.preventDefault(); } else keys.delete(e.key.toLowerCase());
    apply();
  };
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  const reset = () => { keys.clear(); held.clear(); el.querySelectorAll('[data-hold].on').forEach(b => b.classList.remove('on')); stick = look = null; sx = sy = 0; base?.classList.remove('on'); if (knob) knob.style.transform = ''; if (document.pointerLockElement === el) document.exitPointerLock(); apply(); };
  return { key, reset, dispose() { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (document.pointerLockElement === el) document.exitPointerLock(); view.input.move = view.input.strafe = view.input.rise = view.input.roll = 0; } };
}
