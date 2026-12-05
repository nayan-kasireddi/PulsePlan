import { NextResponse, type NextRequest } from "next/server";

/** Give each browser an anonymous id that scopes its own settings, plans and check-ins. */
export function middleware(req: NextRequest) {
  if (req.cookies.get("pp_uid")) return NextResponse.next();
  const id = crypto.randomUUID();
  // Make the new id visible to this same request's server code, then persist it.
  req.cookies.set("pp_uid", id);
  const res = NextResponse.next({ request: { headers: req.headers } });
  res.cookies.set("pp_uid", id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 365 * 86400 });
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|images|favicon.ico|sw.js).*)"] };
