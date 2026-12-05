import { describe, expect, it } from "vitest";
import { mapDaily, mapScore, mapSleepSession } from "@/server/sensorbio/mapper";
import { importSummaryCsv, parseCsv } from "@/server/import/csv";
import { buildFeatures } from "@/server/model/adapter";

describe("Sensor Bio mapper", () => {
  it("treats absent/zero/processing scores as missing", () => {
    expect(mapScore({})).toBeNull();
    expect(mapScore({ value: 0 })).toBeNull();
    expect(mapScore({ value: 71, processing: true })).toBeNull();
    expect(mapScore({ value: 71, avg: 65 })).toBe(71);
  });
  it("rejects impossible zero cardiac values and keeps nulls", () => {
    const d = mapDaily({ profileId: "p01", date: "2026-12-01", scores: null, mainSleep: { start_timestamp: 1, end_timestamp: 2, biometrics: { resting_bpm: 0, hrv: 0, brpm: 14 } }, steps: null });
    expect(d.restingHr).toBeNull();
    expect(d.hrv).toBeNull();
    expect(d.respRate).toBe(14);
    expect(d.steps).toBeNull();
    expect(d.qualityNotes.length).toBe(2);
  });
  it("maps a sleep session: asleep = light+deep+REM, wake date from tz offset", () => {
    const start = Date.UTC(2026, 11, 4, 5, 0); // 23:00 CST Dec 3
    const end = Date.UTC(2026, 11, 4, 13, 0); // 07:00 CST Dec 4
    const s = mapSleepSession("p01", { start_timestamp: start, end_timestamp: end, tz_offset: -360, light_sleep_mins: 240, deep_sleep_mins: 90, rem_sleep_mins: 100, wakeup_time: end }, "sensorbio_api")!;
    expect(s.asleepMins).toBe(430);
    expect(s.inBedMins).toBe(480);
    expect(s.wakeDate).toBe("2026-12-04");
  });
});

describe("summary CSV import", () => {
  const csv = `Name,Email,Last Sync At,Recovery,Sleep,Activity,Steps,Steps Average,Calories,Calories Average,HRV,HRV Improvement vs Baseline,RHR,RHR Improvement vs Baseline,Resp,Resp Improvement vs Baseline
"Doe, A",a@example.com,2026-12-04T14:00:00Z,72,81,55,8000,7000,2100,2000,61,5,54,-2,14.2,0
B,b@example.com,2026-12-04T09:00:00Z,,0,,,,,,0,,0,,,`;
  it("parses quoted fields", () => expect(parseCsv(csv)[1][0]).toBe("Doe, A"));
  it("imports only verified columns, pseudonymises identities, treats blanks/zeros as missing", () => {
    const ids: string[] = [];
    const r = importSummaryCsv(csv, { pseudonymFor: (i) => (ids.push(i), `i0${ids.length}`) });
    expect(r.metrics).toHaveLength(2);
    expect(r.metrics[0]).toMatchObject({ profileId: "i01", recoveryScore: 72, sleepScore: 81, hrv: 61, restingHr: 54, steps: 8000, date: "2026-12-04" });
    expect(JSON.stringify(r.metrics)).not.toContain("example.com");
    expect(r.metrics[1]).toMatchObject({ recoveryScore: null, sleepScore: null, hrv: null, restingHr: null, steps: null });
    expect(r.ignoredColumns).toContain("Calories");
    expect(r.ignoredColumns).toContain("HRV Improvement vs Baseline");
  });
});

describe("model features", () => {
  it("marks missing features instead of imputing", () => {
    const f = buildFeatures("2026-12-05", [], []);
    expect(f.every((x) => x.missing && x.value === null)).toBe(true);
  });
});
