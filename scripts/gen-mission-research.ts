// Regenerates docs/research/mission-gen.md from src/content/data/missionGen.ts (every record must be named there; the validator checks).
// Run: npx vite-node scripts/gen-mission-research.ts > docs/research/mission-gen.md
import { ARCHETYPES, COMPLICATIONS, TWISTS, ARC_THEMES, REWARD } from '../src/content/data/missionGen';

const L: string[] = [];
L.push('# Procedural missions: archetypes, complications, twists and arcs (ISL-144, Addendum E5)', '',
  'Every record in `src/content/data/missionGen.ts` has a `ref` pointing here. This is the research note the content validator checks: each id appears in backticks with the real-world or game analogue it follows and the design choice it makes. Regenerate the skeleton with `npx vite-node scripts/gen-mission-research.ts > docs/research/mission-gen.md`; analogues are taken from the data, the notes below the tables are authored.', '',
  '## Reward curve', '',
  `Reward = clamp(base × (1 + ${REWARD.distPerRootJump} × √jumps) × size × (1 + ${REWARD.techPerLevel} × (tech − 1)) × complication pay + min(${REWARD.hullShare * 100}% of the target hull's price, ${REWARD.hullBonusCap}), ${REWARD.min}, ${REWARD.cap}). Pay grows with the square root of lane jumps because freight rates in EVE Online, Elite Dangerous and real shipping all fall per unit of distance as trips lengthen (fixed handling cost plus a distance term), and because a linear term would rebuild the ISL-139 payout bug (\`radius × 1.2\` paid billions). The curve never reads body radius, orbital distance or light-years. The cap ${REWARD.cap} cr is a hard ceiling; ISL-139 (E-A1) owns the global economy caps and may lower \`REWARD.cap\`.`, '',
  '## Goal archetypes', '', '| id | goal | steps | analogue |', '|---|---|---|---|');
for (const a of ARCHETYPES) L.push(`| \`${a.id}\` | ${a.goal} | ${a.steps.map(s => s.k + '@' + s.at).join(' → ')} | ${a.ref.analogue} |`);
L.push('', '## Complications', '', '| id | pay × | time × | escorts | analogue |', '|---|---|---|---|---|');
for (const c of COMPLICATIONS) L.push(`| \`${c.id}\` | ${c.pay} | ${c.time} | ${c.escorts} | ${c.ref.analogue} |`);
L.push('', '## Twists (revealed on completion)', '', '| id | pay × | rep | analogue |', '|---|---|---|---|');
for (const t of TWISTS) L.push(`| \`${t.id}\` | ${t.pay} | ${t.rep} | ${t.ref.analogue} |`);
L.push('', '## Arc themes (3 to 10 steps)', '', '| id | name | analogue |', '|---|---|---|');
for (const t of ARC_THEMES) L.push(`| \`${t.id}\` | ${t.name} | ${t.ref.analogue} |`);
L.push('', '## Notes', '',
  '- Patrons are the posting site\'s own faction and a seeded NPC of a role that fits the site (dockmaster on a lawful station, fixer at a free port, foreman at a mine). Arc steps keep the same contact.',
  '- Locations come from the real world: ports and outposts are real `Site` records of systems within four jumps, scan targets are real planets and moons, kill targets are real hulls (`SHIPS`) sized by the posting site\'s tech level.',
  '- Complications are numeric modifiers plus extra hostile ships (`escorts`) that the arena spawns at the step\'s system. Their text is flavour; the numbers are the rules.',
  '- Twists never block completion. They adjust pay or reputation and add a line when the contract is paid out.',
  '- The mystery arcs (`antecedent-signal`, `dead-archive`, `cold-signal`, `lost-convoy`) are the first threads of the E5 mystery layer: they chain contracts across stations now, and later mystery content can hang off the same `ArcState`.', '');
console.log(L.join('\n'));
