import { describe, expect, it } from "vitest";
import { cardNumbers, isForProgramme, type PlacementCompanyCard } from "@/lib/placements";

const co = (over: Partial<PlacementCompanyCard>): PlacementCompanyCard => ({
  id: "x", name: "X", offerTypes: [], programmes: [], roles: [], maxCtcLpa: 12, minCtcLpa: 10, minCpi: null,
  selectedCount: 3, ppoCount: 0, lastActivity: null, onPortal: true, ...over,
});

describe("programme filter", () => {
  it("M.Tech finds companies open for M.Tech or M.Tech EC, or that selected one", () => {
    expect(isForProgramme(co({ programmes: ["B.Tech", "M.Tech"] }), "M.Tech")).toBe(true);
    expect(isForProgramme(co({ programmes: ["M.Tech EC"] }), "M.Tech")).toBe(true);
    expect(isForProgramme(co({ mastersSelected: { "M.Tech": 1 } }), "M.Tech")).toBe(true);
    expect(isForProgramme(co({ programmes: ["B.Tech", "M.Sc IT"], mastersSelected: { "M.Sc IT": 1 } }), "M.Tech")).toBe(false);
    expect(isForProgramme(co({ programmes: ["M.Tech"] }), "B.Tech")).toBe(false);
  });

  it("each filter counts its own students and package", () => {
    const c = co({ mastersSelected: { "M.Tech": 2, "M.Sc IT": 1 }, minPgCtcLpa: 14, maxPgCtcLpa: 18 });
    expect(cardNumbers(c)).toMatchObject({ placed: 6, min: 10, max: 12 });
    expect(cardNumbers(c, "B.Tech")).toMatchObject({ placed: 3, min: 10 });
    expect(cardNumbers(c, "M.Tech")).toEqual({ placed: 2, min: 14, max: 18, resultKnown: true });
  });

  it("an older backend, or a result without M.Tech names, is not a zero", () => {
    expect(cardNumbers(co({}), "M.Tech")).toEqual({ placed: 0, min: null, max: null, resultKnown: false });
    expect(cardNumbers(co({})).placed).toBe(3);
  });
});
