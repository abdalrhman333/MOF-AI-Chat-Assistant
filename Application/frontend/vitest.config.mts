import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/**
 * The frontend suite.
 *
 * The single-file build tested its script by reading the real HTML and
 * running it against a hand-written DOM whose getElementById THREW for an
 * unknown id — so a `$("chps")` typo failed a test instead of silently
 * breaking a button. That property does not survive the move to React, and
 * two things replace it: TypeScript, which makes a misspelled prop a compile
 * error, and Testing Library queries, which fail when the thing a user would
 * look for is not on screen.
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    restoreMocks: true,
  },
});
