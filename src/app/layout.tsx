import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "AirGuard — Карта воздушных угроз России",
  description: "Мультиисточниковый мониторинг БПЛА и воздушных угроз над территорией России: консенсус источников, два взаимно проверяющих watchdog и Android APK.",
  applicationName: "AirGuard",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="ru"><body>{children}</body></html>;
}
