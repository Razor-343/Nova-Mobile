// Shared handles, kept in their own module so UI files do not import each other in a loop.
import type { World } from '../render/scene';
export const app = {
  world: null as unknown as World,
  toast: (_msg: string) => { },
  startGame: (_name: string | null): void | Promise<void> => { },
};
