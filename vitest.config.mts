import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The tsconfig path the app and the front end's logic share with the backend.
  resolve: { alias: { "@convex-lib": fileURLToPath(new URL("./convex/lib", import.meta.url)) } },
  test: {
    // Convex functions run in an edge-like runtime; convex-test mirrors it.
    environment: "edge-runtime",
    // The component test helpers ship as TypeScript source, so Vitest must transform them.
    server: { deps: { inline: ["convex-test", "@convex-dev/rate-limiter"] } },
    // Backend tests, and the front end's plain logic (no components).
    include: ["convex/**/*.test.ts", "src/lib/**/*.test.ts"],
    passWithNoTests: true,
  },
});
