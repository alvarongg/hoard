import { useTranslation } from "react-i18next";
import { MyItemsSearch } from "../components/search/MyItemsSearch";

/** Search across every copy the user owns, in every collection. */
export function MyItemsSearchPage() {
  const { t } = useTranslation();
  return (
    <main>
      <h1 className="mb-4 text-2xl font-bold text-content">{t("mySearch.title")}</h1>
      <MyItemsSearch />
    </main>
  );
}
