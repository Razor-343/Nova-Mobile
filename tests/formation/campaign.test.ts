// ISL-145 AC5: every campaign system stays reachable on the gate network. The campaign is walked to an ending (tests/story/walker.ts)
// at 180, 10,000 and 1,000,000 systems from the game's own start, and the systems it travelled to are then flown in order through
// the gates: every leg has a route and every hop of it is a gate link.
import { afterEach, describe, expect, it } from 'vitest';
import '../world/helpers';
import { CAMPAIGN, ENDINGS } from '../../src/content';
import { galaxy, route } from '../../src/sim/game/galaxy';
import { LEGACY_SIZE, homeSystemId, isScaled, linksOf, routeScaled, setGalaxySize } from '../../src/sim/game/galaxyScale';
import { setLayout } from '../../src/sim/game/layout';
import { setStoryContent } from '../../src/sim/game/storyContent';
import { travelLog, walkCampaign } from '../story/walker';

afterEach(() => { setStoryContent(); setLayout('legacy'); setGalaxySize(LEGACY_SIZE); });

describe('the campaign route on the gate network (AC5)', () => {
  for (const size of [180, 10_000, 1_000_000]) it.skipIf(CAMPAIGN.length === 0)(`${size}: the campaign can be finished and every system it sends you to is reachable through the gates`, () => {
    setGalaxySize(size);
    const home = isScaled(size) ? homeSystemId() : galaxy().find(s => s.capital && s.faction === 'concord')!.id;
    const r = walkCampaign(ENDINGS[0], home, 5000, 'real'); expect(r.reason).toBe(''); expect(r.ok).toBe(true);
    const stops = travelLog.filter((s, i) => i === 0 || s !== travelLog[i - 1]); expect(stops.length).toBeGreaterThan(3);
    const links = (id: number) => (isScaled(size) ? linksOf(id) : galaxy()[id].links);
    let hops = 0;
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1], b = stops[i], path = isScaled(size) ? routeScaled(a, b) : route(a, b);
      expect(path.length, `no gate route ${a} -> ${b}`).toBeGreaterThan(0); expect(path[path.length - 1]).toBe(b);
      let at = a; for (const h of path) { expect(links(at), `${at} -> ${h} is not a gate link`).toContain(h); at = h; hops++; }
    }
    console.log(`CAMPAIGN ${size}: ${stops.length} stops, ${hops} gate jumps`);
  }, 300_000);
});
