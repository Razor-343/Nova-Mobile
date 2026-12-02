// CLI: `npm run balance:careers [-- --sizes 180,600 --hours 12 --starts 2 --out docs/career-sim.md]` (ISL-153).
// Not type-checked by `tsc` (tsconfig excludes it: it uses node:fs and process, and the project installs no node types); the logic is in the files it imports.
// Plays every career at every galaxy size (or the sizes asked for), prints the report, and with --out writes it to a file.
// Report-only: the exit code is non-zero only when ENFORCE_BANDS is on and a configured band is missed (E12 turns that on).
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import './env';
import { setGalaxySize, isGalaxySize } from '../../src/sim/game/galaxyScale';
import { CAREER_SIM, CAREERS, ENFORCE_BANDS, REPORT_SIZES } from './config';
import { playCareer, sampleStarts, type CareerRun } from './careers';
import { summarise, markdown, bandMisses } from './report';

const arg = (name: string): string | undefined => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const sizes = (arg('sizes')?.split(',').map(Number) ?? [...REPORT_SIZES]).filter(isGalaxySize);
const hours = Number(arg('hours') ?? CAREER_SIM.hours); const starts = Number(arg('starts') ?? CAREER_SIM.starts);
const cfg = { ...CAREER_SIM, hours, starts };
const t0 = Date.now(); const runs: CareerRun[] = [];
for (const size of sizes) {
  setGalaxySize(size);
  const sys = sampleStarts(starts, size);
  for (const career of CAREERS) for (const start of sys) {
    const t = Date.now(); runs.push(playCareer(career, start, hours));
    process.stderr.write(`${size} ${career} start ${start}: ${((Date.now() - t) / 1000).toFixed(1)} s\n`);
  }
}
const rows = summarise(runs);
const rev = (() => { try { return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
const text = markdown(rows, { revision: rev, hours: cfg.hours, starts, seconds: (Date.now() - t0) / 1000 });
console.log(text);
const out = arg('out'); if (out) writeFileSync(out, text);
if (ENFORCE_BANDS && bandMisses(rows).length) process.exit(1);
