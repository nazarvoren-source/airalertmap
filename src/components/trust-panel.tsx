"use client";
import { useEffect, useMemo, useState } from "react";
import { ShieldCheck, ExternalLink, Check, RotateCcw, Save, AlertTriangle, ListFilter } from "lucide-react";
import type { SourceHealth } from "@/lib/types";
import { LEVEL_A } from "@/lib/verify";
import { PRIORITY_SOURCES, REGION_SOURCES, loadPreset, loadShowHidden, loadTrusted, presetSources, saveShowHidden, saveTrusted, type TrustPreset } from "@/lib/trust";
import { Modal, SourceDot, Toggle } from "./ui";

// Spec 4.3.1: source trust screen — checkboxes, presets, indicator, save/reset.
const PRESETS: { id: TrustPreset; label: string; hint: string }[] = [
  { id: "all", label: "Все источники", hint: "по умолчанию" },
  { id: "official", label: "Только официальные", hint: "уровень A" },
  { id: "priority", label: "Приоритетные регионы", hint: "7 приграничных" },
  { id: "strict", label: "Строгий режим", hint: "A + consistency ≥ 0.9" },
  { id: "custom", label: "Мой набор", hint: "сохраняется автоматически" },
];

export function levelOf(source: string) {
  if (LEVEL_A.has(source)) return "A";
  const weight = Number(source.split(":")[1] ? "" : "");
  void weight;
  return "B";
}

export default function TrustPanel({ sources, onClose, onApplied }: { sources: SourceHealth[]; onClose: () => void; onApplied: (selected: string[] | null, preset: TrustPreset) => void }) {
  const [preset, setPreset] = useState<TrustPreset>(loadPreset());
  const [selected, setSelected] = useState<string[]>(() => loadTrusted() ?? presetSources(loadPreset(), sources));
  const [showHidden, setShowHidden] = useState(loadShowHidden());
  const [saved, setSaved] = useState(false);

  useEffect(() => { setSelected(presetSources(preset, sources)); }, [preset, sources]);

  const groups = useMemo(() => {
    const byLevel = (level: string) => sources.filter((s) => (LEVEL_A.has(s.source) ? "A" : s.type === "aggregator" ? "C" : "B") === level);
    return [
      { title: "Уровень A — высоковеренные", items: byLevel("A") },
      { title: "Уровень B — мониторинговые", items: byLevel("B") },
      { title: "Уровень C — OSINT и агрегаторы", items: byLevel("C") },
    ];
  }, [sources]);

  const total = sources.length;
  const count = selected.length;
  const minimum = 2;

  function toggle(source: string) {
    setSelected((current) => (current.includes(source) ? current.filter((s) => s !== source) : [...current, source]));
    setPreset("custom");
  }
  function applyPreset(next: TrustPreset) {
    setPreset(next);
    setSelected(presetSources(next, sources));
  }
  function save() {
    saveTrusted(selected.length === total ? null : selected, preset);
    saveShowHidden(showHidden);
    setSaved(true);
    onApplied(selected.length === total ? null : selected, preset);
    setTimeout(() => setSaved(false), 2000);
  }
  function reset() {
    applyPreset("all");
    saveTrusted(null, "all");
    onApplied(null, "all");
  }

  return (
    <Modal title="Настройка источников" subtitle="События показываются только если их подтверждают выбранные источники (минимум 2)" onClose={onClose} wide>
      <div className="trust-presets" role="tablist" aria-label="Пресеты доверия">
        {PRESETS.map((item) => (
          <button key={item.id} role="tab" aria-selected={preset === item.id} className={preset === item.id ? "active" : ""} onClick={() => applyPreset(item.id)}>
            <strong>{item.label}</strong><span>{item.hint}</span>
          </button>
        ))}
      </div>

      <div className={`trust-indicator ${count < minimum ? "warn" : ""}`}>
        <ShieldCheck size={17} />
        <span>Выбрано: <strong>{count}</strong> из {total} источников. Минимум для подтверждения: {minimum}.</span>
        {count < minimum && <span className="trust-note">События не смогут получить статус «подтверждено».</span>}
      </div>

      <div className="trust-list">
        {groups.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            {group.items.map((source) => {
              const checked = selected.includes(source.source);
              const priority = PRIORITY_SOURCES.includes(source.source);
              const coverage = Object.entries(REGION_SOURCES).filter(([, list]) => list.includes(source.source)).map(([id]) => id);
              return (
                <label key={source.source} className={`trust-item ${checked ? "checked" : ""}`}>
                  <input type="checkbox" checked={checked} onChange={() => toggle(source.source)} aria-label={`Доверять источнику ${source.name}`} />
                  <SourceDot status={source.status} />
                  <span className="trust-main">
                    <strong>{source.name}</strong>
                    <small>{source.source} · вес {source.weight_base.toFixed(2)} · q{Math.round(source.quality_score * 100)}% · c{Math.round(source.consistency_score * 100)}%</small>
                    {coverage.length > 0 && <small className="trust-coverage">{coverage.join(", ")}</small>}
                  </span>
                  {priority && <span className="badge red">приоритет</span>}
                  {LEVEL_A.has(source.source) && <span className="badge">уровень A</span>}
                  {source.shadow_mode && <span className="badge amber">shadow</span>}
                  {source.source_url && <a className="icon-button" href={source.source_url} target="_blank" rel="noreferrer" aria-label="Открыть источник" onClick={(e) => e.stopPropagation()}><ExternalLink size={14} /></a>}
                </label>
              );
            })}
          </section>
        ))}
      </div>

      <div className="setting-row">
        <div><strong>Показывать скрытые события серым</strong><p>Пометка «Не подтверждено вашими источниками»</p></div>
        <Toggle label="Показывать скрытые события" checked={showHidden} onChange={() => setShowHidden(!showHidden)} />
      </div>

      <div className="trust-actions">
        <button className="secondary-button" onClick={reset}><RotateCcw size={15} />Сбросить</button>
        <button className="primary-button" onClick={save}>{saved ? <Check size={16} /> : <Save size={16} />}{saved ? "Сохранено" : "Сохранить"}</button>
      </div>

      <div className="notice"><AlertTriangle size={17} /><span>Выбор хранится только на этом устройстве и передаётся серверу заголовком <code>X-User-Trusted-Sources</code>. Сервер пересчитывает confidence только по выбранным источникам. Минимум для подтверждения — 2 независимых источника или 1 источник уровня A с весом ≥ 0.85.</span></div>
    </Modal>
  );
}
