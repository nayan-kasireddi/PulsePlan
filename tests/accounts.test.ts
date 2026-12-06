import { beforeAll, describe, expect, it, vi } from "vitest";

// In-memory stand-in for the user_docs store.
const docs = new Map<string, unknown>();
const k = (u: string, p: string, kind: string, key: string) => [u, p, kind, key].join("|");
vi.mock("@/server/db", () => ({
  getDoc: async (u: string, p: string, kind: string, key = "_") => (docs.get(k(u, p, kind, key)) ?? null),
  putDoc: async (u: string, p: string, kind: string, key: string, v: unknown) => { docs.set(k(u, p, kind, key), structuredClone(v)); },
  listDocs: async (u: string, p: string, kind: string) => [...docs.entries()].filter(([x]) => x.startsWith([u, p, kind, ""].join("|"))).map(([x, value]) => ({ key: x.split("|")[3], value })),
}));

let A: typeof import("@/server/accounts");
beforeAll(async () => {
  process.env.PULSEPLAN_SESSION_SECRET = "test-secret-for-unit-tests";
  A = await import("@/server/accounts");
});

describe("accounts", () => {
  it("stores a salted hash, never the password, and checks logins", async () => {
    const acc = await A.createAccount("Runner@Example.com ", "correct horse");
    expect(acc.email).toBe("runner@example.com");
    expect(JSON.stringify([...docs.values()])).not.toContain("correct horse");
    expect(await A.checkLogin("runner@example.com", "correct horse")).not.toBeNull();
    expect(await A.checkLogin("runner@example.com", "wrong password")).toBeNull();
    expect(await A.checkLogin("nobody@example.com", "correct horse")).toBeNull();
    await expect(A.createAccount("runner@example.com", "another one")).rejects.toThrow(/already exists/);
  });

  it("links an account to exactly one participant with a single-use invite code", async () => {
    const { code } = await A.createInvite("p06");
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(JSON.stringify([...docs.values()])).not.toContain(code); // only a hash is stored
    const acc = await A.createAccount("p6@example.com", "password123", code.toLowerCase().replace("-", " "));
    expect(acc.profileId).toBe("p06");
    await expect(A.createAccount("thief@example.com", "password123", code)).rejects.toThrow(/not valid/);
    expect((await A.linkedProfiles()).has("p06")).toBe(true);
  });

  it("rejects made-up codes", async () => {
    const acc = await A.createAccount("x@example.com", "password123");
    await expect(A.linkAccount(acc, "ABCD-EFGH")).rejects.toThrow(/not valid/);
  });

  it("verifies only untampered, unexpired session cookies", () => {
    const { value } = A.signSession("runner@example.com");
    expect(A.verifySession(value)).toBe("runner@example.com");
    const [e, exp, mac] = value.split(".");
    const other = Buffer.from("p6@example.com").toString("base64url");
    expect(A.verifySession(`${other}.${exp}.${mac}`)).toBeNull();
    expect(A.verifySession(`${e}.${Number(exp) + 1}.${mac}`)).toBeNull();
    expect(A.verifySession("garbage")).toBeNull();
    expect(A.verifySession(undefined)).toBeNull();
  });
});
