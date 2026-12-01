// Shared handles, kept in their own module so UI files do not import each other in a loop.
import type { World } from '../render/scene';
export const app = {
  world: null as unknown as World,
  toast: (_msg: string) => { },
  /** `name` starts a new game (with `skipTutorial` for returning players), null continues the best save. */
  startGame: (_name: string | null, _skipTutorial?: boolean, _galaxySize?: number): void | Promise<void> => { },
};
