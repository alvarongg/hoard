import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { ExtensionTab } from "./ExtensionTab";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, o?: Record<string, unknown>) => (o ? `${key}|${JSON.stringify(o)}` : key) }),
}));
vi.mock("../../../services/authApi", () => ({ authApi: { listTokens: async () => [], createToken: vi.fn(), revokeToken: vi.fn() } }));

function stubExtension(version: string) {
  vi.stubGlobal("chrome", {
    runtime: { sendMessage: (_id: string, _m: unknown, cb: (r: unknown) => void) => cb({ ok: true, linked: true, version }), lastError: undefined },
  });
}
afterEach(() => vi.unstubAllGlobals());

const renderTab = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ExtensionTab />
    </QueryClientProvider>,
  );

describe("ExtensionTab", () => {
  it("warns when the installed extension predates the recapture feature", async () => {
    stubExtension("0.3.0");
    renderTab();
    expect(await screen.findByRole("alert")).toHaveTextContent('"minimum":"0.4.0"');
    expect(screen.getByRole("alert")).toHaveTextContent('"version":"0.3.0"');
  });

  it("shows no warning for 0.4.0 and has no accessibility violations", async () => {
    stubExtension("0.4.0");
    const { container } = renderTab();
    await screen.findByText(/extension.linked/);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });
});
