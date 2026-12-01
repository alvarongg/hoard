import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { axe } from "jest-axe";
import { TrashPage } from "./TrashPage";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { name?: string }) => (opts?.name ? `${key} ${opts.name}` : key),
    i18n: { language: "en" },
  }),
}));

const state = vi.hoisted(() => ({
  role: "admin",
  trash: {} as Record<string, unknown>,
}));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: { role: state.role } }) }));
vi.mock("../hooks/useTrash", () => ({
  useTrash: () => state.trash,
  useTrashSettings: () => ({
    data: { retentionDays: 30 },
    update: { mutate: vi.fn(), isPending: false, isSuccess: false },
  }),
}));

const entry = {
  entityType: "collection_item",
  entityId: "1",
  label: "Zelda",
  deletedAt: "2026-12-01T10:00:00",
};

describe("TrashPage", () => {
  beforeEach(() => {
    state.role = "admin";
    state.trash = {
      data: [entry],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
      restore: { mutate: vi.fn(), isError: false },
      purge: { mutate: vi.fn() },
      empty: { mutate: vi.fn() },
    };
  });

  it("lists trashed items and restores one", async () => {
    render(<TrashPage />);
    await userEvent.click(screen.getByRole("button", { name: "trash.restoreLabel Zelda" }));
    expect((state.trash.restore as { mutate: ReturnType<typeof vi.fn> }).mutate).toHaveBeenCalledWith(entry);
  });

  it("asks for confirmation before emptying the trash", async () => {
    render(<TrashPage />);
    await userEvent.click(screen.getByRole("button", { name: "trash.empty" }));
    expect(screen.getByText("trash.emptyConfirm")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "trash.emptyYes" }));
    expect((state.trash.empty as { mutate: ReturnType<typeof vi.fn> }).mutate).toHaveBeenCalled();
  });

  it("hides admin actions and retention from regular users", () => {
    state.role = "user";
    render(<TrashPage />);
    expect(screen.queryByRole("button", { name: "trash.empty" })).not.toBeInTheDocument();
    expect(screen.queryByText("trash.retention.title")).not.toBeInTheDocument();
  });

  it("shows retention settings to admins", () => {
    render(<TrashPage />);
    expect(screen.getByLabelText("trash.retention.days")).toHaveValue(30);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<TrashPage />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
