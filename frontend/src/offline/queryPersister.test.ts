import "fake-indexeddb/auto";
import { describe, it, expect } from "vitest";
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import { createIdbPersister } from "./queryPersister";

describe("createIdbPersister", () => {
  it("persists, restores and removes the client cache", async () => {
    const persister = createIdbPersister();
    expect(await persister.restoreClient()).toBeUndefined();
    const client = {
      timestamp: 1,
      buster: "",
      clientState: { mutations: [], queries: [] },
    } as PersistedClient;
    await persister.persistClient(client);
    expect(await persister.restoreClient()).toEqual(client);
    await persister.removeClient();
    expect(await persister.restoreClient()).toBeUndefined();
  });
});
