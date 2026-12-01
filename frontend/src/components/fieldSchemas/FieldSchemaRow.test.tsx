import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe } from "jest-axe";
import { FieldSchemaRow } from "./FieldSchemaRow";
import type { FieldSchema } from "../../types/fieldSchema";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { name?: string }) => (opts?.name ? `${key} ${opts.name}` : key),
  }),
}));

const field: FieldSchema = {
  id: "f1",
  subCategoryId: "s1",
  fieldName: "format",
  fieldLabel: "Format",
  fieldType: "select",
  fieldOptions: { values: ["CD", "LP"] },
  isRequired: false,
  isSearchable: true,
  defaultValue: null,
  helpText: null,
  sortOrder: 1,
};

const list = (ui: React.ReactElement) => render(<ul>{ui}</ul>);

describe("FieldSchemaRow", () => {
  it("shows label, key, type and options", () => {
    list(<FieldSchemaRow field={field} onSave={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("Format")).toBeInTheDocument();
    expect(screen.getByText("format")).toBeInTheDocument();
    expect(screen.getByText("customFields.types.select")).toBeInTheDocument();
    expect(screen.getByText("CD, LP")).toBeInTheDocument();
  });

  it("saves an edited label, options and required flag", async () => {
    const onSave = vi.fn();
    list(<FieldSchemaRow field={field} onSave={onSave} onDelete={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "customFields.editLabel Format" }));
    const label = screen.getByLabelText("customFields.label");
    await userEvent.clear(label);
    await userEvent.type(label, "Formato");
    await userEvent.type(screen.getByLabelText("customFields.options"), ", K7, LP");
    await userEvent.click(screen.getByLabelText("customFields.required"));
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSave).toHaveBeenCalledWith({
      fieldLabel: "Formato",
      isRequired: true,
      fieldOptions: { values: ["CD", "LP", "K7"] },
    });
  });

  it("does not allow saving a select without options", async () => {
    list(<FieldSchemaRow field={field} onSave={vi.fn()} onDelete={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "customFields.editLabel Format" }));
    await userEvent.clear(screen.getByLabelText("customFields.options"));
    expect(screen.getByRole("button", { name: "common.save" })).toBeDisabled();
  });

  it("asks for confirmation before deleting", async () => {
    const onDelete = vi.fn();
    list(<FieldSchemaRow field={field} onSave={vi.fn()} onDelete={onDelete} />);
    await userEvent.click(screen.getByRole("button", { name: "customFields.deleteLabel Format" }));
    expect(onDelete).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "customFields.deleteYes" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("has no accessibility violations", async () => {
    const { container } = list(<FieldSchemaRow field={field} onSave={vi.fn()} onDelete={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
