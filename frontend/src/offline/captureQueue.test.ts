import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  _resetCaptureDb,
  addCapture,
  clearCaptures,
  listCaptures,
  removeCapture,
  subscribeCaptures,
} from "./captureQueue";

describe("captureQueue", () => {
  beforeEach(async () => {
    await clearCaptures();
    await _resetCaptureDb();
  });

  it("stores photos in FIFO order", async () => {
    const first = await addCapture(new Blob(["a"], { type: "image/jpeg" }));
    const second = await addCapture(new Blob(["b"], { type: "image/jpeg" }));
    const all = await listCaptures();
    expect(all.map((p) => p.id)).toEqual([first.id, second.id]);
  });

  it("removes a single photo", async () => {
    const photo = await addCapture(new Blob(["a"]));
    await addCapture(new Blob(["b"]));
    await removeCapture(photo.id);
    expect(await listCaptures()).toHaveLength(1);
  });

  it("notifies subscribers on changes and stops after unsubscribe", async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeCaptures(listener);
    await addCapture(new Blob(["a"]));
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    await addCapture(new Blob(["b"]));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
