import { useTranslation } from "react-i18next";
import { LABEL_SIZES, type LabelSize } from "../../lib/labelSizes";
import type { Label } from "../../types/location";

interface LabelSheetProps {
  labels: Label[];
  size: LabelSize;
}

/** A4 grid of printable labels; each QR is an inline local SVG. */
export function LabelSheet({ labels, size }: LabelSheetProps) {
  const { t } = useTranslation();
  const spec = LABEL_SIZES[size];

  return (
    <ul
      aria-label={t("labels.sheet")}
      className="label-sheet grid gap-2"
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${spec.widthMm}mm, 1fr))` }}
    >
      {labels.map((label) => (
        <li
          key={`${label.kind}-${label.id}`}
          className="label-cell flex items-center gap-2 break-inside-avoid border border-dashed border-border p-1"
          style={{ width: `${spec.widthMm}mm` }}
        >
          <div
            role="img"
            aria-label={t("labels.qrFor", { title: label.title })}
            style={{ width: `${spec.qrMm}mm`, height: `${spec.qrMm}mm`, flex: "none" }}
            className="[&>svg]:h-full [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: label.svg }}
          />
          <div className="min-w-0 text-[8pt] leading-tight">
            <p className="font-bold">{label.title}</p>
            {label.subtitle && <p className="text-content-muted">{label.subtitle}</p>}
            <p className="text-[6pt] text-content-muted">
              {t(`labels.kind.${label.kind}`)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
