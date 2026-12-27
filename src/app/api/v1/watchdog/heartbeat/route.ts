import { apiPost } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return apiPost(request, "watchdog/heartbeat");
}
