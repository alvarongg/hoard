import "fake-indexeddb/auto";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { addCapture, clearCaptures, listCaptures } from "../../offline/captureQueue";
import { BatchCapture } from "./BatchCapture";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock("../../hooks/useCollectionItems", () => ({
  useCollectionItems: () => ({ data: [{ id: "i1", catalogTitle: "Zelda" }] }),
}));
const upload = vi.fn();
vi.mock("../../services/imagesApi", () => ({ imagesApi: { upload: (...a: unknown[]) => upload(...a) } }));

beforeAll(() => {
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
});
beforeEach(async () => {
  upload.mockReset();
  await clearCaptures();
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [], getVideoTracks: () => [] }) },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("BatchCapture", () => {
  it("shows the empty state", async () => {
    render(<BatchCapture collectionId="c1" />);
    expect(await screen.findByText("capture.empty")).toBeInTheDocument();
  });

  it("assigns a queued photo to an item and removes it from the queue", async () => {
    upload.mockResolvedValue({});
    await addCapture(new Blob(["x"], { type: "image/jpeg" }));
    render(<BatchCapture collectionId="c1" />);
    await userEvent.selectOptions(await screen.findByLabelText("capture.assignTo"), "i1");
    await userEvent.click(screen.getByRole("button", { name: "capture.assign" }));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    expect(upload.mock.calls[0]?.[0]).toBe("i1");
    await waitFor(async () => expect(await listCaptures()).toHaveLength(0));
  });

  it("keeps the photo when the upload fails", async () => {
    upload.mockRejectedValue(new Error("x"));
    await addCapture(new Blob(["x"]));
    render(<BatchCapture collectionId="c1" />);
    await userEvent.selectOptions(await screen.findByLabelText("capture.assignTo"), "i1");
    await userEvent.click(screen.getByRole("button", { name: "capture.assign" }));
    expect(await screen.findByText("capture.assignError")).toBeInTheDocument();
    expect(await listCaptures()).toHaveLength(1);
  });

  it("discards a photo", async () => {
    await addCapture(new Blob(["x"]));
    render(<BatchCapture collectionId="c1" />);
    await userEvent.click(await screen.findByRole("button", { name: "capture.discard" }));
    await waitFor(async () => expect(await listCaptures()).toHaveLength(0));
  });

  it("has no accessibility violations", async () => {
    await addCapture(new Blob(["x"]));
    const { container } = render(<BatchCapture collectionId="c1" />);
    await screen.findByLabelText("capture.assignTo");
    expect(await axe(container)).toHaveNoViolations();
  });
});
