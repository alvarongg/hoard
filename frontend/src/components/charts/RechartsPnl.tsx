import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useRechartsMotion } from "../motion/charts";

const DIMMED_OPACITY = 0.3;

export interface PnlBarDatum {
  label: string;
  realized: number;
  unrealized: number;
}

interface RechartsPnlProps {
  data: PnlBarDatum[];
  realizedLabel: string;
  unrealizedLabel: string;
}

/** Realized vs unrealized P&L bars. Default export for React.lazy code-splitting. */
export default function RechartsPnl({
  data,
  realizedLabel,
  unrealizedLabel,
}: RechartsPnlProps) {
  const realizedMotion = useRechartsMotion(0);
  const unrealizedMotion = useRechartsMotion(1);
  const chartMotion = realizedMotion;
  const [hovered, setHovered] = useState<string | null>(null);
  const dim = (key: string): number =>
    hovered === null || hovered === key ? 1 : DIMMED_OPACITY;
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="label" />
        <YAxis />
        <Tooltip isAnimationActive={chartMotion.isAnimationActive} animationDuration={150} />
        <Legend
          onMouseEnter={(entry) => setHovered(String(entry.dataKey))}
          onMouseLeave={() => setHovered(null)}
        />
        <Bar
          dataKey="realized"
          name={realizedLabel}
          fill="#16a34a"
          fillOpacity={dim("realized")}
          {...realizedMotion}
        />
        <Bar
          dataKey="unrealized"
          name={unrealizedLabel}
          fill="#2563eb"
          fillOpacity={dim("unrealized")}
          {...unrealizedMotion}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
