import { render, screen } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../services/api";
import { MutationError } from "./MutationError";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) =>
      key === "errors.actionFailed" ? `Failed: ${opts?.message}` : key === "errors.saveFailed" ? "Could not save" : key,
  }),
}));

describe("MutationError", () => {
  it("renders nothing without an error", () => {
    const { container } = render(<MutationError error={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the field message of a 422", () => {
    const error = new ApiError(422, "Unprocessable", "region: not a valid region", {
      region: "not a valid region",
    });
    render(<MutationError error={error} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Failed: errors.api.validationFields|region: not a valid region/);
  });

  it("never shows an empty alert for a 405", () => {
    render(<MutationError error={new ApiError(405, "Method Not Allowed", "Method Not Allowed")} />);
    expect(screen.getByRole("alert").textContent?.trim()).toBeTruthy();
    expect(screen.getByRole("alert")).toHaveTextContent("Failed: Could not save");
  });

  it("never shows an empty alert for an error without message", () => {
    render(<MutationError error={new Error("")} />);
    expect(screen.getByRole("alert").textContent?.trim()).toBeTruthy();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<MutationError error={new ApiError(500, "x", "boom")} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
