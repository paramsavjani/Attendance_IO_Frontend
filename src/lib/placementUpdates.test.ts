import { beforeEach, describe, expect, it, vi } from "vitest";

const { set, fetchMock } = vi.hoisted(() => ({ set: vi.fn(() => Promise.resolve()), fetchMock: vi.fn() }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true },
  registerPlugin: () => ({ set }),
}));
vi.mock("@/lib/api", () => ({ API_CONFIG: { BASE_URL: "" }, authenticatedFetch: fetchMock }));

import { fetchPlacements } from "./placements";
import { offlineResponse, saveToOfflineCache } from "./offlineCache";
import { markAllSeen, markSeen, savedSeen } from "./placementUpdates";

const body = (a: number, b: number) => ({ companies: [{ id: "a", unreadByTab: { timeline: a, roles: 1 } }, { id: "b", unreadByTab: { selected: b } }] });
const list = (a: number, b: number) => ({ ok: true, status: 200, json: async () => body(a, b) });

describe("placement updates", () => {
  beforeEach(() => {
    set.mockClear();
    fetchMock.mockReset();
  });

  it("puts the total on the icon and lowers it by the tab that is opened", async () => {
    fetchMock.mockResolvedValue(list(2, 3));
    await fetchPlacements();
    expect(set).toHaveBeenLastCalledWith({ count: 6 });
    markSeen("a", "timeline");
    expect(set).toHaveBeenLastCalledWith({ count: 4 });
    await savedSeen();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/placements/a/seen?tab=timeline", { method: "POST" });
    markAllSeen();
    expect(set).toHaveBeenLastCalledWith({ count: 0 });
  });

  it("takes what was read off the list saved for offline", async () => {
    saveToOfflineCache("/api/placements", JSON.stringify({ season: "2026-27", ...body(2, 3) }));
    fetchMock.mockResolvedValue(list(2, 3));
    await fetchPlacements();
    markSeen("a", "timeline");
    const saved = await offlineResponse("/api/placements")!.json();
    expect(saved.season).toBe("2026-27");
    expect(saved.companies.map((c: { unreadUpdates: number }) => c.unreadUpdates)).toEqual([1, 3]);
  });

  it("waits for a pending 'seen' before loading the list again", async () => {
    let done = (_: unknown) => {};
    fetchMock.mockReturnValueOnce(new Promise((r) => (done = r))).mockResolvedValueOnce(list(0, 1));
    markSeen("a", "timeline");
    const load = fetchPlacements();
    await new Promise((r) => setTimeout(r, 5));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    done({ ok: true });
    await load;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("still loads the list when saving 'seen' failed", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(list(1, 0));
    markSeen("a", "timeline");
    await fetchPlacements();
    expect(set).toHaveBeenLastCalledWith({ count: 2 });
  });
});
