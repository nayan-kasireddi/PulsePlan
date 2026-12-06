import { beforeEach, describe, expect, it, vi } from "vitest";

// A failed Sensor Bio call must never overwrite stored measurements with blanks.
const saved: { rows: { date: string; steps: number | null }[]; logs: string[] } = { rows: [], logs: [] };
let stored: { date: string; steps: number | null }[] = [];
let failing: (url: string) => boolean = () => false;

vi.mock("@/server/sensorbio/http2", () => ({
  http2Get: async (url: string) => {
    if (failing(url)) return { status: 404, body: "" }; // 404: fails fast, no retries
    if (url.includes("/v1/step/details")) return { status: 200, body: JSON.stringify({ metrics: [{ type: "Steps", timeseries: [] }] }) };
    if (url.includes("/v1/sleep")) return { status: 200, body: JSON.stringify({ data: [] }) };
    return { status: 200, body: JSON.stringify({ data: {} }) };
  },
}));
vi.mock("@/server/db", () => ({
  getProfileRow: async () => null,
  upsertProfile: async () => {},
  loadDailyMetrics: async () => stored,
  saveDailyMetrics: async (rows: { date: string; steps: number | null }[]) => { saved.rows.push(...rows); },
  saveSleepSessions: async () => {},
  logSync: async (_p: string, status: string) => { saved.logs.push(status); },
}));
vi.mock("@/server/identity", () => ({ loadIdentityMap: async () => ({ p01: "sb-user-1" }), saveIdentityMap: async () => {} }));
vi.mock("@/server/participantNames", () => ({ namesForPseudonyms: () => ({}), saveParticipantNames: async () => {} }));

const { syncParticipant } = await import("@/server/sensorbio/client");
const TZ = "America/Chicago";

beforeEach(() => {
  process.env.SENSORBIO_API_KEY = "test";
  saved.rows = []; saved.logs = [];
  stored = [];
  failing = () => false;
});

describe("band sync keeps stored data when Sensor Bio fails", () => {
  it("skips days whose calls failed and logs a warning, not ok", async () => {
    let n = 0;
    failing = (u) => u.includes("/v1/scores") && n++ === 0; // first day's scores call fails
    const r = await syncParticipant("p01", TZ, 3);
    expect(saved.rows).toHaveLength(2);
    expect(r.days).toBe(3);
    expect(saved.logs.at(-1)).toBe("warning");
  });

  it("keeps previous step counts when the steps call fails", async () => {
    const { todayIn } = await import("@/lib/time");
    const today = todayIn(TZ);
    stored = [{ date: today, steps: 8123 }];
    failing = (u) => u.includes("/v1/step/details");
    await syncParticipant("p01", TZ, 1);
    expect(saved.rows[0].steps).toBe(8123);
    expect(saved.logs.at(-1)).toBe("warning");
  });

  it("saves nothing and throws when every day fails", async () => {
    failing = (u) => u.includes("/v1/scores");
    await expect(syncParticipant("p01", TZ, 3)).rejects.toThrow(/HTTP 404/);
    expect(saved.rows).toHaveLength(0);
  });
});
