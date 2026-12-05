import "server-only";
import { NextResponse } from "next/server";
import type { ZodType } from "zod";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });
}

export function fail(message: string, status = 400) {
  return json({ error: message }, status);
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<{ ok: true; data: T } | { ok: false; res: NextResponse }> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { ok: false, res: fail("Request body must be JSON.") };
  }
  const r = schema.safeParse(body);
  if (!r.success) return { ok: false, res: fail(`Invalid input: ${r.error.issues.map((i) => `${i.path.join(".") || "body"} ${i.message}`).join("; ")}`) };
  return { ok: true, data: r.data };
}
