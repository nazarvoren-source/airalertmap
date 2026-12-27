import { apiGet, apiPost } from "@/lib/api";
export const dynamic = "force-dynamic";
export async function GET(request: Request) { return apiGet(request, "health/sources"); }

export async function POST(request: Request) { return apiPost(request, "health/sources"); }
