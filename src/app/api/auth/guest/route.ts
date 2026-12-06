import { cookies } from "next/headers";
import { GUEST_COOKIE } from "@/server/accounts";
import { ADMIN_COOKIE, PROFILE_COOKIE } from "@/server/access";
import { json } from "@/server/http";

/** "Explore the demo": browse the synthetic demo without an account. Admin access never carries over. */
export async function POST() {
  const jar = await cookies();
  jar.set(GUEST_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 86400 });
  jar.delete(ADMIN_COOKIE);
  jar.delete(PROFILE_COOKIE);
  return json({ ok: true });
}
