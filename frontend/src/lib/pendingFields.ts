import type { Pending } from "../types/collectorWorkflow";

export type PendingInputKind = "text" | "email" | "url" | "date" | "select";

export interface PendingFieldSpec {
  /** i18n key of the readable field name. */
  labelKey: string;
  input: PendingInputKind;
  options?: readonly string[];
}

export const SUPPLIER_TYPES = [
  "online",
  "physical_store",
  "marketplace",
  "private_seller",
  "auction",
] as const;

const SUPPLIER_TYPE_LABEL_KEYS: Record<string, string> = {
  online: "suppliers.typeOptions.online",
  physical_store: "suppliers.typeOptions.store",
  marketplace: "suppliers.typeOptions.market",
  private_seller: "suppliers.typeOptions.individual",
  auction: "suppliers.typeOptions.other",
};

export function supplierTypeLabelKey(value: string): string {
  return SUPPLIER_TYPE_LABEL_KEYS[value] ?? "suppliers.typeOptions.other";
}

const FIELD_SPECS: Record<string, Record<string, PendingFieldSpec>> = {
  supplier: {
    type: { labelKey: "pending.field.type", input: "select", options: SUPPLIER_TYPES },
    city: { labelKey: "pending.field.city", input: "text" },
    country: { labelKey: "pending.field.country", input: "text" },
    website: { labelKey: "pending.field.website", input: "url" },
    email: { labelKey: "pending.field.email", input: "email" },
  },
  catalog: {
    description: { labelKey: "pending.field.description", input: "text" },
    source_url: { labelKey: "pending.field.sourceUrl", input: "url" },
  },
  catalog_item: {
    region: { labelKey: "pending.field.region", input: "text" },
    manufacturer: { labelKey: "pending.field.manufacturer", input: "text" },
    publisher: { labelKey: "pending.field.publisher", input: "text" },
    release_date: { labelKey: "pending.field.releaseDate", input: "date" },
  },
};

const FALLBACK_SPEC: PendingFieldSpec = { labelKey: "", input: "text" };

export function fieldSpec(entityType: string, field: string): PendingFieldSpec {
  return FIELD_SPECS[entityType]?.[field] ?? { ...FALLBACK_SPEC, labelKey: "" };
}

/** Where the entity can be opened; ``focus`` deep-links to the first missing field. */
export function pendingTarget(p: Pending): string | null {
  const e = p.entity;
  if (!e?.exists) return null;
  const focus = encodeURIComponent(p.missingFields[0] ?? "");
  if (p.entityType === "catalog_item" && e.catalogId) {
    return `/catalogs/${e.catalogId}/items/${p.entityId}?focus=${focus}`;
  }
  if (p.entityType === "catalog") return `/catalogs/${p.entityId}`;
  if (p.entityType === "collection_item" && e.collectionId) {
    return `/collections/${e.collectionId}/items/${p.entityId}?tab=general&focus=${focus}`;
  }
  if (p.entityType === "supplier") return "/suppliers";
  return null;
}

/** The owner's collection-item sheet, when the pending is about a catalog item they own. */
export function ownedItemTarget(p: Pending): string | null {
  const e = p.entity;
  if (p.entityType !== "catalog_item" || !e?.collectionId || !e.collectionItemId) return null;
  return `/collections/${e.collectionId}/items/${e.collectionItemId}?tab=general`;
}

/** ``currentValues`` keys arrive camelCased from the API client. */
export function currentValueOf(p: Pending, field: string): string {
  const camel = field.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  const values = p.entity?.currentValues ?? {};
  return values[field] ?? values[camel] ?? "";
}
