// ISL-63 AC9: physical relations against the figures in docs/research/astro-*.md.
import { describe, it, expect } from 'vitest';
import {
  binaryFraction, eccentricAnomaly, equilibriumTemp, frostLine, gravitationalEdge, habitableZone, heliopause, hillRadius, imfClassShares, imfMass,
  lagrange, lifetimeGyr, luminosity, orbitPos, pTypeLimit, periodDays, planetRadius, resonanceInner, resonanceOuter, rocheLimit, sTypeLimit,
  semiMajorAU, specClass, starColor, stellarRadius, surfaceGravity, teff, windMomentum,
} from '../../src/sim/game/astro';
import { PHYS } from '../../src/content/data/astro';

const near = (v: number, want: number, rel: number) => expect(Math.abs(v - want) / Math.abs(want)).toBeLessThan(rel);

describe('Kepler III', () => {
  it('Earth takes a year and Jupiter 11.86 years around the Sun', () => {
    near(periodDays(1, 1), 365.25, 0.001);
    near(periodDays(5.2026, 1) / 365.25, 11.86, 0.002);
  });
  it('the period scales as a^1.5 and M^-0.5, and inverts', () => {
    near(periodDays(4, 1) / periodDays(1, 1), 8, 1e-9);
    near(periodDays(1, 4) / periodDays(1, 1), 0.5, 1e-9);
    near(semiMajorAU(365.25, 1), 1, 0.001);
    near(semiMajorAU(periodDays(0.0115, 0.09), 0.09), 0.0115, 1e-9);   // TRAPPIST-1 b
  });
  it('orbit positions follow the ellipse and return after one period', () => {
    const P = 1000, [x0, y0] = orbitPos(2, 0.5, 0, 0, P, 0);
    near(Math.hypot(x0, y0), 1, 1e-9);                                       // periapsis a(1-e)
    const [xa, ya] = orbitPos(2, 0.5, 0, 0, P, P / 2); near(Math.hypot(xa, ya), 3, 1e-9);   // apoapsis a(1+e)
    const [x1, y1] = orbitPos(2, 0.5, 0, 0, P, P); expect(Math.hypot(x1 - x0, y1 - y0)).toBeLessThan(1e-9);
    for (const e of [0, 0.3, 0.9]) { const E = eccentricAnomaly(1.2, e); expect(Math.abs(E - e * Math.sin(E) - 1.2)).toBeLessThan(1e-10); }
  });
});

describe('frost line, habitable zone, temperature', () => {
  it('frost line is 2.7 AU for the Sun and scales with sqrt(L)', () => {
    near(frostLine(1), 2.7, 1e-9); near(frostLine(4), 5.4, 1e-9); near(frostLine(0.01), 0.27, 1e-9);
  });
  it('habitable zone is 0.99-1.71 AU for the Sun (Kopparapu 2013) and scales with sqrt(L)', () => {
    const [i, o] = habitableZone(1); near(i, 0.993, 0.002); near(o, 1.705, 0.002);
    const [i2] = habitableZone(0.0016); near(i2, 0.993 * 0.04, 0.002);       // Proxima-like: HZ near 0.04 AU (Proxima b at 0.0485)
  });
  it('equilibrium temperature: 278.6 K at 1 AU, Venus-like 330 K at 0.72 AU', () => {
    near(equilibriumTemp(1, 1), 278.6, 1e-6); near(equilibriumTemp(1, 0.723), 327.6, 0.01);
  });
});

describe('stars', () => {
  it('mass-luminosity: Sun 1, Sirius-like 2 M_sun ~16, Proxima-like 0.12 M_sun ~0.002', () => {
    near(luminosity(1), 1, 1e-9); near(luminosity(2), 16, 0.05); near(luminosity(0.12), 0.0017, 0.15);
  });
  it('mass-luminosity pieces join within 4% at the breaks', () => {
    for (const m of [0.43, 2, 55]) near(luminosity(m * 0.9999), luminosity(m * 1.0001), 0.04);
  });
  it('radius, temperature and lifetime: the Sun is 1 R_sun, 5772 K, 10 Gyr; low-mass stars outlive the Universe', () => {
    near(stellarRadius(1), 1, 1e-9); near(teff(1, 1), 5772, 1e-9); near(lifetimeGyr(1), 10, 1e-9);
    expect(lifetimeGyr(0.1)).toBeGreaterThan(100); expect(lifetimeGyr(10)).toBeLessThan(0.05);
    expect(teff(luminosity(0.2), stellarRadius(0.2))).toBeLessThan(3500); expect(teff(luminosity(3), stellarRadius(3))).toBeGreaterThan(10000);
  });
  it('spectral classes by mass (Pecaut & Mamajek)', () => {
    expect(specClass(0.2)).toBe('M'); expect(specClass(0.7)).toBe('K'); expect(specClass(1)).toBe('G'); expect(specClass(1.3)).toBe('F');
    expect(specClass(2)).toBe('A'); expect(specClass(5)).toBe('B'); expect(specClass(30)).toBe('O');
  });
  it('colours: red dwarfs orange, the Sun near-white, hot stars blue', () => {
    const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
    const [r1, , b1] = rgb(starColor(3000)), [r2, g2, b2] = rgb(starColor(5772)), [r3, , b3] = rgb(starColor(30000));
    expect(r1 - b1).toBeGreaterThan(100); expect(Math.min(r2, g2, b2)).toBeGreaterThan(220); expect(b3).toBeGreaterThan(r3);
    expect(starColor(100)).toBe(starColor(2600)); expect(starColor(1e6)).toBe(starColor(40000));
  });
  it('the IMF sampler stays in range, is monotone in u, and makes M dwarfs the majority', () => {
    let last = 0;
    for (let i = 0; i <= 100; i++) { const m = imfMass(i / 100.0001); expect(m).toBeGreaterThanOrEqual(0.08); expect(m).toBeLessThanOrEqual(60); expect(m).toBeGreaterThanOrEqual(last); last = m; }
    const sh = imfClassShares();
    expect(sh.M).toBeGreaterThan(0.7); expect(sh.M + sh.K).toBeGreaterThan(0.85); expect(sh.O).toBeLessThan(0.005);
    expect(Object.values(sh).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    near(imfMass(0.5, 1, 1.0000001), 1, 1e-6);
  });
  it('binary fraction: 26% M, 44% Sun-like, 80% O (Duchene & Kraus 2013)', () => {
    expect(binaryFraction(0.2)).toBe(0.26); expect(binaryFraction(1)).toBe(0.44); expect(binaryFraction(30)).toBe(0.8);
  });
  it('Holman-Wiegert limits: alpha Cen AB ~2.8 AU, Kepler-16 ~0.64 AU', () => {
    near(sTypeLimit(23.4, 0.52, 0.45), 2.77, 0.02);
    near(pTypeLimit(0.224, 0.159, 0.226), 0.644, 0.02);
  });
});

describe('planets, moons, resonances', () => {
  it('Chen & Kipping mass-radius: Earth 1, Neptune ~4.3, Jupiter ~13.8; gravity M/R^2', () => {
    near(planetRadius(1), 1, 1e-9); near(planetRadius(17.1), 4.3, 0.03); near(planetRadius(317.8), 13.8, 0.03);
    near(surfaceGravity(1, 1), 1, 1e-9);
  });
  it('Hill radius: Earth ~1.5 million km, and the Moon sits inside the stable half', () => {
    const rH = hillRadius(PHYS.AU_KM, 0.0167, PHYS.EARTH_MASS_SUN, 1);
    near(rH, 1.47e6, 0.03); expect(384400 / rH).toBeLessThan(0.49);
  });
  it('Roche limit: 2.44 planet radii for equal densities; Saturn rings inside it for ice', () => {
    near(rocheLimit(1, 1, 1), 2.44, 1e-9); expect(rocheLimit(1, 0.69, 0.5)).toBeGreaterThan(2.27);
  });
  it('Kirkwood gaps and main belt edges with Jupiter at 5.2 AU; Kuiper belt edges with Neptune at 30.1 AU', () => {
    near(resonanceInner(5.2026, 3), 2.50, 0.01); near(resonanceInner(5.2026, 2.5), 2.82, 0.01); near(resonanceInner(5.2026, 2), 3.28, 0.01);
    near(resonanceInner(5.2026, 4), 2.06, 0.01);
    near(resonanceOuter(30.07, 1.5), 39.4, 0.01); near(resonanceOuter(30.07, 2), 47.7, 0.01);
  });
  it('Lagrange points: Sun-Earth L1/L2 ~1.5 million km from Earth, L4/L5 on the orbit', () => {
    const mu = PHYS.EARTH_MASS_SUN / (1 + PHYS.EARTH_MASS_SUN), L = lagrange(1, mu);
    near((1 - L.L1) * PHYS.AU_KM, 1.5e6, 0.02); near((L.L2 - 1) * PHYS.AU_KM, 1.5e6, 0.02); expect(L.L45).toBe(1); expect(L.L3).toBeGreaterThan(1);
  });
});

describe('boundaries', () => {
  it('heliopause is 120 AU for the Sun, smaller for red dwarfs, much larger for B stars, capped inside the gravitational edge', () => {
    near(heliopause(1, 1, 1), 120, 1e-9);
    near(heliopause(luminosity(0.3), stellarRadius(0.3), 0.3), 120 * stellarRadius(0.3), 1e-9);
    expect(heliopause(1000, 3, 5)).toBeGreaterThan(10000);
    expect(heliopause(1e6, 20, 50)).toBeLessThanOrEqual(0.5 * gravitationalEdge(50));
    expect(windMomentum(1, 1)).toBe(1);
  });
  it('gravitational edge is 100,000 AU (~1.6 ly) for the Sun and scales with M^(1/3)', () => {
    near(gravitationalEdge(1), 1e5, 1e-9); near(gravitationalEdge(8), 2e5, 1e-9);
    near(gravitationalEdge(1) * PHYS.AU_KM / PHYS.LY_KM, 1.58, 0.01);
  });
});
