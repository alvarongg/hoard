import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { axe, toHaveNoViolations } from "jest-axe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dismissAutoAssigned, notifyAutoAssigned } from "../../lib/autoAssignNotice";
import { AutoAssignNotice } from "./AutoAssignNotice";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) =>
      opts ? `${key}|${opts.catalogs}|${opts.subs}|${opts.collection}` : key,
  }),
}));

const response = {
  autoAssigned: [
    {
      collectionId: "c1",
      collectionName: "Zelda",
      catalogIds: ["k1"],
      subCategoryIds: ["s1"],
      catalogs: [{ id: "k1", name: "Nintendo 64" }],
      subCategories: [{ id: "s1", name: "Nintendo 64" }],
    },
  ],
};

function renderNotice() {
  return render(
    <MemoryRouter>
      <AutoAssignNotice />
    </MemoryRouter>,
  );
}

describe("AutoAssignNotice", () => {
  afterEach(() => act(() => dismissAutoAssigned()));

  it("renders nothing until something is auto-assigned", () => {
    renderNotice();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("announces what was assigned with a link to the collection", async () => {
    renderNotice();
    act(() => notifyAutoAssigned(response));
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("autoAssign.withSub|Nintendo 64|Nintendo 64|Zelda");
    expect(screen.getByRole("link", { name: "autoAssign.view" })).toHaveAttribute(
      "href",
      "/collections/c1",
    );
  });

  it("closes with the dismiss button and has no a11y violations", async () => {
    const { container } = renderNotice();
    act(() => notifyAutoAssigned(response));
    await screen.findByRole("status");
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.click(screen.getByRole("button", { name: "autoAssign.dismiss" }));
    await vi.waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
  });
});
