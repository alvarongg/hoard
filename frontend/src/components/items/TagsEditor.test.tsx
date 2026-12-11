import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe } from "jest-axe";
import { TagsEditor } from "./TagsEditor";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { tag?: string }) => (opts?.tag ? `${key} ${opts.tag}` : key),
  }),
}));
vi.mock("../../hooks/useSmartLists", () => ({
  useTags: () => ({ data: [{ tag: "rare", count: 2 }] }),
}));

describe("TagsEditor", () => {
  it("renders the current tags", () => {
    render(<TagsEditor tags={["boxed", "rare"]} onChange={vi.fn()} />);
    expect(screen.getByText("boxed")).toBeInTheDocument();
    expect(screen.getByText("rare")).toBeInTheDocument();
  });

  it("adds a tag on Enter", async () => {
    const onChange = vi.fn();
    render(<TagsEditor tags={["boxed"]} onChange={onChange} />);
    await userEvent.type(screen.getByLabelText("tags.add"), "signed{Enter}");
    expect(onChange).toHaveBeenCalledWith(["boxed", "signed"]);
  });

  it("ignores a duplicate regardless of case", async () => {
    const onChange = vi.fn();
    render(<TagsEditor tags={["Boxed"]} onChange={onChange} />);
    await userEvent.type(screen.getByLabelText("tags.add"), "boxed{Enter}");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("adds an existing tag chosen from the list and hides already used ones", async () => {
    const onChange = vi.fn();
    render(<TagsEditor tags={["boxed"]} onChange={onChange} />);
    await userEvent.selectOptions(screen.getByLabelText("tags.pickExisting"), "rare");
    expect(onChange).toHaveBeenCalledWith(["boxed", "rare"]);
  });

  it("hides the existing-tag list when every known tag is already used", () => {
    render(<TagsEditor tags={["rare"]} onChange={vi.fn()} />);
    expect(screen.queryByLabelText("tags.pickExisting")).not.toBeInTheDocument();
  });

  it("removes a tag with its button", async () => {
    const onChange = vi.fn();
    render(<TagsEditor tags={["a", "b"]} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "tags.remove a" }));
    expect(onChange).toHaveBeenCalledWith(["b"]);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<TagsEditor tags={["a"]} onChange={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
