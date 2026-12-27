"use client";
import { useState } from "react";
import { Radio, RefreshCw, ShieldCheck, Clock3, AlertTriangle, Activity, Bot } from "lucide-react";
import type { SourceHealth, WatchdogState } from "@/lib/types";
import { Modal, SourceDot } from "./ui";

// Spec 8.6: status, quality_score, consistency_score column, Alpha/Beta block, red plate on disagreement.
export default function SourcesPanel({ sources, demo, watchdog, onClose, onRefresh }: { sources: SourceHealth[]; demo: boolean; watchdog: WatchdogState | null; onClose: () => void; onRefresh: () => void }) {
  const [filter, setFilter] = useState("all");
  const filtered = sources.filter((s) => filter === "all" || s.type === filter || (filter === "priority" && s.name.startsWith("radar_")));
  const downs = sources.filter((s) => s.status === "offline").length;
  const disagree = watchdog ? !watchdog.mutual_ok : false;
  const alert = downs >= 2 || disagree;

  return (
    <Modal title="Статус источников и watchdog" subtitle="5-кратная сверка · Alpha и Beta проверяют друг друга" onClose={onClose} wide>
      {alert && <div className="notice red"><AlertTriangle size={17} /><span>{disagree ? "Alpha и Beta не согласованы (alpha_beta_agree = false). Результаты могут быть недостоверны." : `${downs} источника недоступно — включён резервный режим.`}</span></div>}
      {demo && <div className="notice amber"><AlertTriangle size={17} /><span>Демонстрационный режим: статусы и consistency_score ниже — тестовые значения.</span></div>}

      <div className="source-summary">
        <div><Radio size={19} /><strong>{sources.filter((s) => s.status === "online").length}</strong><span>онлайн</span></div>
        <div><Activity size={19} /><strong>{Math.round((sources.reduce((n, s) => n + s.consistency_score, 0) / Math.max(1, sources.length)) * 100)}%</strong><span>средний consistency</span></div>
        <div><Clock3 size={19} /><strong>5×</strong><span>сверок на источник</span></div>
      </div>

      <div className="watchdog-cards">
        {(["alpha", "beta"] as const).map((name) => {
          const node = watchdog?.[name];
          return (
            <div className={`watchdog-card ${node?.status ?? "stale"}`} key={name}>
              <header><Bot size={17} /><strong>Watchdog {name === "alpha" ? "Alpha" : "Beta"}</strong><span className={`wd-status ${node?.status ?? "stale"}`}>{node?.status === "ok" ? "активен" : node?.status === "degraded" ? "деградация" : "нет сигнала"}</span></header>
              <dl>
                <div><dt>Последний heartbeat</dt><dd>{node?.last_heartbeat_at ? node.last_heartbeat_at.slice(11, 19) + " UTC" : "—"}</dd></div>
                <div><dt>Видит партнёра</dt><dd>{node?.peer_ok ? "да" : "нет"}</dd></div>
                <div><dt>Вердикт</dt><dd>{node?.verdict ?? "—"}</dd></div>
                <div><dt>Перезапуски</dt><dd>{Object.values(node?.restarts ?? {}).reduce((a, b) => a + b, 0)}</dd></div>
              </dl>
              {node?.anomalies?.length ? <p className="wd-anomalies">{node.anomalies.slice(-2).map((a) => a.task).join(", ")}</p> : null}
            </div>
          );
        })}
      </div>

      <div className="source-filters">
        <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>Все</button>
        <button className={filter === "telegram" ? "active" : ""} onClick={() => setFilter("telegram")}>Telegram</button>
        <button className={filter === "aggregator" ? "active" : ""} onClick={() => setFilter("aggregator")}>Агрегаторы</button>
        <button className={filter === "priority" ? "active" : ""} onClick={() => setFilter("priority")}>Приграничные</button>
        <button className="refresh-button" onClick={onRefresh}><RefreshCw size={14} />Проверить сейчас</button>
      </div>

      <div className="sources-table">
        <div className="sources-table-head"><span>Источник</span><span>Вес</span><span>Quality</span><span>Consistency</span><span>Задержка</span><span>Статус</span></div>
        {filtered.map((s) => (
          <div className="source-row" key={s.source}>
            <div>
              <SourceDot status={s.status} />
              <span><strong>{s.name}</strong><small>{s.type === "aggregator" ? "агрегатор" : s.name === "kpszsu" ? "эталон (только сверка)" : s.shadow_mode ? "shadow mode" : "Telegram-канал"}</small></span>
            </div>
            <span className="weight-value">{s.weight_base.toFixed(2)}</span>
            <span>{Math.round(s.quality_score * 100)}%</span>
            <span className={`consistency ${s.consistency_grade}`}>{Math.round(s.consistency_score * 100)}%<small>{s.consistency_label !== "ok" ? s.consistency_label : ""}</small></span>
            <span>{s.latency_ms ? `${(s.latency_ms / 1000).toFixed(2)} с` : "—"}</span>
            <span className={`source-status ${s.status}`}>{s.status === "online" ? "Онлайн" : s.status === "degraded" ? "Деградация" : "Оффлайн"}</span>
          </div>
        ))}
      </div>

      <div className="notice"><ShieldCheck size={18} /><span>Consistency score — насколько стабильно источник выдаёт информацию при 5-кратной перепроверке (интервал 30 с, окно 10 мин). Ниже 0.5 источник помечается unstable и не участвует в консенсусе, ниже 0.3 — unreliable с алертом оператору.</span></div>
    </Modal>
  );
}
