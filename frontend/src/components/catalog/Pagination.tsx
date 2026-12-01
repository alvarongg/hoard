import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";

interface PaginationProps {
  page: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
}

export function Pagination({ page, total, pageSize, onPage }: PaginationProps) {
  const { t } = useTranslation();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav
      aria-label={t("catalogUx.pagination.label")}
      className="mt-6 flex items-center justify-center gap-3"
    >
      <Button variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {t("catalogUx.pagination.prev")}
      </Button>
      <span aria-live="polite" className="text-sm">
        {t("catalogUx.pagination.status", { current: page, total: pages })}
      </span>
      <Button variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {t("catalogUx.pagination.next")}
      </Button>
    </nav>
  );
}
