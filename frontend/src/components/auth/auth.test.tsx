import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { AuthProvider } from "../../hooks/useAuth";
import { LoginPage } from "../../pages/LoginPage";
import { RequireAuth } from "./RequireAuth";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const user = {
  id: "u1",
  username: "root",
  displayName: null,
  role: "admin",
  is_active: true,
  must_change_password: false,
  last_login_at: null,
  created_at: "2026-01-01T00:00:00",
};

function json(status: number, body: unknown): Response {
  return {
    ok: status < 400,
    status,
    statusText: String(status),
    json: async () => body,
  } as Response;
}

function app(initial = "/private") {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initial]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route path="/private" element={<p>secret page</p>} />
            <Route path="/settings/account" element={<p>account page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("authentication flow", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("redirects anonymous visitors to the login page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(401, { detail: "no" })));
    app();
    expect(await screen.findByRole("heading", { name: "H.O.A.R.D." })).toBeInTheDocument();
    expect(screen.queryByText("secret page")).not.toBeInTheDocument();
  });

  it("lets an authenticated user in", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(200, user)));
    app();
    expect(await screen.findByText("secret page")).toBeInTheDocument();
  });

  it("forces the password change when the account requires it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(json(200, { ...user, must_change_password: true })),
    );
    app();
    expect(await screen.findByText("account page")).toBeInTheDocument();
  });

  it("signs in with the form and shows an error on bad credentials", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(401, { detail: "no" })) // /auth/me
      .mockResolvedValueOnce(json(401, { detail: "Invalid" })) // login fails
      .mockResolvedValueOnce(json(200, user)); // login ok
    vi.stubGlobal("fetch", fetchMock);
    const { container } = app();
    const input = await screen.findByLabelText("auth.username");
    expect(await axe(container)).toHaveNoViolations();

    await userEvent.type(input, "root");
    await userEvent.type(screen.getByLabelText("auth.password"), "bad-pass");
    await userEvent.click(screen.getByRole("button", { name: "auth.signIn" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("auth.invalidCredentials");

    await userEvent.clear(screen.getByLabelText("auth.password"));
    await userEvent.type(screen.getByLabelText("auth.password"), "good-pass");
    await userEvent.click(screen.getByRole("button", { name: "auth.signIn" }));
    await waitFor(() => expect(screen.getByText("secret page")).toBeInTheDocument());
  });
});
