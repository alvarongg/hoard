import { describe, expect, it, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { MotionProvider } from "../motion";
import { Table, type TableColumn } from "./Table";
import { REDUCE_MOTION_STORAGE_KEY } from "../../lib/motion";

interface Row {
  id: number;
  name: string;
}
const columns: TableColumn<Row>[] = [
  { key: "name", header: "Name", accessor: (r) => r.name },
];
const makeRows = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({ id: i, name: `Row ${i}` }));

function renderTable(rows: Row[]) {
  return render(
    <MotionProvider>
      <Table caption="demo" columns={columns} rows={rows} />
    </MotionProvider>,
  );
}

describe("Table row motion", () => {
  beforeEach(() => localStorage.clear());

  it("renders every row for small and large tables", () => {
    const { unmount } = renderTable(makeRows(5));
    expect(screen.getAllByRole("row")).toHaveLength(6);
    unmount();
    renderTable(makeRows(120));
    expect(screen.getAllByRole("row")).toHaveLength(121);
  });

  it("does not mount per-row motion above 60 rows", () => {
    const { container } = renderTable(makeRows(80));
    expect(container.querySelectorAll("tbody tr[style]")).toHaveLength(0);
  });

  it("is accessible under reduced motion", async () => {
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "1");
    const { container } = renderTable(makeRows(3));
    expect(await axe(container)).toHaveNoViolations();
  });
});
