import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { LocationForm } from "./LocationForm";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../hooks/useCanWrite", () => ({ useCanWrite: () => true }));

describe("LocationForm", () => {
  it("shows a legacy translated kind as its stable key option and saves the key", async () => {
    const onSubmit = vi.fn();
    render(
      <LocationForm initialName="Sala" initialKind="habitación" submitLabel="save"
        onSubmit={onSubmit} onCancel={vi.fn()} />,
    );
    expect(screen.getByLabelText("locations.kind")).toHaveValue("room");
    await userEvent.click(screen.getByRole("button", { name: "save" }));
    expect(onSubmit).toHaveBeenCalledWith({ name: "Sala", kind: "room" });
  });

  it("saves the key of the chosen kind and custom text from Other", async () => {
    const onSubmit = vi.fn();
    render(<LocationForm initialName="Rack" submitLabel="save" onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.selectOptions(screen.getByLabelText("locations.kind"), "shelf");
    await userEvent.click(screen.getByRole("button", { name: "save" }));
    expect(onSubmit).toHaveBeenLastCalledWith({ name: "Rack", kind: "shelf" });
    await userEvent.selectOptions(screen.getByLabelText("locations.kind"), "__custom__");
    await userEvent.type(screen.getByLabelText("ui.comboBox.customName"), "bodega");
    await userEvent.click(screen.getByRole("button", { name: "save" }));
    expect(onSubmit).toHaveBeenLastCalledWith({ name: "Rack", kind: "bodega" });
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <LocationForm submitLabel="save" onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
