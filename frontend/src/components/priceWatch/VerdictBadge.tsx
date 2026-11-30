import { useTranslation } from "react-i18next";
import { Badge } from "../ui/shadcn/badge";
import type { MoveVerdict } from "../../types/priceWatch";

const VARIANT: Record<MoveVerdict, "default" | "secondary" | "success" | "warning" | "destructive" | "outline"> = {
  insufficient_data: "outline",
  unknown: "outline",
  flat: "secondary",
  real_up: "destructive",
  real_down: "success",
  fx_driven_up: "warning",
  fx_driven_down: "warning",
  mixed: "secondary",
};

/** Says whether a price really moved or only the dollar did. */
export function VerdictBadge({ verdict }: { verdict: MoveVerdict }) {
  const { t } = useTranslation();
  return <Badge variant={VARIANT[verdict]}>{t(`priceWatch.verdict.${verdict}`)}</Badge>;
}
