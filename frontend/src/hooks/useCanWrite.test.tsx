import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const useAuthMock = vi.hoisted(() => vi.fn());
vi.mock("./useAuth", () => ({ useAuth: useAuthMock }));

import { useCanWrite } from "./useCanWrite";

describe("useCanWrite", () => {
  it("returns false for viewers", () => {
    useAuthMock.mockReturnValue({ user: { role: "viewer" } });
    expect(renderHook(() => useCanWrite()).result.current).toBe(false);
  });
  it("returns true for users, admins and isolated renders", () => {
    for (const user of [{ role: "user" }, { role: "admin" }, null]) {
      useAuthMock.mockReturnValue({ user });
      expect(renderHook(() => useCanWrite()).result.current).toBe(true);
    }
  });
});
