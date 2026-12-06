import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/server/db", () => ({ getDoc: vi.fn(), putDoc: vi.fn(), listDocs: vi.fn(), getProfileRow: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
import { signAdmin, verifyAdminToken } from "@/server/access";
import { isBrowserId } from "@/server/secret";

describe("browser ids", () => {
  it("accepts only server-issued UUIDs, never system or account keys", () => {
    expect(isBrowserId("3f2b8a51-6c0e-4c1d-9a7e-2b1f0c9d8e7a")).toBe(true);
    for (const bad of ["__system__", "acct:3f2b8a51-6c0e-4c1d-9a7e-2b1f0c9d8e7a", "anonymous", "", undefined, "3F2B8A51-6C0E-4C1D-9A7E-2B1F0C9D8E7A x"]) expect(isBrowserId(bad)).toBe(false);
  });
});

describe("admin unlock is bound to the session that entered the passcode", () => {
  const prev = process.env.PULSEPLAN_ADMIN_PASSCODE;
  beforeAll(() => { process.env.PULSEPLAN_ADMIN_PASSCODE = "test-passcode-123"; process.env.PULSEPLAN_SESSION_SECRET = "x".repeat(40); });
  afterAll(() => { process.env.PULSEPLAN_ADMIN_PASSCODE = prev; });

  it("verifies only for the same uid", async () => {
    const t = await signAdmin("acct:alice");
    expect(await verifyAdminToken(t, "acct:alice")).toBe(true);
    expect(await verifyAdminToken(t, "acct:bob")).toBe(false); // another account after sign-out / sign-in
    expect(await verifyAdminToken(t, "guest-browser-id")).toBe(false); // signed out → anonymous browser id
    expect(await verifyAdminToken(t, "anonymous")).toBe(false);
  });

  it("rejects tampered or expired tokens", async () => {
    const t = await signAdmin("u1");
    const [exp, mac] = t.split(".");
    expect(await verifyAdminToken(`${Number(exp) + 1}.${mac}`, "u1")).toBe(false);
    expect(await verifyAdminToken(`${Date.now() - 1000}.${mac}`, "u1")).toBe(false);
    expect(await verifyAdminToken(undefined, "u1")).toBe(false);
  });
});
