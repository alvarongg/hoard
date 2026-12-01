import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe } from "jest-axe";
import { CustomFieldsEditor } from "./CustomFieldsEditor";
import type { FieldSchema } from "../../types/fieldSchema";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const make = (over: Partial<FieldSchema>): FieldSchema => ({
  id: over.fieldName ?? "f",
  subCategoryId: "s",
  fieldName: "f",
  fieldLabel: "Field",
  fieldType: "text",
  fieldOptions: null,
  isRequired: false,
  isSearchable: true,
  defaultValue: null,
  helpText: null,
  sortOrder: 0,
  ...over,
});

const FIELDS: FieldSchema[] = [
  make({ fieldName: "serial_no", fieldLabel: "Serial", fieldType: "text", isRequired: true }),
  make({ fieldName: "year", fieldLabel: "Year", fieldType: "number" }),
  make({ fieldName: "bought", fieldLabel: "Bought", fieldType: "date" }),
  make({ fieldName: "signed", fieldLabel: "Signed", fieldType: "boolean" }),
  make({
    fieldName: "format",
    fieldLabel: "Format",
    fieldType: "select",
    fieldOptions: { values: ["CD", "LP"] },
  }),
];

describe("CustomFieldsEditor", () => {
  it("renders nothing without definitions", () => {
    const { container } = render(<CustomFieldsEditor fields={[]} values={{}} onChange={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows stored values and marks required fields", () => {
    render(
      <CustomFieldsEditor
        fields={FIELDS}
        values={{ serialNo: "A1", year: 1999, signed: true, format: "LP" }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Serial *")).toHaveValue("A1");
    expect(screen.getByLabelText("Year")).toHaveValue(1999);
    expect(screen.getByLabelText("Signed")).toBeChecked();
    expect(screen.getByLabelText("Format")).toHaveValue("LP");
  });

  it("emits text under the camelCased key", async () => {
    const onChange = vi.fn();
    render(<CustomFieldsEditor fields={FIELDS.slice(0, 1)} values={{}} onChange={onChange} />);
    await userEvent.type(screen.getByLabelText("Serial *"), "Z");
    expect(onChange).toHaveBeenLastCalledWith({ serialNo: "Z" });
  });

  it("emits numbers as numbers", async () => {
    const onChange = vi.fn();
    render(<CustomFieldsEditor fields={FIELDS.slice(1, 2)} values={{}} onChange={onChange} />);
    await userEvent.type(screen.getByLabelText("Year"), "7");
    expect(onChange).toHaveBeenLastCalledWith({ year: 7 });
  });

  it("emits the checkbox state and the selected option", async () => {
    const onChange = vi.fn();
    render(<CustomFieldsEditor fields={FIELDS.slice(3)} values={{}} onChange={onChange} />);
    await userEvent.click(screen.getByLabelText("Signed"));
    expect(onChange).toHaveBeenLastCalledWith({ signed: true });
    await userEvent.selectOptions(screen.getByLabelText("Format"), "CD");
    expect(onChange).toHaveBeenLastCalledWith({ format: "CD" });
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<CustomFieldsEditor fields={FIELDS} values={{}} onChange={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
