// Write-if-changed helpers for the HUD. Markup is built once; per update we only touch properties whose value changed,
// and never rebuild DOM from strings (ISL-18 rule).
const last = new WeakMap<Element, Record<string, string>>();
export function put(el: Element, key: string, v: string, write: () => void) {
  let m = last.get(el); if (!m) last.set(el, m = {});
  if (m[key] !== v) { m[key] = v; write(); }
}
export const txt = (el: Element, v: string) => put(el, 'text', v, () => { el.textContent = v; });
export const css = (el: HTMLElement, prop: 'color' | 'background' | 'width' | 'height' | 'display' | 'transform' | 'borderColor' | 'opacity', v: string) => put(el, prop, v, () => { el.style[prop] = v; });
export const attr = (el: Element, name: string, v: string) => put(el, 'a:' + name, v, () => el.setAttribute(name, v));
export const cls = (el: Element, name: string, on: boolean) => put(el, 'c:' + name, on ? '1' : '0', () => el.classList.toggle(name, on));

/** Create an element with a class and optional text; no innerHTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '', parent?: Element): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (className) e.className = className; if (text) e.textContent = text; parent?.appendChild(e); return e;
}
