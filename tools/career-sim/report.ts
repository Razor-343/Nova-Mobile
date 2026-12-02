// Career bot report (ISL-153): income per game hour per career and stage, time to afford each ship class, outlier payouts, and the
// optional target-band check. Pure functions over CareerRun records; the CLI (run.ts) and the tests both call them.
import { SHIP } from '../../src/content/tables';
import { SIZE_CLASS_NAME } from '../../src/content/schema';
import { CAREER_SIM, CAREERS, STAGES, TARGET_BANDS, type Career, type Stage } from './config';
import type { CareerRun } from './careers';

/** Net worth gained by hour `h`, interpolated between the 0.25 h samples (wealth is net worth minus the starting worth). */
export function wealthAtHour(run: CareerRun, h: number): number {
  const s = run.samples; if (!s.length) return 0;
  if (h <= s[0].h) return s[0].wealth;
  for (let i = 1; i < s.length; i++) if (s[i].h >= h - 1e-9) { const a = s[i - 1], b = s[i]; return a.wealth + (b.wealth - a.wealth) * ((h - a.h) / (b.h - a.h || 1)); }
  return s[s.length - 1].wealth;
}
/** Credits gained per game hour over a stage of the run. A stage the run did not reach is NaN. */
export function stageIncome(run: CareerRun, stage: Stage, cfg = CAREER_SIM): number {
  const [lo, hi] = cfg.stages[stage]; if (run.samples[run.samples.length - 1].h < hi - 1e-9) return NaN;
  return (wealthAtHour(run, hi) - wealthAtHour(run, lo)) / (hi - lo);
}
export const stageOf = (h: number, cfg = CAREER_SIM): Stage => STAGES.find(s => h < cfg.stages[s][1]) ?? 'late';

/** The cheapest hull of each size class that any yard sells without a faction or a variant suffix: the price of "the next ship class". */
export function classPrices(): { cls: number; name: string; ship: string; cost: number }[] {
  const by = new Map<number, { cls: number; name: string; ship: string; cost: number }>();
  // class 1 (Fighter) holds the starting Skiff, which every career already owns, so it is not a purchase to time
  for (const d of Object.values(SHIP)) {
    if (d.faction || d.id.includes('-') || d.sizeClass === 1) continue;
    const cur = by.get(d.sizeClass);
    if (!cur || d.cost < cur.cost || (d.cost === cur.cost && d.id < cur.ship)) by.set(d.sizeClass, { cls: d.sizeClass, name: SIZE_CLASS_NAME[d.sizeClass], ship: d.id, cost: d.cost });
  }
  return [...by.values()].sort((a, b) => a.cls - b.cls);
}
/**
 * Hour at which net worth (credits plus resale of ship and fit, i.e. what selling up would raise) first reaches the hull's price, or null
 * when the run never got there. Net worth is a bound: it ignores the 25% working reserve and the yard's tech gate, which the bots apply.
 */
export function timeToAfford(run: CareerRun, cost: number): number | null {
  for (const s of run.samples) if (s.wealth + run.startWorth >= cost) return s.h;
  return null;
}

/** Credits paid out per game hour in a stage (every positive action except banked data): the yardstick for "one action paid too much". */
export function stageGross(run: CareerRun, stage: Stage, cfg = CAREER_SIM): number {
  const [lo, hi] = cfg.stages[stage];
  return run.actions.filter(a => a.h >= lo && a.h < hi && !cfg.bankedLabels.includes(a.label)).reduce((n, a) => n + a.amount, 0) / (hi - lo);
}

export interface Outlier { career: Career; size: number; start: number; h: number; label: string; amount: number; stage: Stage; hourly: number; ratio: number }
/** Actions that paid more than `outlierShare` x the career's gross hourly income of their stage (and at least `outlierFloor` credits). */
export function outliersOf(run: CareerRun, cfg = CAREER_SIM): Outlier[] {
  const out: Outlier[] = [];
  const hourly = Object.fromEntries(STAGES.map(s => [s, stageGross(run, s, cfg)])) as Record<Stage, number>;
  const mean = Math.max(1, run.actions.filter(a => !cfg.bankedLabels.includes(a.label)).reduce((n, a) => n + a.amount, 0) / Math.max(1e-9, run.hours));
  for (const a of run.actions) {
    if (a.amount < cfg.outlierFloor) continue;
    const stage = stageOf(a.h, cfg); const hr = Number.isFinite(hourly[stage]) && hourly[stage] > 0 ? hourly[stage] : mean;
    const ratio = a.amount / hr;
    if (ratio > cfg.outlierShare) out.push({ career: run.career, size: run.size, start: run.start, h: a.h, label: a.label, amount: a.amount, stage, hourly: hr, ratio });
  }
  return out.sort((x, y) => y.ratio - x.ratio);
}
/** The largest single payouts of a run, outlier or not. */
export const topActions = (run: CareerRun, n = CAREER_SIM.topActions) => [...run.actions].sort((a, b) => b.amount - a.amount).slice(0, n);

const median = (xs: number[]): number => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };

export interface SizeRow {
  career: Career; size: number; starts: number;
  income: Record<Stage, number>;                 // median over starts
  afford: { cls: number; name: string; ship: string; cost: number; h: number | null; reached: number }[];  // median hour over the starts that got there
  ships: string; outliers: Outlier[]; top: { label: string; amount: number }[];
}
export function summarise(runs: CareerRun[]): SizeRow[] {
  const rows: SizeRow[] = []; const prices = classPrices();
  const sizes = [...new Set(runs.map(r => r.size))].sort((a, b) => a - b);
  for (const size of sizes) for (const career of CAREERS) {
    const rs = runs.filter(r => r.size === size && r.career === career); if (!rs.length) continue;
    const income = Object.fromEntries(STAGES.map(s => [s, median(rs.map(r => stageIncome(r, s)))])) as Record<Stage, number>;
    const afford = prices.map(p => { const hs = rs.map(r => timeToAfford(r, p.cost)).filter((x): x is number => x !== null); return { ...p, h: hs.length ? median(hs) : null, reached: hs.length }; });
    const best = rs.reduce((a, b) => (b.ships.length > a.ships.length ? b : a));
    rows.push({ career, size, starts: rs.length, income, afford, ships: best.ships.map(s => SHIP[s]?.name ?? s).join(' > '), outliers: rs.flatMap(r => outliersOf(r)), top: rs.flatMap(r => topActions(r)).sort((a, b) => b.amount - a.amount).slice(0, CAREER_SIM.topActions) });
  }
  return rows;
}

/** Bands the report measures income against (empty until E12). Returns one line per band that is missed. */
export function bandMisses(rows: SizeRow[], bands = TARGET_BANDS): string[] {
  const out: string[] = [];
  for (const r of rows) for (const st of STAGES) {
    const b = bands[r.career]?.[st]; if (!b) continue; const v = r.income[st];
    if (!(v >= b.lo && v <= b.hi)) out.push(`${r.career} ${r.size} ${st}: ${fmt(v)}/h outside ${fmt(b.lo)}..${fmt(b.hi)}`);
  }
  return out;
}

export const fmt = (n: number | null): string => n === null || !Number.isFinite(n) ? 'n/a' : Math.abs(n) >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${Math.round(n)}`;

/** The Markdown report (docs/career-sim.md and the CLI output). */
export function markdown(rows: SizeRow[], opts: { revision?: string; hours: number; starts: number; seconds?: number } = { hours: CAREER_SIM.hours, starts: CAREER_SIM.starts }): string {
  const sizes = [...new Set(rows.map(r => r.size))];
  const L: string[] = [];
  L.push(`# Career bot simulation (ISL-153, Addendum E12)`, '');
  L.push(`Revision \`${opts.revision ?? 'working tree'}\`. ${opts.hours} h of play per run; stages ${STAGES.map(s => `${s} ${CAREER_SIM.stages[s].join('-')} h`).join(', ')}; ${opts.starts} start system(s) per galaxy size (home plus seeded samples), median shown.${opts.seconds ? ` Generated in ${opts.seconds.toFixed(0)} s.` : ''}`, '');
  L.push(`Income is net worth gained per game hour (credits plus resale of ship and fit, minus the starting worth), the same measure as the balance gate. Report-only: ${Object.keys(TARGET_BANDS).length ? 'target bands are configured' : 'no target bands are set yet (E12 sets them in tools/career-sim/config.ts)'}.`, '');
  for (const size of sizes) {
    const rs = rows.filter(r => r.size === size);
    L.push(`## ${size.toLocaleString('en-US')} systems`, '', '### Income per game hour', '', '| career | early | mid | late | ships bought |', '|---|---:|---:|---:|---|');
    for (const r of rs) L.push(`| ${r.career} | ${fmt(r.income.early)} | ${fmt(r.income.mid)} | ${fmt(r.income.late)} | ${r.ships} |`);
    L.push('', '### Hour at which net worth reaches the cheapest hull of each class', '', `| career | ${rs[0].afford.map(a => `${a.name} (${a.ship}, ${fmt(a.cost)})`).join(' | ')} |`, `|---|${rs[0].afford.map(() => '---:').join('|')}|`);
    for (const r of rs) L.push(`| ${r.career} | ${r.afford.map(a => a.h === null ? 'not reached' : `${a.h.toFixed(2)}${a.reached < r.starts ? ` (${a.reached}/${r.starts})` : ''}`).join(' | ')} |`);
    L.push('');
  }
  const out = rows.flatMap(r => r.outliers);
  L.push('## Outlier payouts', '', `An action is an outlier when it pays more than ${CAREER_SIM.outlierShare}x its career's gross hourly income (credits paid out per hour) of that stage and at least ${fmt(CAREER_SIM.outlierFloor)} credits. A bug like the 9.27 billion credit survey would show as a ratio in the millions.`, '');
  if (!out.length) L.push('None.', '');
  else {
    L.push('| career | systems | h | action | amount | stage gross/h | ratio |', '|---|---:|---:|---|---:|---:|---:|');
    for (const o of out.sort((a, b) => b.ratio - a.ratio).slice(0, 25)) L.push(`| ${o.career} | ${o.size} | ${o.h.toFixed(2)} | ${o.label} | ${fmt(o.amount)} | ${fmt(o.hourly)} | ${o.ratio.toFixed(1)}x |`);
    L.push('', `${out.length} outlier action(s) in total${out.length > 25 ? ' (top 25 shown)' : ''}.`, '');
  }
  L.push('## Largest single payouts', '', '| career | systems | largest actions |', '|---|---:|---|');
  for (const r of rows) L.push(`| ${r.career} | ${r.size} | ${r.top.map(t => `${t.label} ${fmt(t.amount)}`).join(', ')} |`);
  const miss = bandMisses(rows);
  L.push('', '## Target bands', '', miss.length ? miss.map(m => `- ${m}`).join('\n') : (Object.keys(TARGET_BANDS).length ? 'All configured bands met.' : 'No bands configured (report-only).'), '');
  return L.join('\n');
}
