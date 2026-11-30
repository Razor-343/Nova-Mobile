// The real distance scale (Addendum C2, ISL-63). One game unit is a fixed real length everywhere: DIST_SCALE (content/scale.ts)
// says 1 gu = 20 m, so a kilometre is 50 gu and an AU is about 7.5e9 gu. Readouts show km, AU and light-minutes.
// Bodies are drawn larger than true size at range (drawScale) and the HUD says so. Notes: docs/research/astro-scale.md.
import { DIST_SCALE } from '../../content/scale';
import { ASTRO, PHYS } from '../../content/data/astro';

/** Kilometres per game unit. */
export const KM_PER_GU = 1 / (DIST_SCALE * 1000);
export const kmToGu = (km: number) => km / KM_PER_GU;
export const guToKm = (gu: number) => gu * KM_PER_GU;
export const auToGu = (au: number) => kmToGu(au * PHYS.AU_KM);
export const guToAu = (gu: number) => guToKm(gu) / PHYS.AU_KM;
export const kmToLightMin = (km: number) => km / (PHYS.C_KMS * 60);
export const kmToLy = (km: number) => km / PHYS.LY_KM;

const group = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const sig = (n: number, d = 3) => n >= 100 ? group(n) : Number(n.toPrecision(d)).toString();

/** A distance readout: the main figure in the most readable unit, plus AU and light-time once they mean something. */
export interface Readout { main: string; au: string; light: string }
export function distanceReadout(km: number): Readout {
  const au = km / PHYS.AU_KM, ly = kmToLy(km), lmin = kmToLightMin(km);
  const main = km < 10 ? `${sig(km, 2)} km` : km < 1e6 ? `${group(km)} km` : km < 1e9 ? `${sig(km / 1e6)}M km` : ly < 0.1 ? `${sig(au)} AU` : `${sig(ly)} ly`;
  const auS = au < 0.001 ? '' : `${sig(au)} AU`;
  const light = lmin < 1 ? `${sig(lmin * 60)} light-s` : lmin < 600 ? `${sig(lmin)} light-min` : ly < 0.1 ? `${sig(lmin / 60)} light-h` : `${sig(ly)} ly`;
  return { main, au: auS, light };
}
/** One-line form for lists: "2.53 AU · 21.0 light-min". */
export function formatDistance(km: number): string {
  const r = distanceReadout(km);
  return [r.main, r.au && r.au !== r.main ? r.au : '', r.light].filter(Boolean).join(' · ');
}
/** HUD form: kilometres alone at combat and docking range (under 100,000 km), the full readout beyond. */
export function hudDistance(km: number): string { return km < 1e5 ? distanceReadout(km).main : formatDistance(km); }
/** Speed readout in km/s, or as a multiple of light speed in cruise. */
export function formatSpeed(kms: number): string {
  return kms < PHYS.C_KMS * 0.5 ? `${sig(kms)} km/s` : `${sig(kms / PHYS.C_KMS)} c`;
}

/**
 * How much larger than true size to draw a body of radius radiusKm seen from distKm through a view of fovRad spanning
 * viewPx pixels, so it covers at least ASTRO.minBodyPx. 1 means true scale; above 1 the HUD shows "not to scale".
 */
export function drawScale(radiusKm: number, distKm: number, fovRad: number, viewPx: number): number {
  if (distKm <= radiusKm) return 1;
  const px = 2 * Math.atan(radiusKm / distKm) / fovRad * viewPx;
  return px >= ASTRO.minBodyPx ? 1 : ASTRO.minBodyPx / Math.max(px, 1e-9);
}
