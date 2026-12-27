import { apiGet } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ regionId: string }> }) {
  const { regionId } = await context.params;
  return apiGet(request, `regions/${regionId}/sources`);
}
