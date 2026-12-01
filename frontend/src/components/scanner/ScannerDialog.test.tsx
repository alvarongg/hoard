import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ScannerView } from "./ScannerDialog";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock("../../lib/barcodeReader", () => ({
  createBarcodeReader: async () => ({ kind: "native", detect: async () => null }),
}));

beforeAll(() => {
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllGlobals());

function stubCamera(getUserMedia: () => Promise<unknown>, secure = true): void {
  vi.stubGlobal("isSecureContext", secure);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
}

describe("ScannerView", () => {
  it("shows the insecure-context hint and still allows manual entry", async () => {
    stubCamera(async () => ({}), false);
    const onScan = vi.fn();
    render(<ScannerView onScan={onScan} />);
    expect(await screen.findByText("scanner.error.insecure")).toBeInTheDocument();
    expect(screen.getByText("scanner.secureContextHint")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("scanner.manualLabel"), "4006381333931");
    await userEvent.click(screen.getByRole("button", { name: "scanner.manualUse" }));
    expect(onScan).toHaveBeenCalledWith("4006381333931");
  });

  it("disables the manual button until something is typed", async () => {
    stubCamera(async () => {
      throw new DOMException("no", "NotAllowedError");
    });
    render(<ScannerView onScan={vi.fn()} />);
    expect(await screen.findByText("scanner.error.denied")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "scanner.manualUse" })).toBeDisabled();
  });

  it("offers the flashlight when the track supports it", async () => {
    const track = {
      getCapabilities: () => ({ torch: true }),
      applyConstraints: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn(),
    };
    stubCamera(async () => ({ getVideoTracks: () => [track], getTracks: () => [track] }));
    render(<ScannerView onScan={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: "scanner.torchOn" }));
    expect(await screen.findByRole("button", { name: "scanner.torchOff" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("has no accessibility violations", async () => {
    stubCamera(async () => {
      throw new DOMException("no", "NotFoundError");
    });
    const { container } = render(<ScannerView onScan={vi.fn()} />);
    await screen.findByText("scanner.error.notFound");
    expect(await axe(container)).toHaveNoViolations();
  });
});
