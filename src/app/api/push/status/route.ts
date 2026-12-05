import { json } from "@/server/http";
import { pushStatus } from "@/server/push";

export const dynamic = "force-dynamic";
export async function GET() {
  return json(pushStatus());
}
