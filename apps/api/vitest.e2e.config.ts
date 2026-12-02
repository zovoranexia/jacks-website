import { defineConfig } from "vitest/config";

// E2E runs against a LIVE API + Postgres + Redis (see docs/PHASE-2.md):
//   pnpm --filter @jackstl/api build && node dist/main.js   (terminal 1)
//   pnpm --filter @jackstl/api test:e2e                      (terminal 2)
export default defineConfig({
  test: {
    include: ["test/**/*.e2e.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
