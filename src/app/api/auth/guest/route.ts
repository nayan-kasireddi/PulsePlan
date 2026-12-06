import { cookies } from "next/headers";
import { GUEST_COOKIE } from "@/server/accounts";
import { json } from "@/server/http";

/** "Explore the demo": browse the synthetic demo without an account. */
export async function POST() {
  (await cookies()).set(GUEST_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 86400 });
  return json({ ok: true });
}
