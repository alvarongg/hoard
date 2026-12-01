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
import { useMotionAllowed } from "../../hooks/useMotionAllowed";

const CHART_ANIMATION_MS = 500;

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
  const animate = useMotionAllowed();
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="label" />
        <YAxis />
        <Tooltip />
        <Legend />
        <Bar
          dataKey="realized"
          name={realizedLabel}
          fill="#16a34a"
          isAnimationActive={animate}
          animationDuration={CHART_ANIMATION_MS}
        />
        <Bar
          dataKey="unrealized"
          name={unrealizedLabel}
          fill="#2563eb"
          isAnimationActive={animate}
          animationDuration={CHART_ANIMATION_MS}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
