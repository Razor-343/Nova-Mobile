// Environment the sim needs outside Vitest: a stub for localStorage (the save layer touches it) and a frozen wall clock.
import '../../scripts/balance-sim';
(globalThis as { localStorage?: unknown }).localStorage ??= { getItem: () => null, setItem() { }, removeItem() { } };
