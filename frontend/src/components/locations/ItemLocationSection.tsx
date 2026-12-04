import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatedCollapse } from "../motion";
import { Button } from "../ui/Button";
import { ErrorMessage } from "../ui/ErrorMessage";
import { LocationPicker } from "./LocationPicker";
import { useLocationMutations, useLocationTree } from "../../hooks/useLocations";
import { flattenLocations } from "../../lib/locationTree";

interface ItemLocationSectionProps {
  itemId: string;
  locationId: string | null | undefined;
}

/** Where an owned copy is stored: current path (linked), change, remove, create inline. */
export function ItemLocationSection({ itemId, locationId }: ItemLocationSectionProps) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const tree = useLocationTree();
  const { create, moveItems } = useLocationMutations();
  const options = flattenLocations(tree.data ?? []);
  const current = options.find((o) => o.id === locationId) ?? null;

  const assign = (target: string | null) =>
    moveItems.mutate({ itemIds: [itemId], locationId: target }, { onSuccess: () => setPicking(false) });
  const createAndAssign = (name: string, parentId: string | null) =>
    create.mutate({ name, parentId }, { onSuccess: (node) => assign(node.id) });

  return (
    <section aria-labelledby="item-location" className="mt-6 rounded-lg border border-border p-4">
      <h2 id="item-location" className="text-lg font-semibold">{t("locations.itemSection.title")}</h2>
      <p className="mt-2 text-sm" aria-live="polite">
        {current && locationId ? (
          <>
            {t("locations.itemSection.current")}{" "}
            <Link className="text-accent-fg hover:underline" to={`/locations/${locationId}`}>
              {current.label}
            </Link>
          </>
        ) : (
          <span className="text-content-muted">{t("locations.itemSection.none")}</span>
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="secondary" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
          {current ? t("locations.itemSection.change") : t("locations.itemSection.choose")}
        </Button>
        {current && (
          <Button requiresWrite type="button" variant="secondary" isLoading={moveItems.isPending} onClick={() => assign(null)}>
            {t("locations.itemSection.remove")}
          </Button>
        )}
      </div>
      <AnimatedCollapse open={picking}>
        <div className="mt-3">
          <LocationPicker
            options={options}
            value={locationId ?? null}
            onSelect={assign}
            onCreate={createAndAssign}
            isCreating={create.isPending}
            onCancel={() => setPicking(false)}
          />
        </div>
      </AnimatedCollapse>
      {(moveItems.isError || create.isError) && <ErrorMessage message={t("common.error")} />}
    </section>
  );
}
