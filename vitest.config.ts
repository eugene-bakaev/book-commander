import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    pool: "forks",
    fileParallelism: false,
    passWithNoTests: true,
    exclude: ["node_modules/**", "e2e/**", ".worktrees/**", ".pnpm-store/**"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
