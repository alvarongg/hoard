import { PriceChartingUrlEditor } from "../components/priceHistory/PriceChartingUrlEditor";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Breadcrumb } from "../components/catalog/Breadcrumb";
import { CopiesComparison } from "../components/items/CopiesComparison";
import { ItemAttachments } from "../components/items/ItemAttachments";
import { ItemBadges } from "../components/items/ItemBadges";
import { ItemIdentityFields, type ItemIdentityValues } from "../components/items/ItemIdentityFields";
import { ItemLocationSection } from "../components/locations/ItemLocationSection";
import { ItemRelations } from "../components/items/ItemRelations";
import { CustomFieldsEditor } from "../components/items/CustomFieldsEditor";
import { ItemHistory } from "../components/items/ItemHistory";
import { TagsEditor } from "../components/items/TagsEditor";
import { ItemPhotoManager } from "../components/items/ItemPhotoManager";
import { LoanPanel } from "../components/loans/LoanPanel";
import { MaintenancePanel } from "../components/maintenance/MaintenancePanel";
import { PartsEditor } from "../components/items/PartsEditor";
import { PurchaseSourceSelect, type PurchaseSourceValue } from "../components/items/PurchaseSourceSelect";
import { Button } from "../components/ui/Button";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { Input } from "../components/ui/Input";
import { ItemCover } from "../components/ui/ItemCover";
import { ItemOriginChips } from "../components/items/ItemOriginChips";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { Select, SelectControl } from "../components/ui/Select";
import { useCollection } from "../hooks/useCollection";
import { useCollectionItem } from "../hooks/useCollectionItems";
import { useCollections } from "../hooks/useCollections";
import { useFieldSchemas } from "../hooks/useFieldSchemas";
import { cleanValues, type CustomValues } from "../lib/customFields";
import { CONDITIONS, CONDITION_KEYS, partName } from "../lib/parts";
import { uploadUrl } from "../services/imagesApi";
import type { Authenticity, ImprovePart, ItemCondition, PartInput } from "../types/item";

const AUTHENTICITY: Authenticity[] = ["original", "repro", "bootleg"];

/** Page of one owned copy: details, parts (advanced), goals, photos and collections. */
export function CollectionItemPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { collectionId = "", itemId = "" } = useParams<{ collectionId: string; itemId: string }>();
  const collection = useCollection(collectionId);
  const all = useCollections();
  const { item, parts, update, updateParts, addToCollection, removeFromCollection, remove } =
    useCollectionItem(itemId);
  const data = item.data;

  const [condition, setCondition] = useState<ItemCondition>("good");
  const [authenticity, setAuthenticity] = useState<Authenticity>("original");
  const [storage, setStorage] = useState("");
  const [notes, setNotes] = useState("");
  const [variant, setVariant] = useState("");
  const [source, setSource] = useState<PurchaseSourceValue>({});
  const [toComplete, setToComplete] = useState(false);
  const [toImprove, setToImprove] = useState(false);
  const [improve, setImprove] = useState<ImprovePart[]>([]);
  const [partState, setPartState] = useState<PartInput[]>([]);
  const [identity, setIdentity] = useState<ItemIdentityValues>({
    serialNumber: "",
    lotNumber: "",
    region: "",
    purchaseDate: "",
    warrantyExpiresOn: "",
  });
  const [target, setTarget] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [custom, setCustom] = useState<CustomValues>({});
  const fieldSchemas = useFieldSchemas(data?.subCategoryId);

  useEffect(() => {
    if (!data) return;
    setCondition(data.condition);
    setAuthenticity(data.authenticity ?? (data.isAuthentic ? "original" : "bootleg"));
    setStorage(data.storageLocation ?? "");
    setNotes(data.notes ?? "");
    setVariant(data.variantDescription ?? "");
    setSource({ supplierId: data.supplierId, acquisitionSource: data.acquisitionSource ?? undefined });
    setToComplete(Boolean(data.toComplete));
    setToImprove(Boolean(data.toImprove));
    setImprove(data.improveParts ?? []);
    setIdentity({
      serialNumber: data.serialNumber ?? "",
      lotNumber: data.lotNumber ?? "",
      region: data.region ?? "",
      purchaseDate: data.purchaseDate ?? "",
      warrantyExpiresOn: data.warrantyExpiresOn ?? "",
    });
    setTags(data.tags ?? []);
    setCustom(data.customFields ?? {});
  }, [data]);

  useEffect(() => {
    if (parts.data) {
      setPartState(
        parts.data.parts.map((p) => ({
          key: p.key,
          isPresent: p.isPresent,
          condition: p.condition,
          conditionNotes: p.conditionNotes,
        })),
      );
    }
  }, [parts.data]);

  if (item.isLoading) {
    return (
      <main>
        <LoadingSpinner />
      </main>
    );
  }
  if (item.error || !data) {
    return (
      <main>
        <ErrorMessage message={t("errors.loadFailed")} onRetry={() => item.refetch()} />
      </main>
    );
  }

  const template = (parts.data?.parts ?? []).map((p) => ({
    key: p.key,
    nameEs: p.nameEs,
    nameEn: p.nameEn,
    role: p.role,
    retired: p.retired,
  }));
  const collections = all.data ?? [];
  const holding = collections.filter((c) => (data.collectionIds ?? []).includes(c.id));
  const others = collections.filter((c) => !(data.collectionIds ?? []).includes(c.id));
  const flash = (m: string) => setMessage(m);

  const save = () => {
    update.mutate(
      {
        condition,
        authenticity,
        storageLocation: storage || undefined,
        notes: notes || undefined,
        variantDescription: variant || null,
        serialNumber: identity.serialNumber.trim() || null,
        lotNumber: identity.lotNumber.trim() || null,
        region: identity.region.trim() || null,
        purchaseDate: identity.purchaseDate || null,
        warrantyExpiresOn: identity.warrantyExpiresOn || null,
        toComplete,
        toImprove,
        improveParts: toImprove ? improve : [],
        tags,
        customFields: cleanValues(custom),
        ...(source.supplierId ? { supplierId: source.supplierId } : {}),
        ...(source.purchaseSource ? { purchaseSource: source.purchaseSource } : {}),
        ...(source.acquisitionSource ? { acquisitionSource: source.acquisitionSource } : {}),
      },
      { onSuccess: () => flash(t("itemPage.saved")) },
    );
  };

  const toggleImprove = (key: string, on: boolean) =>
    setImprove((cur) => (on ? [...cur, { key, targetCondition: null }] : cur.filter((p) => p.key !== key)));

  return (
    <main className="w-full">
      <Breadcrumb
        items={[
          { label: t("navigation.collections"), to: "/collections" },
          { label: collection.data?.name ?? "…", to: `/collections/${collectionId}` },
          { label: data.catalogTitle ?? data.catalogItemId },
        ]}
      />
      <div className="mt-3 flex flex-wrap items-start gap-4">
        <ItemCover
          src={data.primaryImagePath ? uploadUrl(data.primaryImagePath) : data.catalogCoverImageUrl}
          fallbackSrc={
            data.primaryImagePath ? data.catalogCoverImageUrl : data.catalogCoverFallbackUrl
          }
          title={data.catalogTitle ?? ""}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-content">{data.catalogTitle}</h1>
          {data.catalogName && <p className="text-sm text-content-muted">{data.catalogName}</p>}
          <ItemOriginChips origin={data.origin} className="mt-1" />
          <ItemBadges item={data} />
          <p role="status" className="mt-2 text-sm text-success-fg">
            {message}
          </p>
        </div>
      </div>

      <CopiesComparison itemId={itemId} collectionId={collectionId} />

      <section aria-labelledby="item-details" className="mt-6 rounded-lg border border-border p-4">
        <h2 id="item-details" className="text-lg font-semibold">
          {t("itemPage.details")}
        </h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Select
            label={t("items.condition")}
            value={condition}
            onChange={(e) => setCondition(e.target.value as ItemCondition)}
            options={CONDITIONS.map((c) => ({ value: c, label: t(CONDITION_KEYS[c]) }))}
          />
          <Select
            label={t("parts.authenticity.label")}
            value={authenticity}
            onChange={(e) => setAuthenticity(e.target.value as Authenticity)}
            options={AUTHENTICITY.map((a) => ({ value: a, label: t(`parts.authenticity.${a}`) }))}
          />
          <Input label={t("items.storage")} value={storage} onChange={(e) => setStorage(e.target.value)} />
          <Input label={t("itemPage.edition")} value={variant} onChange={(e) => setVariant(e.target.value)} />
          <Input label={t("items.notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="md:col-span-2">
            <PurchaseSourceSelect value={source} onChange={setSource} />
          </div>
        </div>
        <div className="mt-3">
          <ItemIdentityFields values={identity} onChange={setIdentity} />
        </div>
        {data.supplierName && (
          <p className="mt-2 text-sm text-content-muted">
            {t("parts.source.label")}: {data.supplierName}
          </p>
        )}
      </section>

      <ItemLocationSection itemId={itemId} locationId={data.locationId} />

      <section aria-labelledby="item-tags" className="mt-6 rounded-lg border border-border p-4">
        <h2 id="item-tags" className="text-lg font-semibold">
          {t("tags.title")}
        </h2>
        <div className="mt-3">
          <TagsEditor tags={tags} onChange={setTags} />
        </div>
      </section>

      {(fieldSchemas.data ?? []).length > 0 && (
        <section aria-labelledby="item-custom" className="mt-6 rounded-lg border border-border p-4">
          <h2 id="item-custom" className="text-lg font-semibold">
            {t("customFields.title")}
          </h2>
          <div className="mt-3">
            <CustomFieldsEditor fields={fieldSchemas.data ?? []} values={custom} onChange={setCustom} />
          </div>
        </section>
      )}

      <section aria-labelledby="item-goals" className="mt-6 rounded-lg border border-border p-4">
        <h2 id="item-goals" className="text-lg font-semibold">
          {t("itemPage.goals")}
        </h2>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={toComplete} onChange={(e) => setToComplete(e.target.checked)} />
          {t("itemPage.markIncomplete")}
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={toImprove} onChange={(e) => setToImprove(e.target.checked)} />
          {t("itemPage.markImprove")}
        </label>
        {toImprove && (
          <ul className="mt-2 flex flex-col gap-2 pl-6">
            {template.map((p) => {
              const sel = improve.find((i) => i.key === p.key);
              const name = partName(t, p.key, p.nameEs);
              return (
                <li key={p.key} className="flex flex-wrap items-center gap-3 text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={Boolean(sel)}
                      onChange={(e) => toggleImprove(p.key, e.target.checked)}
                    />
                    {t("itemPage.improvePart", { part: name })}
                  </label>
                  {sel && (
                    <SelectControl
                      aria-label={t("itemPage.targetOf", { part: name })}
                      value={sel.targetCondition ?? ""}
                      onChange={(e) =>
                        setImprove((cur) =>
                          cur.map((i) =>
                            i.key === p.key
                              ? { ...i, targetCondition: (e.target.value || null) as ItemCondition | null }
                              : i,
                          ),
                        )
                      }
                      className="rounded-md border border-border-strong px-2 py-1 text-sm"
                    >
                      <option value="">{t("itemPage.noTarget")}</option>
                      {CONDITIONS.map((c) => (
                        <option key={c} value={c}>
                          {t(CONDITION_KEYS[c])}
                        </option>
                      ))}
                    </SelectControl>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-3">
          <Button onClick={save} isLoading={update.isPending}>
            {t("common.save")}
          </Button>
        </div>
      </section>

      <section aria-labelledby="item-parts" className="mt-6">
        <h2 id="item-parts" className="sr-only">
          {t("parts.title")}
        </h2>
        {parts.isLoading ? (
          <LoadingSpinner />
        ) : (
          <>
            <PartsEditor template={template} value={partState} onChange={setPartState} />
            <div className="mt-3">
              <Button
                onClick={() =>
                  updateParts.mutate(partState, { onSuccess: () => flash(t("itemPage.partsSaved")) })
                }
                isLoading={updateParts.isPending}
              >
                {t("itemPage.saveParts")}
              </Button>
            </div>
          </>
        )}
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <ItemAttachments itemId={itemId} />
        <ItemRelations itemId={itemId} />
      </div>

      <div className="mt-6">
        <ItemPhotoManager itemId={itemId} partKeys={template.map((p) => p.key)} />
      </div>

      <section aria-labelledby="item-collections" className="mt-6 rounded-lg border border-border p-4">
        <h2 id="item-collections" className="text-lg font-semibold">
          {t("itemPage.collections")}
        </h2>
        <ul className="mt-2 flex flex-col gap-1">
          {holding.map((c) => (
            <li key={c.id} className="flex items-center gap-3 text-sm">
              <span>{c.name}</span>
              {holding.length > 1 && (
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => removeFromCollection.mutate(c.id)}
                  aria-label={t("itemPage.removeFrom", { name: c.name })}
                >
                  {t("itemPage.remove")}
                </Button>
              )}
            </li>
          ))}
        </ul>
        {others.length > 0 && (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Select
              label={t("itemPage.addTo")}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="—"
              options={others.map((c) => ({ value: c.id, label: c.name }))}
            />
            <Button
              type="button"
              disabled={!target}
              onClick={() => addToCollection.mutate(target, { onSuccess: () => setTarget("") })}
            >
              {t("itemPage.add")}
            </Button>
          </div>
        )}
        <div className="mt-4 border-t border-border pt-3">
          {confirmDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-danger-fg">{t("itemPage.deleteConfirm")}</span>
              <Button
                variant="danger"
                onClick={() =>
                  remove.mutate(undefined, { onSuccess: () => navigate(`/collections/${collectionId}`) })
                }
              >
                {t("itemPage.deleteYes")}
              </Button>
              <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                {t("common.cancel")}
              </Button>
            </div>
          ) : (
            <Button variant="danger" onClick={() => setConfirmDelete(true)}>
              {t("itemPage.deleteCopy")}
            </Button>
          )}
        </div>
      </section>

      <PriceChartingUrlEditor kind="collection" targetId={itemId} />
      <LoanPanel collectionItemId={itemId} />
      <MaintenancePanel collectionItemId={itemId} />
      <section aria-labelledby="item-history" className="mt-6 rounded-lg border border-border p-4">
        <h2 id="item-history" className="text-lg font-semibold">
          {t("history.title")}
        </h2>
        <div className="mt-3">
          <ItemHistory itemId={itemId} />
        </div>
      </section>
    </main>
  );
}
