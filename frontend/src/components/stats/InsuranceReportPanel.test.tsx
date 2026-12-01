import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { InsuranceReportPanel } from "./InsuranceReportPanel";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mutate = vi.hoisted(() => vi.fn());
vi.mock("../../hooks/useCollections", () => ({
  useCollections: () => ({ data: [{ id: "c1", name: "N64" }] }),
}));
vi.mock("../../hooks/useRoiReport", () => ({
  useInsuranceReport: () => ({ mutate, isPending: false, isError: false }),
}));

describe("InsuranceReportPanel", () => {
  it("disables the actions until a collection is selected", () => {
    render(<InsuranceReportPanel />);
    expect(screen.getByRole("button", { name: "insurance.downloadPdf" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "insurance.printable" })).toBeDisabled();
  });

  it("requests the PDF for the selected collection and currency", async () => {
    render(<InsuranceReportPanel />);
    await userEvent.selectOptions(screen.getByLabelText("insurance.collection"), "c1");
    await userEvent.selectOptions(screen.getByLabelText("roi.currency"), "ARS");
    await userEvent.click(screen.getByRole("button", { name: "insurance.downloadPdf" }));
    expect(mutate).toHaveBeenCalledWith({ collectionId: "c1", currency: "ARS", format: "pdf" });
  });

  it("requests the printable HTML version", async () => {
    render(<InsuranceReportPanel />);
    await userEvent.selectOptions(screen.getByLabelText("insurance.collection"), "c1");
    await userEvent.click(screen.getByRole("button", { name: "insurance.printable" }));
    expect(mutate).toHaveBeenCalledWith({ collectionId: "c1", currency: "USD", format: "html" });
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<InsuranceReportPanel />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
