"use client";
import { useMemo, useState } from "react";
import { Search, X, Flame, Globe, MapPin } from "lucide-react";
import { groupedRegions, priorityCodes, RUSSIA_CENTER } from "@/lib/regions";
import type { Region } from "@/lib/types";

// Region picker (spec 4.1.5): priority regions on top with 🔥, search, grouping by federal district.
export default function RegionPicker({ selected, onSelect, onClose }: { selected: string | null; onSelect: (region: Region | null) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => groupedRegions(), []);
  const matches = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return null;
    return groups.flatMap((g) => g.regions).filter((r) => r.name.toLowerCase().includes(text));
  }, [query, groups]);

  return (
    <div className="region-picker-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="region-picker panel" role="dialog" aria-modal="true" aria-label="Выбор региона">
        <header>
          <h2><MapPin size={17} />Выбор региона</h2>
          <button className="icon-button" onClick={onClose} aria-label="Закрыть"><X size={18} /></button>
        </header>
        <div className="picker-search">
          <Search size={15} />
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по названию…" aria-label="Поиск региона" />
          {query && <button className="icon-button" onClick={() => setQuery("")} aria-label="Очистить поиск"><X size={14} /></button>}
        </div>
        <button className="all-russia" onClick={() => { onSelect(null); }}><Globe size={15} />Показать всю Россию<span className="muted">центр РФ · zoom {RUSSIA_CENTER.zoom}</span></button>
        <div className="picker-list">
          {(matches ? [{ title: `Найдено: ${matches.length}`, regions: matches }] : groups).map((group) => (
            <section key={group.title}>
              <h3>{group.title}</h3>
              {group.regions.map((region) => (
                <button key={region.id} className={`picker-item ${selected === region.id ? "selected" : ""}`} onClick={() => onSelect(region)}>
                  {priorityCodes.has(region.id) && <span className="fire" aria-label="Приоритетный регион">🔥</span>}
                  <span className="picker-name">{region.name}</span>
                  <span className="picker-meta">{region.chip_city ?? ""}</span>
                  {selected === region.id && <span className="picker-check">✓</span>}
                </button>
              ))}
            </section>
          ))}
          {matches && matches.length === 0 && <p className="empty-note">Ничего не найдено</p>}
        </div>
        <footer className="muted">85 субъектов РФ · приоритетные приграничные регионы отмечены 🔥</footer>
      </aside>
    </div>
  );
}
