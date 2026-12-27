import { apiGet } from "@/lib/api";
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) { return apiGet(request, "event", (await context.params).id); }
