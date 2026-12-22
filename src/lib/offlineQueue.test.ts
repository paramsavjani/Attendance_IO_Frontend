import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearQueue,
  dequeueMark,
  enqueueMark,
  findQueued,
  isNetworkError,
  readQueue,
  subscribeQueue,
} from "./offlineQueue";

describe("offlineQueue", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it("enqueues, reads, finds, dequeues, and clears marks", () => {
    expect(readQueue()).toEqual([]);

    enqueueMark({
      slotKey: "2026-11-10-3-slot1",
      date: "2026-11-10",
      subjectId: "math-101",
      kind: "mark",
      status: "present",
      body: { status: "present" },
    });

    const items = readQueue();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      slotKey: "2026-11-10-3-slot1",
      subjectId: "math-101",
      kind: "mark",
      status: "present",
    });
    expect(typeof items[0].queuedAt).toBe("number");
    expect(findQueued("2026-11-10-3-slot1")).toEqual(items[0]);
    expect(findQueued("missing-slot")).toBeUndefined();

    dequeueMark("2026-11-10-3-slot1");
    expect(readQueue()).toEqual([]);

    enqueueMark({
      slotKey: "2026-11-10-3-slot2",
      date: "2026-11-10",
      subjectId: "cs-102",
      kind: "delete",
      attendanceId: 42,
    });
    expect(readQueue()).toHaveLength(1);

    clearQueue();
    expect(readQueue()).toEqual([]);
  });

  it("keeps only the latest mark when the same slotKey is queued twice", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    enqueueMark({
      slotKey: "2026-11-10-3-slot1",
      date: "2026-11-10",
      subjectId: "math-101",
      kind: "mark",
      status: "present",
    });

    vi.setSystemTime(2000);
    enqueueMark({
      slotKey: "2026-11-10-3-slot2",
      date: "2026-11-10",
      subjectId: "cs-102",
      kind: "mark",
      status: "absent",
    });

    vi.setSystemTime(3000);
    enqueueMark({
      slotKey: "2026-11-10-3-slot1",
      date: "2026-11-10",
      subjectId: "math-101",
      kind: "mark",
      status: "cancelled",
    });

    const items = readQueue();
    expect(items).toHaveLength(2);
    expect(items.map((item) => item.slotKey)).toEqual([
      "2026-11-10-3-slot2",
      "2026-11-10-3-slot1",
    ]);
    expect(findQueued("2026-11-10-3-slot1")).toMatchObject({
      status: "cancelled",
      queuedAt: 3000,
    });
  });

  it("does not remove a newer mark when dequeueMark is called with an older queuedAt", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    enqueueMark({
      slotKey: "2026-11-10-3-slot1",
      date: "2026-11-10",
      subjectId: "math-101",
      kind: "mark",
      status: "present",
    });
    const olderTimestamp = findQueued("2026-11-10-3-slot1")!.queuedAt;

    vi.setSystemTime(2500);
    enqueueMark({
      slotKey: "2026-11-10-3-slot1",
      date: "2026-11-10",
      subjectId: "math-101",
      kind: "mark",
      status: "absent",
    });

    dequeueMark("2026-11-10-3-slot1", olderTimestamp);
    expect(findQueued("2026-11-10-3-slot1")).toMatchObject({
      status: "absent",
      queuedAt: 2500,
    });

    dequeueMark("2026-11-10-3-slot1", 2500);
    expect(findQueued("2026-11-10-3-slot1")).toBeUndefined();
  });

  it("notifies subscribeQueue immediately and on changes, and stops after unsubscribe", () => {
    const counts: number[] = [];
    const unsubscribe = subscribeQueue((count) => counts.push(count));

    expect(counts).toEqual([0]);

    enqueueMark({
      slotKey: "2026-11-10-3-slot1",
      date: "2026-11-10",
      subjectId: "math-101",
      kind: "mark",
      status: "present",
    });
    expect(counts).toEqual([0, 1]);

    window.dispatchEvent(new Event("storage"));
    expect(counts).toEqual([0, 1, 1]);

    dequeueMark("2026-11-10-3-slot1");
    expect(counts).toEqual([0, 1, 1, 0]);

    unsubscribe();

    enqueueMark({
      slotKey: "2026-11-10-3-slot2",
      date: "2026-11-10",
      subjectId: "cs-102",
      kind: "mark",
      status: "absent",
    });
    expect(counts).toEqual([0, 1, 1, 0]);
  });

  it("identifies network errors from TypeError and offline navigator state", () => {
    const onLineSpy = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);

    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError(new Error("HTTP 500"))).toBe(false);
    expect(isNetworkError("server error")).toBe(false);

    onLineSpy.mockReturnValue(false);
    expect(isNetworkError(new Error("HTTP 500"))).toBe(true);
  });

  it("returns an empty array when stored queue data is malformed", () => {
    localStorage.setItem("attendance_io_offline_queue_v1", "{bad json");
    expect(readQueue()).toEqual([]);

    localStorage.setItem("attendance_io_offline_queue_v1", JSON.stringify({ not: "an-array" }));
    expect(readQueue()).toEqual([]);
  });
});
