import { describe, expect, it, vi } from "vitest";
vi.mock("@/server/db", () => ({ getDoc: vi.fn(), putDoc: vi.fn() }));
import { namesForPseudonyms } from "@/server/participantNames";

describe("namesForPseudonyms", () => {
  it("maps names by Sensor Bio id onto pseudonyms and keeps only the name", () => {
    const idMap = { p01: "sb-a", p02: "sb-b", p03: "sb-c" };
    const users = [
      { id: "sb-b", name: "  Bea   Example ", email: "bea@example.com" },
      { id: "sb-a", name: "Ana Example" },
      { id: "sb-c", name: "   " }, // blank → skipped
      { id: "sb-x", name: "Not In Roster" },
      { id: 42, name: "Bad id" },
    ];
    const out = namesForPseudonyms(idMap, users);
    expect(out).toEqual({ p01: "Ana Example", p02: "Bea Example" });
    expect(JSON.stringify(out)).not.toContain("@");
  });

  it("keeps duplicate names as separate participants", () => {
    expect(namesForPseudonyms({ p01: "a", p02: "b" }, [{ id: "a", name: "Sam" }, { id: "b", name: "Sam" }])).toEqual({ p01: "Sam", p02: "Sam" });
  });
});
