import { beforeEach, describe, expect, it, vi } from "vitest";

const { set, fetchMock } = vi.hoisted(() => ({ set: vi.fn(() => Promise.resolve()), fetchMock: vi.fn() }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true },
  registerPlugin: () => ({ set }),
}));
vi.mock("@/lib/api", () => ({ API_CONFIG: { BASE_URL: "" }, authenticatedFetch: fetchMock }));

import { fetchPlacements } from "./placements";
import { markAllSeen, markSeen } from "./placementUpdates";

const list = (a: number, b: number) => ({ ok: true, status: 200, json: async () => ({ companies: [{ id: "a", unreadUpdates: a }, { id: "b", unreadUpdates: b }] }) });

describe("placement updates", () => {
  beforeEach(() => {
    set.mockClear();
    fetchMock.mockReset();
  });

  it("puts the total on the icon and lowers it when a company is opened", async () => {
    fetchMock.mockResolvedValue(list(2, 3));
    await fetchPlacements();
    expect(set).toHaveBeenLastCalledWith({ count: 5 });
    markSeen("a");
    expect(set).toHaveBeenLastCalledWith({ count: 3 });
    expect(fetchMock).toHaveBeenLastCalledWith("/api/placements/a/seen", { method: "POST" });
    markAllSeen();
    expect(set).toHaveBeenLastCalledWith({ count: 0 });
  });

  it("waits for a pending 'seen' before loading the list again", async () => {
    let done = (_: unknown) => {};
    fetchMock.mockReturnValueOnce(new Promise((r) => (done = r))).mockResolvedValueOnce(list(0, 1));
    markSeen("a");
    const load = fetchPlacements();
    await new Promise((r) => setTimeout(r, 5));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    done({ ok: true });
    await load;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("still loads the list when saving 'seen' failed", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(list(1, 0));
    markSeen("a");
    await fetchPlacements();
    expect(set).toHaveBeenLastCalledWith({ count: 1 });
  });
});
