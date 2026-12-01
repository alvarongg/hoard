import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { fetchApi } from "../../services/api";
import type { CollectionItem } from "../../types/item";
import { ItemBadges } from "../items/ItemBadges";

/** Copies marked "Incompleto" / "A mejorar": what is missing or to improve, with a link to each. */
export function GoalCopies() {
  const { t } = useTranslation();
  const goals = useQuery<CollectionItem[], Error>({
    queryKey: ["items", "goals"],
    queryFn: () => fetchApi<CollectionItem[]>("/items?goals=true"),
  });
  const list = goals.data ?? [];
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="goal-copies-title" className="rounded-lg border border-gray-200 bg-white p-4">
      <h2 id="goal-copies-title" className="text-lg font-semibold text-gray-900">
        {t("wishlist.goals.title")}
      </h2>
      <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((item) => (
          <li key={item.id} className="rounded border border-gray-200 p-3">
            <Link
              to={`/collections/${item.collectionId}/items/${item.id}`}
              className="font-medium text-blue-700 hover:underline"
            >
              {item.catalogTitle}
            </Link>
            <ItemBadges item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
