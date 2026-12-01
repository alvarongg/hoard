import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

/** Header box: sends the text to the owned-items search page. */
export function HeaderSearch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  return (
    <form
      role="search"
      aria-label={t("mySearch.header")}
      onSubmit={(e) => {
        e.preventDefault();
        const text = q.trim();
        navigate(text ? `/my-items?q=${encodeURIComponent(text)}` : "/my-items");
        setQ("");
      }}
    >
      <label htmlFor="header-search" className="sr-only">
        {t("mySearch.header")}
      </label>
      <input
        id="header-search"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("mySearch.headerPlaceholder")}
        className="w-40 rounded border border-border bg-surface px-2 py-1 text-sm lg:w-56"
      />
    </form>
  );
}
