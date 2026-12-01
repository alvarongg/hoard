import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { AuditScanInput } from "./AuditScanInput";

vi.mock("../scanner/ScannerDialog", () => ({
  ScannerDialog: ({ isOpen, onScan }: { isOpen: boolean; onScan: (code: string) => void }) =>
    isOpen ? <button onClick={() => onScan(" http://x/i/9 ")}>fake-camera-read</button> : null,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

describe("AuditScanInput", () => {
  it("sends the typed code to onScan and clears the field", async () => {
    const onScan = vi.fn().mockResolvedValue(undefined);
    render(<AuditScanInput onScan={onScan} />);
    const input = screen.getByLabelText("audit.codeLabel");
    await userEvent.type(input, "http://x/i/1{Enter}");
    expect(onScan).toHaveBeenCalledWith("http://x/i/1");
    expect(input).toHaveValue("");
  });

  it("sends a camera-read code to the same onScan entry point", async () => {
    const onScan = vi.fn().mockResolvedValue(undefined);
    render(<AuditScanInput onScan={onScan} />);
    await userEvent.click(screen.getByRole("button", { name: "audit.scanWithCamera" }));
    await userEvent.click(screen.getByRole("button", { name: "fake-camera-read" }));
    expect(onScan).toHaveBeenCalledWith("http://x/i/9");
    expect(screen.queryByRole("button", { name: "fake-camera-read" })).not.toBeInTheDocument();
  });

  it("shows an alert when the scan fails", async () => {
    const onScan = vi.fn().mockRejectedValue(new Error("bad"));
    render(<AuditScanInput onScan={onScan} />);
    await userEvent.type(screen.getByLabelText("audit.codeLabel"), "nope{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("audit.scanFailed");
  });

  it("ignores empty input", async () => {
    const onScan = vi.fn();
    render(<AuditScanInput onScan={onScan} />);
    await userEvent.click(screen.getByRole("button", { name: "audit.addCode" }));
    expect(onScan).not.toHaveBeenCalled();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<AuditScanInput onScan={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
