import { test as base, expect } from "@playwright/test";
import { World } from "./world";

export const test = base.extend<{ world: World }>({
  // eslint-disable-next-line no-empty-pattern
  world: async ({}, use) => {
    const world = new World();
    try {
      await use(world);
    } finally {
      await world.cleanup();
    }
  },
});

export { expect };
