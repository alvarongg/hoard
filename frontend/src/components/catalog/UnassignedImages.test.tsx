import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { axe, toHaveNoViolations } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnassignedImages } from "./UnassignedImages";
import { catalogSearchApi } from "../../services/catalogSearchApi";
import type { CatalogImage } from "../../types/catalogSearch";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key} ${JSON.stringify(opts)}` : key,
  }),
}));

vi.mock("../../services/catalogSearchApi", () => ({
  catalogSearchApi: { replaceImages: vi.fn(), uploadPhotos: vi.fn() },
}));

const img = (url: string, type: string, over: Partial<CatalogImage> = {}): CatalogImage => ({
  url, type, manual: true, localUrl: url, ...over,
});
const IMAGES = [
  img("/uploads/a.webp", "box_front"),
  img("/uploads/u1.webp", "unassigned", { originUrl: "https://shop.example/i.jpg", pageUrl: "https://shop.example/p", width: 800, height: 600 }),
  img("/uploads/u2.webp", "unassigned"),
];

function renderIt(images = IMAGES, canEdit = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <UnassignedImages itemId="item-1" images={images} canEdit={canEdit} />
    </QueryClientProvider>,
  );
}

describe("UnassignedImages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(catalogSearchApi.replaceImages).mockResolvedValue({} as never);
  });

  it("renders nothing when every picture has a part", () => {
    const { container } = renderIt([img("/a.webp", "disc")]);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the pending counter and the source links", () => {
    renderIt();
    expect(screen.getByRole("heading", { name: "catalogUx.unassigned.title" })).toBeInTheDocument();
    expect(screen.getByText(/catalogUx.unassigned.badge \{"count":2\}/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "catalogUx.unassigned.imageSource" })).toHaveAttribute(
      "href", "https://shop.example/i.jpg",
    );
  });

  it("assigns the chosen part and keeps the other pictures", async () => {
    renderIt();
    const [first] = screen.getAllByLabelText("catalogUx.unassigned.assign");
    await userEvent.selectOptions(first as HTMLElement, "cartridge");
    await waitFor(() => expect(catalogSearchApi.replaceImages).toHaveBeenCalled());
    const sent = vi.mocked(catalogSearchApi.replaceImages).mock.calls[0]?.[1] ?? [];
    expect(sent.map((i) => [i.url, i.type])).toEqual([
      ["/uploads/a.webp", "box_front"],
      ["/uploads/u1.webp", "cartridge"],
      ["/uploads/u2.webp", "unassigned"],
    ]);
  });

  it("marks a picture as cover by moving it first", async () => {
    renderIt();
    const [first] = screen.getAllByRole("button", { name: "catalogUx.unassigned.makeCover" });
    await userEvent.click(first as HTMLElement);
    await waitFor(() => expect(catalogSearchApi.replaceImages).toHaveBeenCalled());
    const sent = vi.mocked(catalogSearchApi.replaceImages).mock.calls[0]?.[1] ?? [];
    expect(sent[0]?.url).toBe("/uploads/u1.webp");
    expect(sent[0]?.type).not.toBe("unassigned");
  });

  it("deletes one picture", async () => {
    renderIt();
    await userEvent.click(screen.getByRole("button", { name: "catalogUx.unassigned.remove 2" }));
    await waitFor(() => expect(catalogSearchApi.replaceImages).toHaveBeenCalled());
    const sent = vi.mocked(catalogSearchApi.replaceImages).mock.calls[0]?.[1] ?? [];
    expect(sent.map((i) => i.url)).toEqual(["/uploads/a.webp", "/uploads/u1.webp"]);
  });

  it("reorders with the arrow buttons and disables the edges", async () => {
    renderIt();
    expect(screen.getByRole("button", { name: "catalogUx.unassigned.moveUp 1" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "catalogUx.unassigned.moveUp 2" }));
    await waitFor(() => expect(catalogSearchApi.replaceImages).toHaveBeenCalled());
    const sent = vi.mocked(catalogSearchApi.replaceImages).mock.calls[0]?.[1] ?? [];
    expect(sent.map((i) => i.url)).toEqual(["/uploads/a.webp", "/uploads/u2.webp", "/uploads/u1.webp"]);
  });

  it("is read-only for non-admins", () => {
    renderIt(IMAGES, false);
    expect(screen.getByText("catalogUx.unassigned.readOnly")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows an alert when saving fails", async () => {
    vi.mocked(catalogSearchApi.replaceImages).mockRejectedValue(new Error("boom"));
    renderIt();
    await userEvent.click(screen.getByRole("button", { name: "catalogUx.unassigned.remove 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("catalogUx.unassigned.error");
  });

  it("has no accessibility violations", async () => {
    const { container } = renderIt();
    expect(await axe(container)).toHaveNoViolations();
  });
});
