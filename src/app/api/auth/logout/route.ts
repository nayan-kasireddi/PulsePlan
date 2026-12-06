import { cookies } from "next/headers";
import { GUEST_COOKIE, SESSION_COOKIE } from "@/server/accounts";
import { PROFILE_COOKIE } from "@/server/access";
import { json } from "@/server/http";

export async function POST() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(GUEST_COOKIE);
  jar.delete(PROFILE_COOKIE);
  return json({ ok: true });
}
