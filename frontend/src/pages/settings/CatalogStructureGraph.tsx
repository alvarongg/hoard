import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { Background, Controls, ReactFlow, type Edge, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTranslation } from "react-i18next";
import { useCatalogs } from "../../hooks/useCatalogs";
import { useMainCategories } from "../../hooks/useCategories";
import { categoriesApi } from "../../services/categoriesApi";

const COL = 260;
const ROW = 64;

/** Category -> sub-category -> catalog tree, drawn with React Flow. */
export function CatalogStructureGraph() {
  const { t } = useTranslation();
  const mains = useMainCategories();
  const catalogs = useCatalogs();
  const subs = useQueries({
    queries: (mains.data ?? []).map((m) => ({
      queryKey: ["categories", m.id, "subcategories"],
      queryFn: () => categoriesApi.listSub(m.id),
    })),
  });

  const { nodes, edges } = useMemo(() => {
    const nodes: Node[] = [];
    const edges: Edge[] = [];
    let row = 0;
    (mains.data ?? []).forEach((m, mi) => {
      const mainRow = row;
      const subList = subs[mi]?.data ?? [];
      subList.forEach((s) => {
        const subRow = row;
        const cats = (catalogs.data ?? []).filter((c) => c.subCategoryId === s.id);
        cats.forEach((c, ci) => {
          nodes.push({
            id: `c-${c.id}`,
            position: { x: COL * 2, y: (subRow + ci) * ROW },
            data: { label: c.name },
            style: { background: "#dcfce7", border: "1px solid #16a34a", color: "#14532d" },
          });
          edges.push({ id: `e-${s.id}-${c.id}`, source: `s-${s.id}`, target: `c-${c.id}` });
        });
        nodes.push({
          id: `s-${s.id}`,
          position: { x: COL, y: subRow * ROW },
          data: { label: s.name },
          style: { background: "#dbeafe", border: "1px solid #2563eb", color: "#1e3a8a" },
        });
        edges.push({ id: `e-${m.id}-${s.id}`, source: `m-${m.id}`, target: `s-${s.id}` });
        row += Math.max(1, cats.length);
      });
      nodes.push({
        id: `m-${m.id}`,
        position: { x: 0, y: mainRow * ROW },
        data: { label: `${m.icon ?? ""} ${m.name}`.trim() },
        style: { background: "#fef3c7", border: "1px solid #ca8a04", color: "#713f12", fontWeight: 600 },
      });
      if (subList.length === 0) row += 1;
    });
    return { nodes, edges };
  }, [mains.data, subs, catalogs.data]);

  return (
    <div
      role="group"
      aria-label={t("settings.structure")}
      className="h-[420px] w-full overflow-hidden rounded-lg border border-border"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
