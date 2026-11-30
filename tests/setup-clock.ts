// Unit tests run on a frozen wall clock, so the galaxy day only moves when a test moves it (setGameDay / advanceGameDays).
// Tests of the clock itself replace the source with setWallClock.
import { setWallClock } from '../src/sim/clock';
setWallClock(() => 1_800_000_000_000);
