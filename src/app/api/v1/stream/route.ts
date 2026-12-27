import { getDashboard } from "@/lib/store";
import { validClient } from "@/lib/config";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!validClient(request)) return Response.json({ error: "X-Client-Version required" }, { status: 400, headers: { "X-Api-Version": "1", "Content-Type": "application/json; charset=utf-8" } });
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval>;
  const stream = new ReadableStream({ start(controller) {
    let last = "";
    const send = async () => { try { const data = await getDashboard(); const key = data.events.map((e) => e.id + e.updated_at).join("|"); if (key !== last) { controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "snapshot", events: data.events, stats: data.stats })}\n\n`)); last = key; } else controller.enqueue(encoder.encode(`: heartbeat\n\n`)); } catch { controller.enqueue(encoder.encode(`: retry\n\n`)); } };
    void send(); timer = setInterval(send, 10000); request.signal.addEventListener("abort", () => { clearInterval(timer); try { controller.close(); } catch {} });
  }, cancel() { clearInterval(timer); } });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Api-Version": "1" } });
}
