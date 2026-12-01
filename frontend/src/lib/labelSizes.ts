export type LabelSize = "small" | "medium" | "large";

export interface LabelSizeSpec {
  /** Label cell width in millimetres (the QR fills its height). */
  widthMm: number;
  qrMm: number;
}

export const LABEL_SIZES: Record<LabelSize, LabelSizeSpec> = {
  small: { widthMm: 38, qrMm: 20 },
  medium: { widthMm: 63, qrMm: 30 },
  large: { widthMm: 95, qrMm: 50 },
};

export const LABEL_SIZE_ORDER: LabelSize[] = ["small", "medium", "large"];

export function isLabelSize(value: string | null): value is LabelSize {
  return value === "small" || value === "medium" || value === "large";
}
