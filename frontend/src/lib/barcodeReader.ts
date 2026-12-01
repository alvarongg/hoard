/**
 * Barcode/QR reader: the native `BarcodeDetector` when the browser has it,
 * otherwise `@zxing/library` bundled locally (loaded lazily, no CDN).
 */

export type ReaderKind = "native" | "zxing";

export interface BarcodeReader {
  kind: ReaderKind;
  /** Decodes one frame; resolves with the raw text or `null`. */
  detect: (video: HTMLVideoElement) => Promise<string | null>;
}

interface NativeDetectedBarcode {
  rawValue: string;
}

interface NativeBarcodeDetector {
  detect: (source: CanvasImageSource) => Promise<NativeDetectedBarcode[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

const WANTED_FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "itf",
  "qr_code",
  "data_matrix",
];

function nativeConstructor(): NativeBarcodeDetectorConstructor | null {
  const ctor = (globalThis as { BarcodeDetector?: NativeBarcodeDetectorConstructor })
    .BarcodeDetector;
  return typeof ctor === "function" ? ctor : null;
}

async function createNativeReader(
  ctor: NativeBarcodeDetectorConstructor,
): Promise<BarcodeReader> {
  const supported = (await ctor.getSupportedFormats?.()) ?? WANTED_FORMATS;
  const formats = WANTED_FORMATS.filter((f) => supported.includes(f));
  const detector = new ctor(formats.length ? { formats } : undefined);
  return {
    kind: "native",
    detect: async (video) => {
      const found = await detector.detect(video);
      return found[0]?.rawValue ?? null;
    },
  };
}

async function createZxingReader(): Promise<BarcodeReader> {
  const zxing = await import("@zxing/library");
  const reader = new zxing.MultiFormatReader();
  const hints = new Map<number, unknown>([
    [zxing.DecodeHintType.TRY_HARDER, true],
  ]);
  reader.setHints(hints);
  const canvas = document.createElement("canvas");
  return {
    kind: "zxing",
    detect: async (video) => {
      if (!video.videoWidth) return null;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return null;
      context.drawImage(video, 0, 0);
      const source = new zxing.HTMLCanvasElementLuminanceSource(canvas);
      const bitmap = new zxing.BinaryBitmap(new zxing.HybridBinarizer(source));
      try {
        return reader.decodeWithState(bitmap).getText();
      } catch (error) {
        if (error instanceof zxing.NotFoundException) return null;
        if (error instanceof zxing.ChecksumException) return null;
        if (error instanceof zxing.FormatException) return null;
        throw error;
      }
    },
  };
}

export async function createBarcodeReader(): Promise<BarcodeReader> {
  const native = nativeConstructor();
  if (native) {
    try {
      return await createNativeReader(native);
    } catch {
      /* fall back to the bundled decoder */
    }
  }
  return createZxingReader();
}
