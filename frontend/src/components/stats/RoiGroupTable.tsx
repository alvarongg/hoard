import { amountOrDash, pnlOrDash } from "../../lib/format";
import { PercentValue } from "../ui/PercentValue";
import { useTranslation } from "react-i18next";
import { Table, type TableColumn } from "../ui/Table";
import { EmptyState } from "../ui/EmptyState";
import type { GroupPnl } from "../../types/roi";

interface RoiGroupTableProps {
  caption: string;
  groupHeader: string;
  rows: GroupPnl[];
}

export function RoiGroupTable({ caption, groupHeader, rows }: RoiGroupTableProps) {
  const { t } = useTranslation();
  if (rows.length === 0) return <EmptyState title={t("stats.empty")} />;

  const pct = (v: string | null) => (
    <PercentValue value={v} unavailable={t("stats.roiUnavailable")} />
  );
  const columns: TableColumn<GroupPnl>[] = [
    { key: "groupName", header: groupHeader, accessor: (r) => r.groupName },
    { key: "cost", header: t("roi.cost"), accessor: (r) => amountOrDash(r.cost) },
    { key: "currentValue", header: t("stats.totalValue"), accessor: (r) => amountOrDash(r.currentValue) },
    { key: "realizedPnl", header: t("roi.realized"), accessor: (r) => pnlOrDash(r.realizedPnl, r.realizedRoiPercentage) },
    { key: "unrealizedPnl", header: t("roi.unrealized"), accessor: (r) => pnlOrDash(r.unrealizedPnl, r.unrealizedRoiPercentage) },
    { key: "roiPercentage", header: t("stats.roi"), accessor: (r) => pct(r.roiPercentage) },
  ];
  return (
    <Table
      caption={caption}
      columns={columns}
      rows={rows}
      getRowKey={(r) => r.groupId ?? r.groupName}
    />
  );
}
