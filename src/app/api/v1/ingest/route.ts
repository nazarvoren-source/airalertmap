import { ingestMessage } from "@/lib/ingest";
import { json, validClient } from "@/lib/config";
import { listEvents } from "@/lib/store";
export async function POST(request: Request) {
  if (!validClient(request)) return json({ error: "X-Client-Version required" }, 400);
  if (process.env.WORKER_KEY && request.headers.get("X-Worker-Key") !== process.env.WORKER_KEY) return json({ error: "Unauthorized" }, 401);
  try { const b = await request.json(); if (typeof b.text !== "string" || b.text.length > 20000 || typeof b.source !== "string" || typeof b.message_id !== "string") return json({ error: "Invalid event" }, 400); await ingestMessage(b.source, b.text, b.message_id, b.published_at || new Date().toISOString(), b.latency_ms || 0, b.received_at || new Date().toISOString(), b.source_url || ""); const all = await listEvents(); return json({ event: all.find((e) => e.sources.some((s) => s.source === b.source && s.message_id === b.message_id)) || null }); }
  catch { return json({ error: "Ingestion failed" }, 400); }
}
