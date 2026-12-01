import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeAll, afterAll } from "vitest";
import { toHaveNoViolations } from "jest-axe";
import { expect } from "vitest";
import { server } from "./mocks/server";

expect.extend(toHaveNoViolations);

beforeAll(() => {
  server.listen({ onUnhandledRequest: "bypass" });
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

// jsdom lacks PointerEvent; motion's press gestures dispatch it on focus/keyboard.
if (typeof window !== "undefined" && !("PointerEvent" in window)) {
  class PointerEventPolyfill extends MouseEvent {}
  Object.defineProperty(window, "PointerEvent", { value: PointerEventPolyfill, configurable: true });
  Object.defineProperty(globalThis, "PointerEvent", { value: PointerEventPolyfill, configurable: true });
}
