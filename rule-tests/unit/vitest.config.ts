import path from "node:path";
import { defineConfig } from "vitest/config";

// Rule tests for the FakeRest (demo) data provider. They run in plain Node against the
// provider the app ships in demo mode; they do not touch Supabase or a browser, and they
// are separate from the repository's own vitest projects (vitest.config.ts at the root).
//
//   npx vitest run -c rule-tests/unit/vitest.config.ts
const repoRoot = path.resolve(import.meta.dirname, "../..");

export default defineConfig({
  root: repoRoot,
  resolve: { alias: { "@": path.resolve(repoRoot, "src") } },
  test: {
    name: "rule-tests-fakerest",
    environment: "node",
    include: ["rule-tests/unit/**/*.test.ts"],
    setupFiles: ["rule-tests/unit/setup.ts"],
    testTimeout: 20_000,
  },
});
