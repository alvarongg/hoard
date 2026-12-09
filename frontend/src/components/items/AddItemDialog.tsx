import { useEffect, useState } from "react";
import { useCanWrite } from "../../hooks/useCanWrite";
import { useTranslation } from "react-i18next";
import { useCatalogItemSearch, useItemComponents, useVariants } from "../../hooks/useCatalogSearch";
import { useCollectionItems } from "../../hooks/useCollectionItems";
import { CONDITIONS, CONDITION_KEYS } from "../../lib/parts";
import { PAGE_SIZE, emptyState, type SearchState } from "../../lib/catalogSearchState";
import type { CatalogSearchCard } from "../../types/catalogSearch";
import type {
  Authenticity,
  CollectionItem,
  CollectionItemCreate,
  ItemCondition,
  PartInput,
} from "../../types/item";
import { CatalogFilters } from "../catalog/CatalogFilters";
import { Pagination } from "../catalog/Pagination";
import { SearchBar } from "../catalog/SearchBar";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { ErrorMessage } from "../ui/ErrorMessage";
import { Input } from "../ui/Input";
import { ItemCover } from "../ui/ItemCover";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { Modal } from "../ui/Modal";
import { Select } from "../ui/Select";
import { CustomFieldsEditor } from "./CustomFieldsEditor";
import { DuplicateNotice } from "./DuplicateNotice";
import { PartsPicker } from "./PartsPicker";
import { useCatalog } from "../../hooks/useCatalog";
import { useFieldSchemas } from "../../hooks/useFieldSchemas";
import { cleanValues, type CustomValues } from "../../lib/customFields";
import { PurchaseSourceSelect, type PurchaseSourceValue } from "./PurchaseSourceSelect";
import { describeApiError, isOtherCategoryError } from "../../lib/apiErrors";
import { useCollection } from "../../hooks/useCollection";
import { ConvertToMultiCategory } from "./ConvertToMultiCategory";
import type { Collection } from "../../types/collection";

interface AddItemDialogProps {
  collectionId: string;
  isOpen: boolean;
  onClose: () => void;
  onAdded?: (item: CollectionItem) => void;
}

const AUTHENTICITY: Authenticity[] = ["original", "repro", "bootleg"];
const CURRENCIES = ["USD", "ARS"];

/**
 * "Agregar ítem": search the collection's catalogs with photos and filters, then a short form
 * (simple mode) or the full per-part form (advanced mode).
 */
export function AddItemDialog({ collectionId, isOpen, onClose, onAdded }: AddItemDialogProps) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<CatalogSearchCard | null>(null);
  const [search, setSearch] = useState<SearchState>(emptyState());
  const [advanced, setAdvanced] = useState(false);

  const close = () => {
    setPicked(null);
    setSearch(emptyState());
    setAdvanced(false);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={close} title={t("addItem.title")} wide>
      {picked ? (
        <ItemFormStep
          key={picked.id}
          collectionId={collectionId}
          card={picked}
          advanced={advanced}
          onAdvanced={setAdvanced}
          onBack={() => setPicked(null)}
          onDone={(item) => {
            onAdded?.(item);
            close();
          }}
        />
      ) : (
        <SearchStep collectionId={collectionId} state={search} onState={setSearch} onPick={setPicked} />
      )}
    </Modal>
  );
}

/** Category name of a card a single-category collection cannot take; null when it can. */
function otherCategoryOf(collection: Collection | undefined, card: CatalogSearchCard): string | null {
  if (collection?.collectionType !== "single_category") return null;
  if (!collection.mainCategoryId || !card.mainCategoryId) return null;
  return collection.mainCategoryId === card.mainCategoryId ? null : (card.mainCategoryName ?? "?");
}

function SearchStep({
  collectionId,
  state,
  onState,
  onPick,
}: {
  collectionId: string;
  state: SearchState;
  onState: (s: SearchState) => void;
  onPick: (c: CatalogSearchCard) => void;
}) {
  const { t } = useTranslation();
  const canWrite = useCanWrite();
  // Not scoped to the collection's catalogs: picking an item links its catalog automatically.
  const search = useCatalogItemSearch(state, undefined, undefined, { group: false });
  const { data: collection } = useCollection(collectionId);

  return (
    <div>
      <p className="text-sm text-content-muted">{t("addItem.searchHint")}</p>
      <div className="mt-3">
        <SearchBar state={state} placeholder={t("catalogUx.searchInCatalog")} onChange={onState} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <div role="group" aria-label={t("catalogUx.filters.title")} className="max-h-[60vh] overflow-y-auto">
          <CatalogFilters state={state} data={search.data} mode="global" onChange={onState} />
        </div>
        <section aria-label={t("addItem.results")} aria-busy={search.isFetching}>
          {search.isLoading && <LoadingSpinner />}
          {search.error && (
            <ErrorMessage message={t("errors.loadFailed")} onRetry={() => search.refetch()} />
          )}
          {search.data &&
            (search.data.items.length === 0 ? (
              <EmptyState title={t("items.empty")} />
            ) : (
              <>
                <p role="status" className="mb-2 text-sm text-content-muted">
                  {t("catalogUx.resultsCount", { count: search.data.total })}
                </p>
                <ul className="grid max-h-[55vh] grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {search.data.items.map((card) => {
                    const blocked = otherCategoryOf(collection, card);
                    return (
                    <li key={card.id}>
                      <button
                        type="button"
                        onClick={() => onPick(card)}
                        disabled={blocked !== null || !canWrite}
                        aria-label={t("addItem.pick", { title: card.title })}
                        title={blocked ? t("addItem.otherCategory", { category: blocked }) : undefined}
                        className="flex h-full w-full flex-col gap-1 rounded-lg border border-border p-2 text-left hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <ItemCover
                          src={card.coverLocalUrl ?? card.coverUrl}
                          fallbackSrc={card.coverLocalUrl ? card.coverUrl : null}
                          title={card.title}
                          size="fluid"
                        />
                        <span className="line-clamp-2 text-sm font-semibold">{card.title}</span>
                        <span className="truncate text-xs text-content-muted">
                          {[card.region ?? card.country, card.releaseYear, card.variation]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {blocked && (
                          <span className="text-xs text-danger-fg">
                            {t("addItem.otherCategory", { category: blocked })}
                          </span>
                        )}
                      </button>
                    </li>
                    );
                  })}
                </ul>
                <Pagination
                  page={state.page}
                  total={search.data.total}
                  pageSize={PAGE_SIZE}
                  onPage={(page) => onState({ ...state, page })}
                />
              </>
            ))}
        </section>
      </div>
    </div>
  );
}

function ItemFormStep({
  collectionId,
  card,
  advanced,
  onAdvanced,
  onBack,
  onDone,
}: {
  collectionId: string;
  card: CatalogSearchCard;
  advanced: boolean;
  onAdvanced: (v: boolean) => void;
  onBack: () => void;
  onDone: (item: CollectionItem) => void;
}) {
  const { t } = useTranslation();
  const { addItem } = useCollectionItems(collectionId);
  const [editionId, setEditionId] = useState(card.id);
  const [condition, setCondition] = useState<ItemCondition>("good");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [source, setSource] = useState<PurchaseSourceValue>({});
  const [authenticity, setAuthenticity] = useState<Authenticity>("original");
  const [parts, setParts] = useState<PartInput[]>([]);
  const [partsTouched, setPartsTouched] = useState(false);
  const [country, setCountry] = useState("");
  const [storage, setStorage] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [otherCategory, setOtherCategory] = useState(false);
  const [custom, setCustom] = useState<CustomValues>({});
  const catalog = useCatalog(card.catalogId);
  const fieldSchemas = useFieldSchemas(catalog.data?.subCategoryId);

  const variants = useVariants(advanced ? card.id : undefined);
  const template = useItemComponents(editionId);
  const templateParts = template.data?.components;

  // Defaults come from the effective template; re-seed when the edition changes.
  useEffect(() => {
    if (templateParts) {
      setParts(
        templateParts.map((p) => ({
          key: p.key,
          isPresent: p.default,
          condition: p.default ? "good" : null,
        })),
      );
      setPartsTouched(false);
    }
  }, [templateParts]);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setOtherCategory(false);
    const body: CollectionItemCreate = {
      catalogItemId: advanced ? editionId : card.id,
      condition,
      authenticity,
      purchaseCurrency: currency,
      ...(price ? { purchasePrice: Number(price) } : {}),
      ...(source.supplierId ? { supplierId: source.supplierId } : {}),
      ...(source.purchaseSource ? { purchaseSource: source.purchaseSource } : {}),
      ...(source.acquisitionSource ? { acquisitionSource: source.acquisitionSource } : {}),
    };
    const customFields = cleanValues(custom);
    if (Object.keys(customFields).length > 0) body.customFields = customFields;
    if ((advanced || partsTouched) && parts.length > 0) body.parts = parts;
    if (advanced) {
      if (country) body.countryOfOrigin = country.toUpperCase();
      if (storage) body.storageLocation = storage;
      if (purchaseDate) body.purchaseDate = purchaseDate;
      if (notes) body.notes = notes;
    }
    addItem.mutate(body, {
      onSuccess: onDone,
      onError: (err) => {
        setError(describeApiError(err, t, t("addItem.error")));
        setOtherCategory(isOtherCategoryError(err));
      },
    });
  };

  const editions = (variants.data ?? []).map((v) => ({
    value: v.id,
    label: [v.region ?? v.country, v.releaseYear, v.variation].filter(Boolean).join(" · ") || v.title,
  }));

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" aria-label={t("addItem.formLabel")}>
      <div className="flex items-center gap-3">
        <ItemCover
          src={card.coverLocalUrl ?? card.coverUrl}
          fallbackSrc={card.coverLocalUrl ? card.coverUrl : null}
          title={card.title}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{card.title}</p>
          <p className="truncate text-sm text-content-muted">
            {[card.catalogName, card.region ?? card.country, card.releaseYear]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Button requiresWrite type="button" variant="secondary" onClick={onBack}>
          {t("addItem.change")}
        </Button>
      </div>

      <DuplicateNotice
        collectionId={collectionId}
        catalogItemId={advanced ? editionId : card.id}
        onShared={onDone}
      />

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={advanced} onChange={(e) => onAdvanced(e.target.checked)} />
        {t("addItem.advanced")}
      </label>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Select
          label={t("items.condition")}
          value={condition}
          onChange={(e) => setCondition(e.target.value as ItemCondition)}
          options={CONDITIONS.map((c) => ({ value: c, label: t(CONDITION_KEYS[c]) }))}
        />
        <Input
          label={t("items.price")}
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
        <Select
          label={t("addItem.currency")}
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          options={CURRENCIES.map((c) => ({ value: c, label: c }))}
        />
        <Select
          label={t("parts.authenticity.label")}
          value={authenticity}
          onChange={(e) => setAuthenticity(e.target.value as Authenticity)}
          options={AUTHENTICITY.map((a) => ({ value: a, label: t(`parts.authenticity.${a}`) }))}
        />
        <div className="md:col-span-2">
          <PurchaseSourceSelect value={source} onChange={setSource} />
        </div>
      </div>

      {(fieldSchemas.data ?? []).length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{t("customFields.title")}</legend>
          <CustomFieldsEditor fields={fieldSchemas.data ?? []} values={custom} onChange={setCustom} />
        </fieldset>
      )}

      {template.isLoading && <LoadingSpinner />}
      {templateParts && (
        <PartsPicker
          open={advanced}
          template={templateParts.map((p) => ({
            key: p.key,
            nameEs: p.nameEs,
            nameEn: p.nameEn,
            role: p.role,
          }))}
          value={parts}
          onChange={(next) => {
            setParts(next);
            setPartsTouched(true);
          }}
        />
      )}

      {advanced && (
        <div className="flex flex-col gap-3">
          {editions.length > 1 && (
            <Select
              label={t("addItem.edition")}
              value={editionId}
              onChange={(e) => setEditionId(e.target.value)}
              options={editions}
            />
          )}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Input
              label={t("addItem.country")}
              maxLength={2}
              value={country}
              onChange={(e) => setCountry(e.target.value)}
            />
            <Input label={t("items.storage")} value={storage} onChange={(e) => setStorage(e.target.value)} />
            <Input
              label={t("addItem.purchaseDate")}
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
            />
            <Input label={t("items.notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger-fg">
          {error}
        </p>
      )}
      {otherCategory && (
        <ConvertToMultiCategory collectionId={collectionId} onConverted={() => submit()} />
      )}
      <div className="flex justify-end gap-2">
        <Button requiresWrite type="button" variant="secondary" onClick={onBack}>
          {t("addItem.change")}
        </Button>
        <Button requiresWrite type="submit" isLoading={addItem.isPending}>
          {t("addItem.submit")}
        </Button>
      </div>
    </form>
  );
}
