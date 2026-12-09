import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { FavoriteToggle } from "./FavoriteToggle";

vi.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: { role: "viewer" } }) }));

describe("FavoriteToggle (read-only account)", () => {
  it("is disabled for viewers", () => {
    render(<FavoriteToggle isFavorite={false} onToggle={vi.fn()} />);
    expect(screen.getByRole("button")).toBeDisabled();
  });
});
