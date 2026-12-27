import { apiPost } from "@/lib/api";
export async function POST(request: Request) { return apiPost(request, "github/publish"); }
