import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";

import { PhotoOcrSearch } from "./PhotoOcrSearch";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "es" } }),
}));
const available = vi.fn();
vi.mock("../../lib/ocr", () => ({
  isOcrAvailable: () => available(),
  recognizeText: vi.fn(),
  buildSearchQuery: (s: string) => s,
}));

describe("PhotoOcrSearch", () => {
  it("explains that OCR is not installed and renders no camera", async () => {
    available.mockResolvedValue(false);
    const { container } = render(<PhotoOcrSearch onResult={vi.fn()} />);
    expect(await screen.findByText("scanner.ocrUnavailable")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "scanner.ocrRead" })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });
});
