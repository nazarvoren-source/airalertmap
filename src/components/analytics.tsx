"use client";
import { Activity, Clock3, Radio, ShieldCheck, Bot, Flame, AlertTriangle } from "lucide-react";
import type { DashboardData, WatchdogState } from "@/lib/types";

export default function Analytics({ data, watchdog }: { data: DashboardData; watchdog: WatchdogState | null }) {
  const hours = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00"];
  const values = [3, 5, 4, 8, 6, 10, 7, 12, 9, 14, 11, data.stats.active];
  const consistency = data.sources.map((s) => s.consistency_score);
  const averageConsistency = consistency.length ? consistency.reduce((a, b) => a + b, 0) / consistency.length : 0;
  return (
    <div className="analytics-view">
      {watchdog && !watchdog.mutual_ok && <div className="notice red"><AlertTriangle size={17} /><span>Alpha и Beta не согласованы: вердикты расходятся или один из watchdog не отвечает. Данные могут быть неполными.</span></div>}
      <div className="analytics-grid">
        <section className="panel chart-panel">
          <div className="panel-heading"><h2><Activity size={18} />Динамика событий</h2><span className="muted">Последние 12 часов · {data.features.demo_mode ? "демо" : "UTC"}</span></div>
          <div className="bar-chart">
            {values.map((v, i) => <div className="bar-column" key={i}><span>{v}</span><div style={{ height: `${Math.max(4, (v / 16) * 190)}px` }} className={i === 11 ? "current" : ""} /><small>{hours[i]}</small></div>)}
          </div>
          <div className="chart-legend"><i className="legend-dot blue" />Активные события<span>{data.stats.destroyed} взрывов за период</span></div>
        </section>
        <section className="panel latency-panel">
          <div className="panel-heading"><h2><Clock3 size={18} />Задержка доставки</h2><span className="badge green">{data.features.demo_mode ? "Демо" : "Live"}</span></div>
          <div className="latency-value">{(data.stats.latency_median_ms / 1000).toFixed(2)}<span>сек</span></div>
          <p>Медианная задержка источников</p>
          <div className="latency-row"><span>P95</span><strong>{(data.stats.latency_p95_ms / 1000).toFixed(2)} с</strong></div>
          <div className="latency-row"><span>Отображение у клиента</span><strong>{data.stats.client_display_latency_ms} мс</strong></div>
          <div className="latency-row"><span>Приоритетные регионы</span><strong>15 с опрос</strong></div>
          <div className="notice green"><ShieldCheck size={18} /><span>Watchdog Alpha и Beta взаимно проверяют друг друга каждые 30 секунд и перезапускают зависшие задачи.</span></div>
        </section>
      </div>
      <div className="analytics-grid watchdog-analytics">
        <section className="panel source-performance">
          <div className="panel-heading"><h2><Radio size={18} />Качество и consistency источников</h2><span className="muted">средний consistency {Math.round(averageConsistency * 100)}%</span></div>
          <div className="performance-grid">
            {data.sources.map((s) => (
              <div className="performance-item" key={s.source}>
                <div><span className={`status-dot ${s.status === "online" ? "green" : "gray"}`} /><strong>{s.name}</strong><span>q{Math.round(s.quality_score * 100)}% · c{Math.round(s.consistency_score * 100)}%</span></div>
                <div className="performance-track"><i className={s.consistency_grade} style={{ width: `${s.consistency_score * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </section>
        <section className="panel watchdog-panel">
          <div className="panel-heading"><h2><Bot size={18} />Watchdog Alpha / Beta</h2></div>
          <div className="watchdog-analytics-cards">
            {(["alpha", "beta"] as const).map((name) => {
              const node = watchdog?.[name];
              return (
                <div className={`wd-card ${node?.status ?? "stale"}`} key={name}>
                  <strong>{name === "alpha" ? "Alpha" : "Beta"}</strong>
                  <span>{node?.status === "ok" ? "активен" : node?.status === "degraded" ? "деградация" : "нет сигнала"}</span>
                  <dl>
                    <div><dt>Heartbeat</dt><dd>{node?.last_heartbeat_at?.slice(11, 19) ?? "—"}</dd></div>
                    <div><dt>Видит партнёра</dt><dd>{node?.peer_ok ? "да" : "нет"}</dd></div>
                    <div><dt>Вердикт</dt><dd>{node?.verdict ?? "—"}</dd></div>
                    <div><dt>Перезапуски</dt><dd>{Object.values(node?.restarts ?? {}).reduce((a, b) => a + b, 0)}</dd></div>
                  </dl>
                </div>
              );
            })}
          </div>
          <div className="latency-row"><span>Согласованность (alpha_beta_agree)</span><strong>{watchdog ? (watchdog.mutual_ok ? "да" : "нет") : "—"}</strong></div>
          <div className="latency-row"><span>Событий с взрывом (destroyed)</span><strong><Flame size={13} /> {data.stats.destroyed}</strong></div>
          <div className="latency-row"><span>Событий в приоритетных регионах</span><strong>{data.stats.priority_events}</strong></div>
        </section>
      </div>
    </div>
  );
}
