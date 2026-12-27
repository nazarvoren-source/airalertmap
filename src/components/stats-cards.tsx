"use client";
import { Radar, Plane, ShieldCheck, Radio, ArrowUpRight } from "lucide-react";
import type { Stats } from "@/lib/types";
import { useI18n } from "./i18n";

export default function StatsCards({ stats, demo }: { stats: Stats; demo: boolean }) {
  const { t } = useI18n();
  const cards = [
    { title: t("stat_active"), value: stats.alerts + stats.missiles, icon: Radar, color: "red", detail: t("sub_active"), trend: "▲", points: "0,24 12,24 18,17 29,20 36,12 46,18 55,7 64,13 72,4 82,9 94,2" },
    { title: t("stat_drones"), value: stats.drones, icon: Plane, color: "amber", detail: t("sub_drones"), trend: "▲", points: "0,25 12,20 21,24 32,10 43,17 52,13 61,15 74,4 83,9 94,2" },
    { title: t("stat_confirmed"), value: stats.confirmed, icon: ShieldCheck, color: "blue", detail: t("sub_confirmed"), trend: "≥ 75%", points: "0,28 12,22 23,25 34,16 45,19 53,8 64,14 73,5 84,8 94,0" },
    { title: t("stat_sources"), value: stats.sources_online, suffix: `/ ${stats.sources_total}`, icon: Radio, color: "green", detail: demo ? t("sub_sources_demo") : t("sub_sources"), trend: stats.sources_online ? "▲" : "…", points: "0,20 12,18 23,20 34,12 45,15 55,8 66,11 75,8 85,9 94,4" },
  ];
  return (
    <div className="stats-grid">
      {cards.map((c) => (
        <section key={c.title} className={`stat-card ${c.color}`}>
          <div className="stat-top"><span>{c.title}</span><c.icon size={18} /></div>
          <div className="stat-value">{c.value}<span>{c.suffix}</span>
            <div className="stat-spark">
              <svg viewBox="0 0 96 34">
                <defs><linearGradient id={`grad-${c.color}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".25" /><stop offset="100%" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
                <path d={`M${c.points.replaceAll(" ", " L")} L94,34 L0,34 Z`} fill={`url(#grad-${c.color})`} />
                <polyline points={c.points} fill="none" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            </div>
          </div>
          <div className="stat-bottom"><span className="stat-detail">{c.detail}</span><span className="stat-trend"><ArrowUpRight size={11} />{c.trend}</span></div>
        </section>
      ))}
    </div>
  );
}
