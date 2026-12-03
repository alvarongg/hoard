import { useEffect, useState } from "react";
import type { ItemIdentityValues } from "../components/items/ItemIdentityFields";
import type { PurchaseSourceValue } from "../components/items/PurchaseSourceSelect";
import { cleanValues, type CustomValues } from "../lib/customFields";
import type {
  Authenticity,
  CollectionItem,
  ImprovePart,
  ItemCondition,
  ItemParts,
  PartInput,
} from "../types/item";

const EMPTY_IDENTITY: ItemIdentityValues = {
  serialNumber: "",
  lotNumber: "",
  region: "",
  purchaseDate: "",
  warrantyExpiresOn: "",
};

/** Editable state of the owned-copy page, shared by every tab. */
export interface ItemEditForm {
  condition: ItemCondition;
  setCondition: (v: ItemCondition) => void;
  authenticity: Authenticity;
  setAuthenticity: (v: Authenticity) => void;
  storage: string;
  setStorage: (v: string) => void;
  notes: string;
  setNotes: (v: string) => void;
  variant: string;
  setVariant: (v: string) => void;
  source: PurchaseSourceValue;
  setSource: (v: PurchaseSourceValue) => void;
  toComplete: boolean;
  setToComplete: (v: boolean) => void;
  toImprove: boolean;
  setToImprove: (v: boolean) => void;
  improve: ImprovePart[];
  setImprove: (updater: (cur: ImprovePart[]) => ImprovePart[]) => void;
  partState: PartInput[];
  setPartState: (v: PartInput[]) => void;
  identity: ItemIdentityValues;
  setIdentity: (v: ItemIdentityValues) => void;
  tags: string[];
  setTags: (v: string[]) => void;
  custom: CustomValues;
  setCustom: (v: CustomValues) => void;
  /** Body of the update request for the current values. */
  buildPayload: () => Record<string, unknown>;
}

/** Loads the item and its parts into local state and builds the save payload. */
export function useItemEditForm(
  data: CollectionItem | undefined,
  parts: ItemParts | undefined,
): ItemEditForm {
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
  const [identity, setIdentity] = useState<ItemIdentityValues>(EMPTY_IDENTITY);
  const [tags, setTags] = useState<string[]>([]);
  const [custom, setCustom] = useState<CustomValues>({});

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
    if (!parts) return;
    setPartState(
      parts.parts.map((p) => ({
        key: p.key,
        isPresent: p.isPresent,
        condition: p.condition,
        conditionNotes: p.conditionNotes,
      })),
    );
  }, [parts]);

  const buildPayload = () => ({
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
  });

  return {
    condition, setCondition, authenticity, setAuthenticity, storage, setStorage,
    notes, setNotes, variant, setVariant, source, setSource, toComplete, setToComplete,
    toImprove, setToImprove, improve, setImprove, partState, setPartState,
    identity, setIdentity, tags, setTags, custom, setCustom, buildPayload,
  };
}
