// Procedural contact portrait: an original flat-style SVG head-and-shoulders built from a seed (no image assets).
import { RNG, hex } from '../../core/util';

const SKIN = ['#f1c9a5', '#e0a97d', '#c68863', '#a96b4a', '#7d4a33', '#5a3524'];
const HAIR = ['#1c1a1f', '#3b2a1e', '#6b4a2b', '#b9884a', '#c9c9d4', '#7a2a2a', '#2f4f6f'];

/** SVG markup for a portrait, 96x96 viewBox. `accent` is the contact's faction colour (collar and backdrop). */
export function portraitSvg(seed: number, accent = 0x40e0ff): string {
  const r = new RNG(seed ^ 0x51ed270b); const skin = r.pick(SKIN), hair = r.pick(HAIR), ac = hex(accent);
  const style = r.int(0, 3), jaw = r.range(21, 26), eye = r.range(33, 36), glasses = r.chance(0.35), brow = r.range(-1, 1.5);
  const hairBack = style === 1 ? `<path d="M22 50c-4-30 8-38 26-38s30 8 26 38c-2-12-10-20-26-20S24 38 22 50z" fill="${hair}"/><path d="M20 52c0 14 6 22 10 24l-2-26z M76 52c0 14-6 22-10 24l2-26z" fill="${hair}"/>` : '';
  const hairTop = [
    `<path d="M24 44c-2-22 10-30 24-30s26 8 24 30c-4-10-12-14-24-14s-20 4-24 14z" fill="${hair}"/>`,
    `<path d="M24 46c0-24 10-32 24-32s24 8 24 32c-4-14-10-18-24-18S28 32 24 46z" fill="${hair}"/>`,
    `<path d="M25 40c2-18 12-24 23-24s21 6 23 24c-8-8-14-8-23-8s-15 0-23 8z" fill="${hair}"/>`,
    `<path d="M26 38c4-16 12-20 22-20s18 4 22 20c-6-5-12-10-22-10s-16 5-22 10z" fill="${hair}"/><rect x="26" y="34" width="44" height="4" rx="2" fill="${hair}"/>`,
  ][style];
  return `<svg class="portrait" viewBox="0 0 96 96" role="img" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="pg${seed}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ac}" stop-opacity=".45"/><stop offset="1" stop-color="#0b1220"/></linearGradient></defs>
    <rect width="96" height="96" rx="12" fill="url(#pg${seed})"/>${hairBack}
    <path d="M10 96c2-18 16-26 38-26s36 8 38 26z" fill="#18233a" stroke="${ac}" stroke-width="2"/><path d="M38 70l10 12 10-12z" fill="${ac}" opacity=".85"/>
    <rect x="42" y="58" width="12" height="14" rx="4" fill="${skin}"/>
    <ellipse cx="48" cy="42" rx="${jaw}" ry="${jaw + 4}" fill="${skin}"/>${hairTop}
    <circle cx="39" cy="${eye + 6}" r="2.3" fill="#10131a"/><circle cx="57" cy="${eye + 6}" r="2.3" fill="#10131a"/>
    <path d="M34 ${eye + 1 - brow}l9 ${brow * 0.6}M62 ${eye + 1 - brow}l-9 ${brow * 0.6}" stroke="${hair}" stroke-width="2" stroke-linecap="round"/>
    <path d="M42 54q6 ${r.range(2, 5)} 12 0" stroke="#7a3b30" stroke-width="2" fill="none" stroke-linecap="round"/>
    ${glasses ? '<rect x="32" y="' + (eye + 2) + '" width="13" height="9" rx="3" fill="none" stroke="#cfe3ff" stroke-width="1.4"/><rect x="51" y="' + (eye + 2) + '" width="13" height="9" rx="3" fill="none" stroke="#cfe3ff" stroke-width="1.4"/><path d="M45 ' + (eye + 6) + 'h6" stroke="#cfe3ff" stroke-width="1.4"/>' : ''}
  </svg>`;
}
