import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { SettingsPage } from "./SettingsPage";
import * as authModule from "../hooks/useAuth";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "es", changeLanguage: vi.fn() },
  }),
}));

// Heavy tabs are irrelevant to the shell behaviour.
vi.mock("./settings/tabs/GeneralTab", () => ({ GeneralTab: () => <p>general-content</p> }));
vi.mock("./settings/tabs/AccountTab", () => ({ AccountTab: () => <p>account-content</p> }));
vi.mock("./settings/tabs/UsersTab", () => ({ UsersTab: () => <p>users-content</p> }));
vi.mock("./settings/tabs/CatalogsTab", () => ({ CatalogsTab: () => <p>catalogs-content</p> }));
vi.mock("./settings/tabs/DataTab", () => ({ DataTab: () => <p>data-content</p> }));
vi.mock("./settings/tabs/ExtensionTab", () => ({ ExtensionTab: () => <p>extension-content</p> }));
vi.mock("./settings/tabs/FxTab", () => ({ FxTab: () => <p>fx-content</p> }));

function Where() {
  return <span data-testid="path">{useLocation().pathname}</span>;
}

function renderAt(path: string, role: "admin" | "user") {
  vi.spyOn(authModule, "useAuth").mockReturnValue({
    status: "authenticated",
    user: {
      id: "1", username: "x", displayName: null, role, isActive: true,
      mustChangePassword: false, lastLoginAt: null, createdAt: "",
    },
    login: vi.fn(), logout: vi.fn(), refresh: vi.fn(),
  });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/settings/:tab?" element={<SettingsPage />} />
        </Routes>
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("SettingsPage (administration module)", () => {
  it("redirects /settings to the general tab", async () => {
    renderAt("/settings", "admin");
    expect(await screen.findByText("general-content")).toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent("/settings/general");
  });

  it("shows every tab to an admin, including users", () => {
    renderAt("/settings/general", "admin");
    for (const id of ["general", "account", "users", "catalogs", "data", "extension", "fx"]) {
      expect(screen.getByRole("tab", { name: `settings.tabs.${id}` })).toBeInTheDocument();
    }
  });

  it("hides the users tab from regular users and falls back to general", () => {
    renderAt("/settings/users", "user");
    expect(screen.queryByRole("tab", { name: "settings.tabs.users" })).not.toBeInTheDocument();
    expect(screen.getByText("general-content")).toBeInTheDocument();
    expect(screen.queryByText("users-content")).not.toBeInTheDocument();
  });

  it("navigates between tabs and has no accessibility violations", async () => {
    const { container } = renderAt("/settings/general", "admin");
    await userEvent.click(screen.getByRole("tab", { name: "settings.tabs.extension" }));
    expect(screen.getByTestId("path")).toHaveTextContent("/settings/extension");
    expect(await screen.findByText("extension-content")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
