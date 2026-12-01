import { afterEach, describe, expect, it, vi } from "vitest";

import { createBarcodeReader } from "./barcodeReader";

afterEach(() => vi.unstubAllGlobals());

describe("createBarcodeReader", () => {
  it("uses the native BarcodeDetector when present", async () => {
    class FakeDetector {
      static getSupportedFormats = async () => ["ean_13", "qr_code"];
      async detect() {
        return [{ rawValue: "4006381333931" }];
      }
    }
    vi.stubGlobal("BarcodeDetector", FakeDetector);
    const reader = await createBarcodeReader();
    expect(reader.kind).toBe("native");
    expect(await reader.detect({} as HTMLVideoElement)).toBe("4006381333931");
  });

  it("returns null when nothing is detected", async () => {
    class EmptyDetector {
      async detect() {
        return [];
      }
    }
    vi.stubGlobal("BarcodeDetector", EmptyDetector);
    const reader = await createBarcodeReader();
    expect(await reader.detect({} as HTMLVideoElement)).toBeNull();
  });

  it("falls back to the bundled ZXing decoder", async () => {
    vi.stubGlobal("BarcodeDetector", undefined);
    const reader = await createBarcodeReader();
    expect(reader.kind).toBe("zxing");
    expect(await reader.detect({ videoWidth: 0 } as HTMLVideoElement)).toBeNull();
  }, 60_000);
});
