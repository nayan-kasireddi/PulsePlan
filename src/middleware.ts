import { NextResponse, type NextRequest } from "next/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Give each browser an anonymous id that scopes its own settings, plans and check-ins.
 * Only server-issued UUIDs are accepted; a missing or hand-edited value is replaced.
 */
export function middleware(req: NextRequest) {
  if (UUID.test(req.cookies.get("pp_uid")?.value ?? "")) return NextResponse.next();
  const id = crypto.randomUUID();
  // Make the new id visible to this same request's server code, then persist it.
  req.cookies.set("pp_uid", id);
  const res = NextResponse.next({ request: { headers: req.headers } });
  res.cookies.set("pp_uid", id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 });
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|images|favicon.ico|sw.js).*)"] };
