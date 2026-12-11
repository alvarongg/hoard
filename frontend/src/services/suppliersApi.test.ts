import { describe, expect, it, vi, beforeEach } from "vitest";
import { suppliersApi } from "./suppliersApi";

vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  fetchApi: vi.fn(),
}));

import { fetchApi } from "./api";

describe("suppliersApi.update", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends a partial PATCH in snake_case to /suppliers/{id}", async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({ id: "s1" });
    await suppliersApi.update("s1", { country: "JP", isFavorite: true });
    expect(fetchApi).toHaveBeenCalledWith("/suppliers/s1", {
      method: "PATCH",
      body: JSON.stringify({ country: "JP", is_favorite: true }),
    });
  });
});
