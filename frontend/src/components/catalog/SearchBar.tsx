import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SORTS, type SearchState, type SortKey, withFilterChange } from "../../lib/catalogSearchState";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";

interface SearchBarProps {
  state: SearchState;
  placeholder: string;
  onChange: (next: SearchState) => void;
}

const SORT_LABEL: Record<SortKey, string> = {
  relevance: "relevance",
  title: "title",
  year_desc: "yearDesc",
  year_asc: "yearAsc",
  recent: "recent",
};

/** Text search (debounced into the URL) + sort selector. */
export function SearchBar({ state, placeholder, onChange }: SearchBarProps) {
  const { t } = useTranslation();
  const [text, setText] = useState(state.q);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => setText(state.q), [state.q]);
  useEffect(() => {
    if (text === latest.current.q) return;
    const id = setTimeout(() => onChange(withFilterChange(latest.current, { q: text.trim() })), 350);
    return () => clearTimeout(id);
  }, [text, onChange]);

  return (
    <form
      role="search"
      className="grid gap-3 sm:grid-cols-[1fr_14rem]"
      onSubmit={(e) => {
        e.preventDefault();
        onChange(withFilterChange(state, { q: text.trim() }));
      }}
    >
      <Input
        label={t("common.search")}
        type="search"
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Select
        label={t("catalogUx.sort.label")}
        value={state.sort}
        onChange={(e) => onChange({ ...state, sort: e.target.value as SortKey, page: 1 })}
        options={SORTS.map((s) => ({ value: s, label: t(`catalogUx.sort.${SORT_LABEL[s]}`) }))}
      />
    </form>
  );
}
