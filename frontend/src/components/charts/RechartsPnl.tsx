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
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="label" />
        <YAxis />
        <Tooltip />
        <Legend />
        <Bar dataKey="realized" name={realizedLabel} fill="#16a34a" isAnimationActive={false} />
        <Bar dataKey="unrealized" name={unrealizedLabel} fill="#2563eb" isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
