import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  async headers() { return [
    { source: "/api/:path*", headers: [{ key: "X-Api-Version", value: "1" }, { key: "X-Content-Type-Options", value: "nosniff" }] },
    { source: "/downloads/airguard.apk", headers: [{ key: "Content-Type", value: "application/vnd.android.package-archive" }, { key: "Content-Disposition", value: "attachment; filename=airguard.apk" }] },
    { source: "/downloads/AirAlertMap-debug.apk", headers: [{ key: "Content-Type", value: "application/vnd.android.package-archive" }, { key: "Content-Disposition", value: "attachment; filename=AirAlertMap-debug.apk" }] },
    { source: "/assets/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] },
  ]; },
};
export default nextConfig;
