import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@": src },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    globalSetup: ["./tests/global-setup.ts"],
    // One sqlite file shared by every suite: run files serially so hold tests are honest.
    fileParallelism: false,
    env: {
      DATABASE_URL: "./data/test.db",
      // Tests must exercise the deterministic Demo Agent, never a live key.
      XAI_API_KEY: "",
    },
    testTimeout: 20_000,
  },
});
