import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildGreenLightInput, greenLightBase, requestGreenLight } from "@/server/greenlight";
import type { DailyMetrics } from "@/lib/types";
import { addDays } from "@/lib/time";

const DATE = "2026-12-05";
const row = (date: string, v: Partial<DailyMetrics>): DailyMetrics => ({ profileId: "p07", date, source: "sensorbio_api", recoveryScore: 70, sleepScore: null, activityScore: null, restingHr: null, hrv: null, respRate: null, steps: null, lastSyncAt: null, qualityNotes: [], ...v });
const week = (n: number, v: Partial<DailyMetrics>) => Array.from({ length: n }, (_, i) => row(addDays(DATE, -(i + 1)), v));

let reply: { status?: number; body?: unknown } = {};
let seen: { path?: string; auth?: string; body?: Record<string, unknown> } = {};
let server: http.Server;
let base = "";
beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen = { path: req.url, auth: req.headers.authorization, body: JSON.parse(raw) };
      res.writeHead(reply.status ?? 200, { "content-type": "application/json" });
      res.end(JSON.stringify(reply.body ?? {}));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => {
  reply = {}; seen = {};
  delete process.env.GREEN_LIGHT_URL;
  process.env.READINESS_MODEL_URL = `${base}/predict`;
  process.env.READINESS_MODEL_TOKEN = "test-token";
});

const good = [row(DATE, { restingHr: 60, hrv: 50, respRate: 14 }), ...week(7, { restingHr: 58, hrv: 55, respRate: 14 })];
const call = (metrics = good) => requestGreenLight({ date: DATE, activity: "30 minute run", durationMins: 30, metrics });

describe("Green Light input", () => {
  it("compares today with the median of the previous 7 days and never turns missing into 0", () => {
    const metrics = [row(DATE, { restingHr: 64, hrv: null }), ...week(5, { restingHr: 60, hrv: 50 }), row(addDays(DATE, -6), { restingHr: 70, hrv: 40 })];
    const i = buildGreenLightInput(DATE, metrics);
    const day = i.daily_data[0] as Record<string, { valid_readings: number }>;
    expect(day.heart_rate).toEqual({ average_bpm: 64, valid_readings: 1 });
    expect(day.hrv).toEqual({ average: null, valid_readings: 0 });
    expect(day.spo2).toEqual({ average_percent: null, valid_readings: 0 });
    expect(i.baseline_data.baseline_values.average_heart_rate_bpm).toEqual({ value: 60, valid_days: 6 });
    expect(i.used).toEqual(["Resting heart rate"]);
  });

  it("needs at least 4 days of history for a baseline", () => {
    const i = buildGreenLightInput(DATE, [row(DATE, { restingHr: 60, hrv: 50 }), ...week(3, { restingHr: 58, hrv: 55 })]);
    expect(i.used).toEqual([]);
  });
});

describe("Green Light request", () => {
  it("doesn't spend a Gemini call without two measurements with a baseline", async () => {
    const r = await call([row(DATE, { restingHr: 60 }), ...week(7, { restingHr: 58 })]);
    expect(r.called).toBe(false);
    expect(r.result.status).toBe("insufficient_data");
    expect(seen.path).toBeUndefined();
  });

  it("calls /readiness/interpret on the same service with the token and only numbers", async () => {
    reply.body = { verdict: "GO", reason: "Within range.", readiness_score: 100, ai_interpretation: "### WHY\nAll good.", model: "gemini-3.5-flash-lite" };
    const r = await call();
    expect(seen.path).toBe("/readiness/interpret");
    expect(seen.auth).toBe("Bearer test-token");
    expect(seen.body).toMatchObject({ activity: "30 minute run", duration_minutes: 30 });
    expect(JSON.stringify(seen.body)).not.toMatch(/p07|@|recovery/i);
    expect(r.result).toMatchObject({ status: "available", verdict: "GO", score: 100, model: "gemini-3.5-flash-lite" });
    expect(r.result.metricsUsed).toEqual(["Resting heart rate", "HRV", "Respiratory rate"]);
  });

  it("shows 'not enough data', never WAIT, when Green Light has no score", async () => {
    reply.body = { verdict: "WAIT", reason: "Insufficient biometric data.", readiness_score: null, ai_interpretation: "..." };
    const r = await call();
    expect(r.result).toMatchObject({ status: "insufficient_data", verdict: null });
  });

  it("rejects incomplete or odd replies", async () => {
    for (const body of [{ verdict: "MAYBE", readiness_score: 80, ai_interpretation: "x" }, { verdict: "GO", readiness_score: 80 }, { verdict: "GO", readiness_score: 180, ai_interpretation: "x" }]) {
      reply.body = body;
      const r = await call();
      expect(r.result.verdict).toBeNull();
    }
  });

  it("explains a rejected token and an unavailable AI", async () => {
    reply = { status: 401 };
    expect((await call()).result.message).toBe("Green Light rejected the token.");
    reply = { status: 502 };
    expect((await call()).result.message).toMatch(/unavailable/);
  });

  it("only uses https (or localhost) and reports when it isn't set up", async () => {
    process.env.READINESS_MODEL_URL = "http://green.example.com/predict";
    expect(greenLightBase()).toBeNull();
    expect((await call()).result.status).toBe("not_configured");
    process.env.READINESS_MODEL_URL = "https://green-light-api.onrender.com/predict";
    expect(greenLightBase()).toBe("https://green-light-api.onrender.com");
  });
});
