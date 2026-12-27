"use client";
import { useState } from "react";
import { ArrowRight, Radio, CheckCheck, Search, Flame } from "lucide-react";
import type { AirEvent, EventType } from "@/lib/types";
import { timeAgo, Empty } from "./ui";
import { useI18n } from "./i18n";

type FeedFilter = EventType | "all" | "destroyed";
const ICON_FOR: Record<string, string> = {
  drone: "/assets/plane.svg", drone_destroyed: "/assets/explosion.svg", missile: "/assets/missile.svg",
  alert: "/assets/alert.svg", all_clear: "/assets/all-clear.svg", unknown: "/assets/shield.svg",
};

export default function EventFeed({ events, selected, onSelect, expanded, onExpand, filter, onFilterChange, destroyedCount }: {
  events: AirEvent[]; selected: string | null; onSelect: (event: AirEvent) => void; expanded: boolean; onExpand: () => void;
  filter: FeedFilter; onFilterChange: (filter: FeedFilter) => void; destroyedCount: number;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<"all" | "confirmed">("all");
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const filtered = events.filter((e) =>
    (tab === "all" || e.status === "confirmed") &&
    (!search || `${e.text} ${e.region} ${e.settlement}`.toLowerCase().includes(search.toLowerCase())));
  const typeLabel = (type: AirEvent["type"]) => type === "drone_destroyed" ? "ВЗРЫВ БПЛА" : type === "drone" ? "БПЛА" : type === "missile" ? "РАКЕТНАЯ ОПАСНОСТЬ" : type === "alert" ? "ВОЗДУШНАЯ ТРЕВОГА" : type === "all_clear" ? "ОТБОЙ" : "СООБЩЕНИЕ";

  return (
    <aside className={`feed-panel panel ${expanded ? "feed-expanded" : ""}`}>
      <div className="panel-heading">
        <h2><Radio size={17} />{t("feed_title")} <span className="count-badge">{filtered.length}</span></h2>
        <button className="icon-button" aria-label={t("search_label")} onClick={() => setShowSearch(!showSearch)}><Search size={17} /></button>
      </div>
      <div className="feed-tabs">
        <button className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>{t("feed_all")}</button>
        <button className={tab === "confirmed" ? "active" : ""} onClick={() => setTab("confirmed")}>{t("feed_confirmed")} <CheckCheck size={12} /></button>
        <button className={filter === "destroyed" ? "active destroyed-tab" : "destroyed-tab"} onClick={() => onFilterChange(filter === "destroyed" ? "all" : "destroyed")}>
          <Flame size={12} />Только взрывы {destroyedCount > 0 && <span className="count-badge">{destroyedCount}</span>}
        </button>
      </div>
      {showSearch && <div className="feed-search"><Search size={15} /><input autoFocus placeholder={t("feed_search")} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t("feed_search")} /></div>}
      <div className="feed-list">
        {filtered.length === 0 ? <Empty title={t("feed_empty")} subtitle={t("feed_empty_sub")} /> : filtered.slice(0, expanded ? 100 : 8).map((event) => (
          <button key={event.id} className={`event-card ${event.type} ${event.destroyed ? "destroyed" : ""} ${event.hidden_by_user_trust ? "hidden-by-trust" : ""} ${selected === event.id ? "selected" : ""}`} onClick={() => onSelect(event)}>
            <div className="event-card-top">
              <span className={`event-icon detail-icon ${event.type}`}><img src={ICON_FOR[event.type] ?? "/assets/shield.svg"} width="25" height="25" alt="" /></span>
              <span className="event-type">{typeLabel(event.type)}</span>
              {event.destroyed && <span className="fire-badge" aria-label="Взрыв">🔥</span>}
              {event.region_priority && <span className="priority-badge">приоритет</span>}
              <span className="event-time">{timeAgo(event.published_at)}</span>
            </div>
            <h3>{event.text.split(".")[0]}</h3>
            {event.hidden_by_user_trust && <p className="hidden-note">Не подтверждено вашими источниками</p>}
            <p className="event-region">{event.region}{event.settlement ? ` · ${event.settlement}` : ""}</p>
            <div className="event-confidence">
              <span className={`confidence-dot ${event.status}`} />
              <span>{t(event.status)}</span>
              <strong>{Math.round(event.confidence * 100)}%</strong>
              <div className="confidence-track"><i style={{ width: `${event.confidence * 100}%` }} /></div>
            </div>
            <div className="event-sources">
              <span className="source-avatar">{event.sources[0]?.source.split(":")[1]?.slice(0, 1).toUpperCase()}</span>
              <span>{event.sources[0]?.source.split(":")[1]}</span>
              {event.sources.length > 1 && <span className="more-sources">+{event.sources.length - 1}</span>}
              <span className="source-count">{event.sources.length} {t("sources_word")}</span>
              <span className={`wd-mini ${event.watchdog.alpha_beta_agree ? "ok" : "warn"}`} title="Alpha / Beta">α{event.watchdog.verified_by_alpha ? "✓" : "✗"}β{event.watchdog.verified_by_beta ? "✓" : "✗"}</span>
            </div>
          </button>
        ))}
      </div>
      <button className="feed-footer" onClick={onExpand}>{expanded ? t("feed_collapse") : t("feed_show_all")}<ArrowRight size={15} /></button>
    </aside>
  );
}
