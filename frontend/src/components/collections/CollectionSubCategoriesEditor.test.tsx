import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { CollectionSubCategoriesEditor } from "./CollectionSubCategoriesEditor";
import type { SubCategory } from "../../types/category";
import type { Catalog } from "../../types/catalog";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { count?: number }) =>
      opts?.count !== undefined ? `${key}:${opts.count}` : key,
  }),
}));

const subs = [
  { id: "s1", mainCategoryId: "m1", name: "Famicom" },
  { id: "s2", mainCategoryId: "m1", name: "Famicom Disk System" },
] as unknown as SubCategory[];

const catalogs = [
  { id: "c1", subCategoryId: "s1", name: "Famicom Games", isActive: true },
  { id: "c2", subCategoryId: "s2", name: "FDS Games", isActive: true },
] as unknown as Catalog[];

function setup(onSave = vi.fn()) {
  render(
    <CollectionSubCategoriesEditor
      currentIds={["s1"]}
      subCategories={subs}
      catalogs={catalogs}
      onSave={onSave}
      onCancel={vi.fn()}
      isSaving={false}
    />,
  );
  return onSave;
}

describe("CollectionSubCategoriesEditor", () => {
  it("starts with the saved sub-categories checked", () => {
    setup();
    expect(screen.getByRole("checkbox", { name: "Famicom" })).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Famicom Disk System" }),
    ).not.toBeChecked();
  });

  it("previews only the catalogs of newly added sub-categories", async () => {
    setup();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Famicom Disk System" }),
    );
    expect(screen.getByText("FDS Games")).toBeInTheDocument();
    expect(screen.queryByText("Famicom Games")).not.toBeInTheDocument();
  });

  it("warns that items are kept when a sub-category is removed", async () => {
    setup();
    await userEvent.click(screen.getByRole("checkbox", { name: "Famicom" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "collections.form.removeSubCategoryWarning:1",
    );
  });

  it("saves the selected ids", async () => {
    const onSave = setup();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Famicom Disk System" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSave).toHaveBeenCalledWith(["s1", "s2"]);
  });

  it("does not save with nothing selected", async () => {
    const onSave = setup();
    await userEvent.click(screen.getByRole("checkbox", { name: "Famicom" }));
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <CollectionSubCategoriesEditor
        currentIds={["s1"]}
        subCategories={subs}
        catalogs={catalogs}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        isSaving={false}
      />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
