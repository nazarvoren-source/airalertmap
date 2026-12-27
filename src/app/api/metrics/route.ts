import { getDashboard } from "@/lib/store";
export const dynamic = "force-dynamic";
export async function GET() {
  const { stats, sources } = await getDashboard();
  const lines = ["# HELP airguard_active_events Active visible events", "# TYPE airguard_active_events gauge", `airguard_active_events ${stats.active}`, "# HELP airguard_source_latency_ms Source latency", "# TYPE airguard_source_latency_ms gauge", ...sources.map((s) => `airguard_source_latency_ms{source="${s.source}"} ${s.latency_ms}`), `airguard_sources_online ${stats.sources_online}`, `airguard_client_display_latency_ms ${stats.client_display_latency_ms}`];
  return new Response(lines.join("\n") + "\n", { headers: { "Content-Type": "text/plain; version=0.0.4; charset=utf-8", "X-Api-Version": "1" } });
}
