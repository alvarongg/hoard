import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { LandingPage } from "./LandingPage";
import { locationsApi } from "../services/locationsApi";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/i/:id" element={<LandingPage kind="item" />} />
          <Route path="/collections/:c/items/:i" element={<p>item page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("LandingPage", () => {
  it("redirects to the resolved route", async () => {
    vi.spyOn(locationsApi, "resolve").mockResolvedValue({ kind: "item", id: "9", path: "/collections/c1/items/9" });
    renderAt("/i/9");
    expect(await screen.findByText("item page")).toBeInTheDocument();
  });

  it("shows an error when the target does not exist", async () => {
    vi.spyOn(locationsApi, "resolve").mockRejectedValue(new Error("404"));
    renderAt("/i/9");
    expect(await screen.findByText("labels.notFound")).toBeInTheDocument();
  });
});
