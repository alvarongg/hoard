import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { LocationPicker } from "./LocationPicker";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const options = [
  { id: "a", label: "Casa", depth: 0 },
  { id: "b", label: "Casa > Estantería", depth: 1 },
  { id: "c", label: "Casa > Estantería > Caja 2", depth: 2 },
];

describe("LocationPicker", () => {
  it("shows the full path of every location", () => {
    render(<LocationPicker options={options} value={null} onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Casa > Estantería > Caja 2" })).toBeInTheDocument();
  });

  it("filters by text and selects with the keyboard-reachable button", async () => {
    const onSelect = vi.fn();
    render(<LocationPicker options={options} value={null} onSelect={onSelect} />);
    await userEvent.type(screen.getByRole("searchbox"), "caja");
    expect(screen.queryByRole("button", { name: "Casa" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Caja 2/ }));
    expect(onSelect).toHaveBeenCalledWith("c");
  });

  it("marks the current value as pressed", () => {
    render(<LocationPicker options={options} value="b" onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Casa > Estantería" })).toHaveAttribute("aria-pressed", "true");
  });

  it("creates a new location inline under the chosen parent", async () => {
    const onCreate = vi.fn();
    render(<LocationPicker options={options} value={null} onSelect={vi.fn()} onCreate={onCreate} />);
    await userEvent.click(screen.getByRole("button", { name: "locations.picker.createNew" }));
    await userEvent.type(screen.getByLabelText("locations.name"), "Caja 3");
    await userEvent.selectOptions(screen.getByLabelText("locations.picker.parent"), "b");
    await userEvent.click(screen.getByRole("button", { name: "locations.picker.createAndUse" }));
    expect(onCreate).toHaveBeenCalledWith("Caja 3", "b");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <LocationPicker options={options} value="a" onSelect={vi.fn()} onCreate={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
