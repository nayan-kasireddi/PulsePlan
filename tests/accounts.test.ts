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
  delete process.env.PULSEPLAN_SESSION_SECRET; // exercise the stored random key (never the passcode)
  process.env.PULSEPLAN_ADMIN_PASSCODE = "short-pass";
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

  it("verifies only untampered, unexpired session cookies", async () => {
    const { value } = await A.signSession({ email: "runner@example.com", id: "id-1" });
    expect(await A.verifySession(value)).toEqual({ email: "runner@example.com", id: "id-1" });
    const [e, i, exp, mac] = value.split(".");
    const other = Buffer.from("p6@example.com").toString("base64url");
    expect(await A.verifySession(`${other}.${i}.${exp}.${mac}`)).toBeNull();
    expect(await A.verifySession(`${e}.${Buffer.from("id-2").toString("base64url")}.${exp}.${mac}`)).toBeNull();
    expect(await A.verifySession(`${e}.${i}.${Number(exp) + 1}.${mac}`)).toBeNull();
    expect(await A.verifySession(`${e}.${i}.${exp}.${"é".repeat(mac.length)}`)).toBeNull(); // non-ASCII must not throw
    expect(await A.verifySession("garbage")).toBeNull();
    expect(await A.verifySession(undefined)).toBeNull();
  });

  it("never signs cookies with a key derived from the admin passcode", async () => {
    const crypto = await import("node:crypto");
    const { value } = await A.signSession({ email: "a@example.com", id: "x" });
    const [e, i, exp, mac] = value.split(".");
    const guess = crypto.createHmac("sha256", "pp:short-pass").update(`session.${e}.${i}.${exp}`).digest("base64url");
    expect(mac).not.toBe(guess);
    const stored = [...docs.entries()].find(([x]) => x.includes("|secret|"));
    expect((stored?.[1] as { value: string }).value.length).toBeGreaterThanOrEqual(40);
  });
});

describe("account-level admin unlock and admin self-link (cross-device)", () => {
  it("stores the admin unlock on the account and clears it", async () => {
    const { accountAdmin } = await import("@/server/access");
    const acc = await A.createAccount("admin@example.com", "password123");
    expect(accountAdmin((await A.getAccount(acc.email))!)).toBe(false);
    await A.setAccountAdmin(acc, Date.now() + 3600_000);
    expect(accountAdmin((await A.getAccount(acc.email))!)).toBe(true); // any device reading this account
    await A.setAccountAdmin(acc, Date.now() - 1);
    expect(accountAdmin((await A.getAccount(acc.email))!)).toBe(false); // expired
    await A.setAccountAdmin(acc, Date.now() + 3600_000);
    await A.setAccountAdmin(acc, null);
    expect(accountAdmin((await A.getAccount(acc.email))!)).toBe(false); // Lock / Sign out
  });

  it("ignores a stale session for a re-created email", async () => {
    await A.setAccountAdmin({ email: "admin@example.com", id: "someone-else" }, Date.now() + 3600_000);
    expect((await A.getAccount("admin@example.com"))!.adminUntil ?? null).toBeNull();
  });

  it("links an admin's own account to a participant and keeps the admin unlock", async () => {
    const acc = (await A.getAccount("admin@example.com"))!;
    await A.setAccountAdmin(acc, Date.now() + 3600_000);
    await A.linkAccountToProfile(acc, "p12"); // `acc` is a stale copy without adminUntil
    const after = (await A.getAccount("admin@example.com"))!;
    expect(after.profileId).toBe("p12");
    expect(after.adminUntil).toBeGreaterThan(Date.now());
  });
});
