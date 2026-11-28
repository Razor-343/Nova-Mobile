// Delegated button sounds: one capture-phase click listener, so UI code never has to call audio. It only emits the
// generic `uiSound` bus event; the director turns that into a sound.
import type { EventBus, GameEvents, UiSound } from '../core/events';

const SOUNDS: readonly UiSound[] = ['tap', 'back', 'buy', 'sell', 'bigProfit', 'error', 'accept', 'complete', 'rankUp', 'notify', 'mapOpen', 'mapClose'];
const BACK = /\b(back|close|cancel|leave|undock|dismiss|exit|x)\b/i;
const CLICKABLE = 'button, [role="button"], .btn, [data-act], [data-sfx]';

/** Which UI sound a clicked element asks for: an explicit data-sfx wins, then back-like labels, else a tap. null = silent. */
export function soundForElement(el: { getAttribute(n: string): string | null; textContent?: string | null; hasAttribute?(n: string): boolean; className?: unknown }): UiSound | null {
  const explicit = el.getAttribute('data-sfx');
  if (explicit === 'none') return null;
  if (explicit && (SOUNDS as readonly string[]).includes(explicit)) return explicit as UiSound;
  if (el.getAttribute('disabled') !== null || el.getAttribute('aria-disabled') === 'true') return 'error';
  const label = `${el.getAttribute('data-act') ?? ''} ${el.getAttribute('aria-label') ?? ''} ${(el.textContent ?? '').slice(0, 24)}`;
  return BACK.test(label) ? 'back' : 'tap';
}

export function attachUiSounds(doc: Pick<Document, 'addEventListener' | 'removeEventListener'>, bus: Pick<EventBus<GameEvents>, 'emit'>): () => void {
  const h = (ev: Event) => {
    const t = ev.target as Element | null; const el = t?.closest?.(CLICKABLE); if (!el) return;
    const s = soundForElement(el); if (s) bus.emit('uiSound', { sound: s });
  };
  doc.addEventListener('click', h, true);
  return () => doc.removeEventListener('click', h, true);
}
