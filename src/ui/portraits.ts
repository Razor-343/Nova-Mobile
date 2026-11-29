// Procedural pilot portraits (no downloaded art, ASSETS.md): a flat-shaded head, hair and visor drawn as inline SVG from an
// index and a seed, so the same pilot always looks the same. Markup is built from numbers and palette constants only.
import { PORTRAITS } from '../sim/game/fleet';

const SKIN = ['#f1c9a5', '#d9a577', '#b97c52', '#8a5a3b', '#5e3b26', '#e6b8a2'];
const HAIR = ['#1b1b22', '#3a2a1c', '#7a4a22', '#c9a35a', '#a8a8b8', '#a02c2c', '#2c5a8a', '#4a2c6a'];
const SUIT = ['#3b6fb6', '#b64a3b', '#3ba078', '#c9a03b', '#7a5ab6', '#4a8aa0'];

/** Square SVG portrait of pilot `index` (taken modulo PORTRAITS) in `size` px. */
export function portraitSvg(index: number, size = 56): string {
  const i = ((index % PORTRAITS) + PORTRAITS) % PORTRAITS;
  const skin = SKIN[i % SKIN.length], hair = HAIR[(i * 5 + 1) % HAIR.length], suit = SUIT[(i * 7 + 2) % SUIT.length];
  const style = i % 4; // hair: 0 cropped, 1 long, 2 bald with cap, 3 swept
  const hairPath = style === 0 ? '<path d="M18 26c0-12 8-18 14-18s14 6 14 18c-4-6-9-8-14-8s-10 2-14 8z" fill="' + hair + '"/>'
    : style === 1 ? '<path d="M16 34c-2-18 6-26 16-26s18 8 16 26c-2-8-4-12-6-14-6 2-14 2-20 0-2 2-4 6-6 14z" fill="' + hair + '"/>'
    : style === 2 ? '<path d="M17 24c1-10 8-15 15-15s14 5 15 15z" fill="' + hair + '" opacity=".9"/>'
    : '<path d="M17 28c-1-14 7-20 16-20 8 0 14 5 14 14-6-6-12-6-18-4-4 1-8 4-12 10z" fill="' + hair + '"/>';
  const visor = i % 3 === 0 ? '<rect x="20" y="27" width="24" height="6" rx="3" fill="#0b1a2c" opacity=".85"/><rect x="22" y="28" width="20" height="1.6" rx=".8" fill="#6fd8ff" opacity=".8"/>'
    : '<circle cx="26" cy="30" r="1.8" fill="#14161c"/><circle cx="38" cy="30" r="1.8" fill="#14161c"/><path d="M28 39q4 2 8 0" stroke="#7a3f2c" stroke-width="1.4" fill="none" stroke-linecap="round"/>';
  return `<svg class="portrait" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-hidden="true">`
    + '<rect width="64" height="64" rx="8" fill="#0e1626"/>'
    + `<path d="M6 64c2-12 12-18 26-18s24 6 26 18z" fill="${suit}"/>`
    + `<rect x="27" y="40" width="10" height="9" rx="3" fill="${skin}"/>`
    + `<ellipse cx="32" cy="29" rx="13" ry="15" fill="${skin}"/>`
    + hairPath + visor + '</svg>';
}
