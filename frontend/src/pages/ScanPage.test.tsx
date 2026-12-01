import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";

import { ScanPage } from "./ScanPage";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "en" } }),
}));
vi.mock("../hooks/useCollections", () => ({
  useCollections: () => ({ data: [{ id: "c1", name: "NES" }] }),
}));
vi.mock("../components/capture/BatchCapture", () => ({ BatchCapture: () => <p>batch</p> }));
vi.mock("../components/scanner/PhotoOcrSearch", () => ({ PhotoOcrSearch: () => <p>ocr</p> }));
vi.mock("../components/scanner/ScannerDialog", () => ({ ScannerDialog: () => null }));

describe("ScanPage", () => {
  it("asks for a collection first", () => {
    render(<ScanPage />);
    expect(screen.getByText("scanner.pickCollection")).toBeInTheDocument();
  });

  it("switches between modes once a collection is chosen", async () => {
    render(<ScanPage />);
    await userEvent.selectOptions(screen.getByLabelText("scanner.collection"), "c1");
    expect(screen.getByRole("button", { name: "scanner.open" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "scanner.mode.batch" }));
    expect(screen.getByText("batch")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "scanner.mode.ocr" }));
    expect(screen.getByText("ocr")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ScanPage />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
