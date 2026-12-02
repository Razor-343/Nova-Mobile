// Interior input: touch (left half = virtual joystick, right half = drag to look) and keyboard (WASD / arrows, Q E or Space / C to rise and sink, Esc to leave).
import type { InteriorView } from './view';

export interface Controls { dispose(): void; /** Let go of every held key and the stick (a panel opened over the interior). */ reset(): void; /** Keyboard events, forwarded by index.ts (which owns the first window listener so the flight keys never see them). */ key(e: KeyboardEvent, down: boolean): void; }

/** Release every held flight control. The interior swallows keyup, so a key held across entry or exit would otherwise stay latched in the flight input. */
export function releaseFlightInput(input: Record<string, unknown>): void {
  for (const k of Object.keys(input)) { if (k === 'face') continue; /* a toggle, not a held control */ if (typeof input[k] === 'boolean') input[k] = false; else if (typeof input[k] === 'number') input[k] = 0; }
}

export function attachControls(el: HTMLElement, view: InteriorView, onExit: () => void, onUse: () => void = () => { }): Controls {
  const keys = new Set<string>(); let stick: { id: number; x: number; y: number } | null = null, look: { id: number; x: number; y: number } | null = null; let sx = 0, sy = 0;
  const knob = el.querySelector<HTMLElement>('.i-knob'), base = el.querySelector<HTMLElement>('.i-stick');
  const apply = () => {
    const k = (a: string, b: string) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0);
    view.input.move = Math.max(-1, Math.min(1, k('w', 's') + k('arrowup', 'arrowdown') - sy));
    view.input.strafe = Math.max(-1, Math.min(1, k('d', 'a') + k('arrowright', 'arrowleft') + sx));
    view.input.rise = k(' ', 'c') + k('e', 'q');
  };
  const down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const left = e.clientX < innerWidth / 2;
    if (left && !stick) { stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; if (base) { base.style.left = `${e.clientX}px`; base.style.top = `${e.clientY}px`; base.classList.add('on'); } }
    else if (!left && !look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    else return;
    el.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (stick && e.pointerId === stick.id) {
      const R = 48, dx = e.clientX - stick.x, dy = e.clientY - stick.y, len = Math.hypot(dx, dy), k = len > R ? R / len : 1;
      sx = (dx * k) / R; sy = (dy * k) / R; if (knob) knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; apply();
    } else if (look && e.pointerId === look.id) {
      view.avatar.yaw += (e.clientX - look.x) * 0.006; view.pitch = Math.max(0.25, Math.min(1.3, view.pitch + (e.clientY - look.y) * 0.004)); look.x = e.clientX; look.y = e.clientY;
    }
  };
  const up = (e: PointerEvent) => {
    if (stick && e.pointerId === stick.id) { stick = null; sx = sy = 0; base?.classList.remove('on'); if (knob) knob.style.transform = ''; apply(); }
    if (look && e.pointerId === look.id) look = null;
  };
  const key = (e: KeyboardEvent, isDown: boolean) => {
    if (isDown && e.key === 'Escape') { onExit(); return; }
    if (isDown && !e.repeat && (e.key === 'f' || e.key === 'F' || e.key === 'Enter')) { onUse(); return; }
    if (isDown) { keys.add(e.key.toLowerCase()); if (e.key === ' ') e.preventDefault(); } else keys.delete(e.key.toLowerCase());
    apply();
  };
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  const reset = () => { keys.clear(); stick = look = null; sx = sy = 0; base?.classList.remove('on'); if (knob) knob.style.transform = ''; apply(); };
  return { key, reset, dispose() { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); view.input.move = view.input.strafe = view.input.rise = 0; } };
}
