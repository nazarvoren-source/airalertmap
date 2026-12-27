import { db } from "@/db";
import { sql } from "drizzle-orm";
import { json, APP_VERSION, featureFlags } from "@/lib/config";
import { getDashboard } from "@/lib/store";
import { watchdogStatus } from "@/lib/watchdog";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    const data = await getDashboard();
    const wd = await watchdogStatus();
    const online = data.sources.filter((s) => s.status === "online").length;
    const stale = Boolean(data.last_success_at) && Date.now() - Date.parse(data.last_success_at as string) > 300000;
    const live = !featureFlags().demo_mode;
    const wdBad = live && (wd.alpha.status !== "ok" || wd.beta.status !== "ok");
    const degraded = (live && online === 0) || wdBad;
    return json({
      status: stale ? "stale" : degraded ? "degraded" : "ok",
      ui_level: stale ? "red" : degraded ? "yellow" : "green",
      version: APP_VERSION,
      last_success_at: data.last_success_at,
      watchdog: { alpha: wd.alpha.status, beta: wd.beta.status },
    });
  } catch {
    return json({ status: "degraded", ui_level: "yellow", version: APP_VERSION, last_success_at: null, watchdog: { alpha: "stale", beta: "stale" } }, 503);
  }
}
