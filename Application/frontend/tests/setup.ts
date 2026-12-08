import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

beforeEach(() => {
  window.localStorage.clear();
  // Nothing in the suite should reach the network by accident. A test that
  // needs an endpoint stubs it; anything else fails loudly here rather than
  // hanging or, worse, hitting a real server.
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("unstubbed fetch"))),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
