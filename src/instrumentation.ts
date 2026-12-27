export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.DEMO_MODE === "false") {
    const { pollSources } = await import("@/lib/ingest");
    const global = globalThis as typeof globalThis & { airguardWatchdog?: ReturnType<typeof setInterval> };
    if (!global.airguardWatchdog) {
      global.airguardWatchdog = setInterval(() => { pollSources().catch(() => {}); }, 10000);
      global.airguardWatchdog.unref?.();
      void pollSources().catch(() => {});
    }
  }
}
