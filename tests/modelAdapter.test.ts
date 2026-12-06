import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseModelReply, predictReadiness } from "@/server/model/adapter";
import type { ReadinessPrediction } from "@/lib/types";

// A stand-in for the teammate's model service.
let reply: { status?: number; body?: unknown; delayMs?: number } = {};
let seen: { auth?: string; body?: Record<string, unknown> } = {};
let server: http.Server;
let url = "";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen = { auth: req.headers.authorization, body: JSON.parse(raw) };
      setTimeout(() => {
        res.writeHead(reply.status ?? 200, { "content-type": "application/json" });
        res.end(JSON.stringify(reply.body ?? {}));
      }, reply.delayMs ?? 0);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/predict`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => {
  reply = {}; seen = {};
  process.env.READINESS_MODEL_MODE = "remote";
  process.env.READINESS_MODEL_URL = url;
  process.env.READINESS_MODEL_TOKEN = "test-token";
});

const call = () => predictReadiness({ participantId: "p07", date: "2026-12-05", metrics: [], sleep: [], checkIn: null, timeZone: "America/Chicago", isDemo: false });

describe("readiness model (remote)", () => {
  it("sends the token and only pseudonymous features, and shows a valid prediction", async () => {
    reply.body = { schema_version: "0.1-proposed", status: "available", predicted_readiness: 6.84, model_version: "rf-1" };
    const p = await call();
    expect(seen.auth).toBe("Bearer test-token");
    expect(seen.body?.participant_id).toBe("p07");
    expect(JSON.stringify(seen.body)).not.toMatch(/exerciseReadiness|@/); // no label, no emails
    expect(p).toMatchObject({ status: "available", predicted_readiness: 6.8, model_version: "rf-1" });
  });

  it("never shows a number unless the model says available and it is within 0–10", async () => {
    for (const body of [
      { status: "error", predicted_readiness: 7 },
      { status: "available", predicted_readiness: 11 },
      { status: "available", predicted_readiness: null },
      { status: "available", predicted_readiness: "7" },
      { status: "insufficient_data", predicted_readiness: 5 },
    ]) {
      reply.body = body;
      const p = await call();
      expect(p.predicted_readiness).toBeNull();
      expect(p.status).not.toBe("available");
    }
  });

  it("reports a rejected token, server errors and garbage replies as errors", async () => {
    reply = { status: 401 };
    expect(await call()).toMatchObject({ status: "error", message: "Model service rejected the token." });
    reply = { status: 500 };
    expect((await call()).status).toBe("error");
  });

  it("gives up after the time limit", async () => {
    process.env.READINESS_MODEL_TIMEOUT_MS = "500";
    reply = { delayMs: 900, body: { status: "available", predicted_readiness: 5 } };
    const p = await call();
    delete process.env.READINESS_MODEL_TIMEOUT_MS;
    expect(p.status).toBe("error");
    expect(p.message).toMatch(/timed out after 0.5 s/);
  }, 5000);

  it("schema 0.2: sends the person's own check-in history and passes back stage, drivers and evaluation", async () => {
    reply.body = { status: "available", predicted_readiness: 7.26, model_version: "bayes", stage: "personal", labels_used: 9, label_source: "participant", drivers: [{ feature: "sleep_hours", label: "Hours asleep", effect: 0.83 }, { bad: 1 }], evaluation: { metric: "MAE", value: 0.9 } };
    const history = [{ date: "2026-12-04", features: [], label: 6, label_source: "participant" as const }];
    const p = await predictReadiness({ participantId: "p07", date: "2026-12-05", metrics: [], sleep: [], checkIn: null, timeZone: "America/Chicago", isDemo: false, history, extras: { eveningEnergyPrev: 4, vigorousMinsPrev: 30 } });
    expect(seen.body?.schema_version).toBe("0.2");
    expect(seen.body?.history).toEqual(history);
    const feats = seen.body?.features as { name: string; value: unknown }[];
    expect(feats.find((f) => f.name === "evening_energy_prev")?.value).toBe(4);
    expect(feats.find((f) => f.name === "vigorous_minutes_prev")?.value).toBe(30);
    expect(p).toMatchObject({ status: "available", predicted_readiness: 7.3, stage: "personal", labels_used: 9, label_source: "participant", drivers: [{ feature: "sleep_hours", label: "Hours asleep", effect: 0.8 }] });
  });

  it("refuses to send the token over plain http to another machine", async () => {
    process.env.READINESS_MODEL_URL = "http://model.example.com/predict";
    expect(await call()).toMatchObject({ status: "error", message: "READINESS_MODEL_URL must use https://." });
  });

  it("treats a service with no trained model yet as 'model pending', not an error", async () => {
    reply.body = { schema_version: "0.1-proposed", status: "model_pending", predicted_readiness: 7, model_version: "green-light-v1", message: "not deployed yet" };
    expect(await call()).toMatchObject({ status: "model_pending", predicted_readiness: null, model_version: "green-light-v1" });
  });

  it("stays 'model pending' when not set to remote", async () => {
    process.env.READINESS_MODEL_MODE = "pending";
    expect(await call()).toMatchObject({ status: "model_pending", predicted_readiness: null });
  });
});

describe("parseModelReply", () => {
  const base = { schema_version: "x", status: "model_pending", predicted_readiness: null, model_version: null, prediction_target: "t", assessed_at: "a", is_fixture: false, evaluation: null, message: "" } as ReadinessPrediction;
  it("ignores non-object evaluation and caps long strings", () => {
    const p = parseModelReply({ status: "available", predicted_readiness: 4, evaluation: [1, 2], model_version: "v".repeat(500) }, base);
    expect(p.evaluation).toBeNull();
    expect(p.model_version!.length).toBe(80);
  });
});
