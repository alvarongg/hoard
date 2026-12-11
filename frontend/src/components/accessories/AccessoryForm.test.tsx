import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { AccessoryForm } from "./AccessoryForm";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../hooks/useCanWrite", () => ({ useCanWrite: () => true }));
vi.mock("../../services/lookupApi", () => ({
  lookupApi: { values: vi.fn().mockResolvedValue([{ value: "Magnetic", count: 1 }]) },
}));

describe("AccessoryForm", () => {
  it("lists suggested and existing categories and submits the chosen one", async () => {
    const onSubmit = vi.fn();
    render(<AccessoryForm onSubmit={onSubmit} onCancel={vi.fn()} isLoading={false} />);
    await screen.findByRole("option", { name: "Magnetic" });
    await userEvent.type(screen.getByLabelText("accessories.name"), "Funda");
    await userEvent.selectOptions(screen.getByLabelText("accessories.category"), "sleeve");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Funda", category: "sleeve" }));
  });

  it("keeps a saved legacy category visible as the current option", () => {
    render(
      <AccessoryForm
        initialData={{ id: "1", name: "X", category: "Vitrina" } as never}
        onSubmit={vi.fn()} onCancel={vi.fn()} isLoading={false}
      />,
    );
    expect(screen.getByLabelText("accessories.category")).toHaveValue("Vitrina");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<AccessoryForm onSubmit={vi.fn()} onCancel={vi.fn()} isLoading={false} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
