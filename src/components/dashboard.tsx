"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Radar, Map as MapIcon, Activity, Radio, Settings, Bell, Download, ChevronDown, ChevronRight, ShieldCheck, Wifi, Menu, X, Smartphone, SlidersHorizontal, ExternalLink, Check, Globe, CircleHelp, Flame, AlertTriangle, RefreshCw, ListFilter, Moon, Sun, Play } from "lucide-react";
import type { AirEvent, AppSettings, DashboardData, EventType, WatchdogState } from "@/lib/types";
import { regionByCode, ruRegions, DEFAULT_VIEW, RUSSIA_CENTER } from "@/lib/regions";
import { destroyedDisplay, DESTROYED_LABEL } from "@/lib/verify";
import { loadShowHidden, loadTrusted, saveShowHidden, saveTrusted, type TrustPreset } from "@/lib/trust";
import TrustPanel from "./trust-panel";
import StatsCards from "./stats-cards";
import MapView from "./map-view";
import EventFeed from "./event-feed";
import SourcesPanel from "./sources-panel";
import Analytics from "./analytics";
import SettingsPanel from "./settings-panel";
import AndroidPanel from "./android-panel";
import UpdatesPanel from "./updates-panel";
import UtcClock from "./utc-clock";
import RegionPicker from "./region-picker";
import { Modal, EventIcon, timeUtc } from "./ui";
import { I18nProvider, useI18n, type Locale } from "./i18n";

const RuMap = dynamic(() => import("./ru-map"), { ssr: false, loading: () => <div className="map-loading">Загрузка карты…</div> });

const Cinema = dynamic(() => import("./cinema"), { ssr: false });

const defaults: AppSettings = {
  sound: false, notifications: false, region: "all", highConfidenceOnly: false, tracks: true, labels: true, compact: false,
  provider: "yandex", mapMode: "2d", theme: "dark", yandexKey: "", animationSpeed: 60, explosionAnimation: "both",
  originLine: true, distanceCounter: true, batterySaver: false, destroyedSound: false, icon3d: true, trail: true, showHiddenByTrust: false,
};
const CACHE_KEY = "airguard-cache-v2";
const SETTINGS_KEY = "airguard-settings-v2";

export default function Dashboard({ initialData }: { initialData: DashboardData }) {
  return <I18nProvider><Shell initialData={initialData} /></I18nProvider>;
}

function Shell({ initialData }: { initialData: DashboardData }) {
  const { t, locale, setLocale } = useI18n();
  const [data, setData] = useState<DashboardData>(initialData);
  const [view, setView] = useState<"map" | "feed" | "analytics">("map");
  const [modal, setModal] = useState<string | null>(null);
  const [trustPreset, setTrustPreset] = useState<TrustPreset>("all");
  const [selected, setSelected] = useState<AirEvent | null>(null);
  const [filter, setFilter] = useState<EventType | "all" | "destroyed">("all");
  const [expanded, setExpanded] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(defaults);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeRegion, setActiveRegion] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ lat: number; lon: number; zoom: number } | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [watchdog, setWatchdog] = useState<WatchdogState | null>(initialData.watchdog);
  const [offline, setOffline] = useState(false);
  const [lastBeat, setLastBeat] = useState(Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [trustedSources, setTrustedSources] = useState<string[] | null>(null);
  const [showHiddenByTrust, setShowHiddenByTrust] = useState(false);
  const [hiddenByTrust, setHiddenByTrust] = useState(0);
  const previous = useRef(initialData.events.map((e) => e.id));
  const latency = useRef<number[]>([]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const trustedSourcesRef = useRef<string[] | null>(null);
  const showHiddenRef = useRef(false);
  const tRef = useRef(t);
  tRef.current = t;
  const isRu = data.features.scope === "ru";

  // Saved settings + region (offline-first cache restore).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_KEY);
      if (saved) { const restored = { ...defaults, ...JSON.parse(saved) }; setSettings(restored); document.documentElement.dataset.theme = restored.theme; }
      const trusted = loadTrusted();
      trustedSourcesRef.current = trusted;
      setTrustedSources(trusted);
      const showHidden = loadShowHidden();
      showHiddenRef.current = showHidden;
      setShowHiddenByTrust(showHidden);
      const region = localStorage.getItem("airguard-region");
      if (region && region !== "all") {
        setActiveRegion(region);
        const found = ruRegions.find((r) => r.id === region);
        if (found) setFocus({ lat: found.lat, lon: found.lon, zoom: found.zoom });
      }
      const cache = localStorage.getItem(CACHE_KEY);
      if (cache) {
        const parsed = JSON.parse(cache) as DashboardData;
        if (parsed.events?.length) setData((current) => ({ ...parsed, features: current.features }));
      }
    } catch { /* first run */ }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setModal(null); setPickerOpen(false); setNotifOpen(false); } };
    window.addEventListener("keydown", esc);
    // Deep link: airalert://event/<id> (also accepted as ?event=<id>).
    const params = new URLSearchParams(window.location.search);
    const deep = params.get("event");
    if (deep) setSelected(initialData.events.find((e) => e.id === deep) ?? null);
    return () => { window.removeEventListener("keydown", esc); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    document.documentElement.dataset.theme = next.theme;
    localStorage.setItem("airguard-theme", next.theme);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    localStorage.setItem("airguard-region", next.region);
  }, []);

  const refresh = useCallback(async () => {
    const began = Date.now();
    const headers: Record<string, string> = { "X-Client-Version": "2.0.0" };
    const trusted = trustedSourcesRef.current;
    if (trusted && trusted.length) headers["X-User-Trusted-Sources"] = trusted.join(",");
    if (showHiddenRef.current) headers["X-Show-Hidden-By-Trust"] = "1";
    setRefreshing(true);
    try {
      const [dashboardResponse, watchdogResponse] = await Promise.all([
        fetch("/api/v1/dashboard", { headers }),
        fetch("/api/v1/watchdog", { headers }).catch(() => null),
      ]);
      if (!dashboardResponse.ok) throw new Error("dashboard unavailable");
      const next: DashboardData = await dashboardResponse.json();
      const hidden = (next as unknown as { hidden_by_user_trust?: number }).hidden_by_user_trust;
      if (typeof hidden === "number") setHiddenByTrust(hidden);
      if (watchdogResponse?.ok) setWatchdog(await watchdogResponse.json());
      const current = settingsRef.current;
      const fresh = next.events.filter((e) => !previous.current.includes(e.id) && e.status === "confirmed" && e.is_active && !e.shadow_mode);
      if (fresh.length && (current.sound || (current.destroyedSound && fresh.some((e) => e.destroyed)))) {
        const context = new AudioContext();
        for (const [index, event] of fresh.entries()) {
          const osc = context.createOscillator();
          const gain = context.createGain();
          osc.connect(gain); gain.connect(context.destination);
          osc.frequency.value = event.destroyed ? 420 : 660;
          gain.gain.value = 0.08;
          osc.start(context.currentTime + index * 0.18);
          osc.stop(context.currentTime + index * 0.18 + 0.15);
        }
      }
      if (current.notifications && "Notification" in window && Notification.permission === "granted") {
        for (const event of fresh.filter((e) => e.watchdog.alpha_beta_agree)) {
          const notification = new Notification(`${event.destroyed ? "🔥 Взрыв БПЛА" : "AirGuard"} · ${event.region}`, { body: event.text.split(".")[0], tag: event.id });
          notification.onclick = () => window.focus();
        }
      }
      previous.current = next.events.map((e) => e.id);
      setData(next);
      setOffline(false);
      setLastBeat(Date.now());
      latency.current.push(Date.now() - began);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(next)); } catch { /* quota */ }
    } catch {
      setOffline(true);
      setToast(tRef.current("toast_offline"));
    } finally { setRefreshing(false); }
  }, []);

  // Polling: 10 s normally, 60 s in battery-saver mode (documented as up to 15 min delay).
  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, settings.batterySaver ? 60000 : 10000);
    const metrics = setInterval(() => {
      if (!latency.current.length) return;
      const payload = latency.current.map((display_latency_ms) => ({ display_latency_ms }));
      fetch("/api/v1/client-metrics", { method: "POST", headers: { "Content-Type": "application/json", "X-Client-Version": "2.0.0" }, body: JSON.stringify({ metrics: payload }) }).catch(() => {});
      latency.current = [];
    }, 60000);
    return () => { clearInterval(interval); clearInterval(metrics); };
  }, [refresh, settings.batterySaver]);

  // WebSocket push with reconnect + since=<last id> (spec 26).
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_WS_URL;
    if (!url) return;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let retry = 1000;
    let closed = false;
    const connect = () => {
      const since = previous.current[0] ?? "";
      socket = new WebSocket(`${url}${url.includes("?") ? "&" : "?"}since=${encodeURIComponent(since)}`);
      socket.onopen = () => { retry = 1000; setLastBeat(Date.now()); };
      socket.onmessage = (message) => {
        setLastBeat(Date.now());
        try {
          const payload = JSON.parse(message.data);
          if (payload.type === "event" && payload.event) {
            setData((current) => ({ ...current, events: [payload.event as AirEvent, ...current.events.filter((e) => e.id !== payload.event.id)] }));
          }
        } catch { /* ignore malformed frames */ }
      };
      socket.onclose = () => { if (!closed) { timer = setTimeout(connect, retry); retry = Math.min(30000, retry * 2); } };
    };
    connect();
    return () => { closed = true; clearTimeout(timer); socket?.close(); };
  }, []);

  useEffect(() => { if (toast) { const timer = setTimeout(() => setToast(""), 4000); return () => clearTimeout(timer); } }, [toast]);

  // Dead man's switch: no heartbeat for 60 s -> red banner that cannot be dismissed.
  const stale = Date.now() - lastBeat > 60000;
  const uiLevel = stale || (watchdog && watchdog.alpha.status === "stale" && watchdog.beta.status === "stale") ? "red"
    : offline || (watchdog && !watchdog.mutual_ok) ? "yellow" : "green";

  const visible = useMemo(() => data.events.filter((e) => {
    if (!e.is_active || e.confidence < 0.5 || e.shadow_mode) return false;
    if (settings.highConfidenceOnly && e.status !== "confirmed") return false;
    if (activeRegion && activeRegion !== "all" && e.region_id !== activeRegion) return false;
    if (filter === "destroyed") return e.destroyed;
    if (filter !== "all" && e.type !== filter) return false;
    return true;
  }), [data.events, settings.highConfidenceOnly, activeRegion, filter]);

  const destroyedCount = data.events.filter((e) => e.destroyed && e.is_active).length;
  const regionName = activeRegion ? regionByCode(activeRegion)?.name : t("region_all");
  const nav = [
    { id: "map", icon: MapIcon, label: t("nav_map") },
    { id: "feed", icon: Activity, label: t("nav_feed") },
    { id: "analytics", icon: Radar, label: t("nav_analytics") },
    { id: "sources", icon: Radio, label: t("nav_sources") },
  ];
  const headingTitle = view === "analytics" ? t("title_analytics") : view === "feed" ? t("title_feed") : t("title_map");

  function selectChip(region: { id: string; lat: number; lon: number; zoom?: number; name: string } | null) {
    if (!region) { setActiveRegion(null); setFocus({ ...RUSSIA_CENTER }); localStorage.setItem("airguard-region", "all"); return; }
    const same = activeRegion === region.id;
    setActiveRegion(same ? null : region.id);
    setFocus(same ? { lat: DEFAULT_VIEW.lat, lon: DEFAULT_VIEW.lon, zoom: DEFAULT_VIEW.zoom } : { lat: region.lat, lon: region.lon, zoom: region.zoom ?? 8 });
    localStorage.setItem("airguard-region", same ? "all" : region.id);
  }

  return (
    <div className={`app-shell level-${uiLevel}`}>
      <header className="topbar">
        <a className="brand" href="/" aria-label="AirGuard">
          <span className="brand-mark"><Radar size={27} /></span>
          <span><strong>AIRGUARD<span className="brand-dot">.</span></strong><small>{t("brand_sub")}</small></span>
        </a>
        <nav className="top-nav">
          <button className={view === "map" ? "active" : ""} onClick={() => setView("map")}>{t("nav_monitor")}</button>
          <button className={view === "analytics" ? "active" : ""} onClick={() => setView("analytics")}>{t("nav_analytics")}</button>
          <button onClick={() => setModal("sources")}>{t("nav_sources")} <span className="nav-count">{data.sources.length}</span></button>
          <button onClick={() => setModal("updates")}><Download size={13} />Обновления</button>
          <button onClick={() => setModal("trust")}><ShieldCheck size={13} />Доверие{trustedSources ? ` · ${trustedSources.length}` : ""}</button>
        </nav>
        <div className="topbar-right">
          <span className="system-status"><span className={`status-dot ${uiLevel === "green" ? "green" : uiLevel === "yellow" ? "amber" : "red"}`} />{data.features.demo_mode ? t("demo_mode") : uiLevel === "green" ? t("system_ok") : t("system_wait")}</span>
          <UtcClock />
          <select className="lang-select" value={locale} aria-label={t("lang_label")} onChange={(e) => setLocale(e.target.value as Locale)}>
            <option value="ru">RU</option><option value="uk">UK</option><option value="en">EN</option>
          </select>
          <div className="notification-wrap">
            <button className="icon-button notification-button" aria-label={t("notif_title")} onClick={() => setNotifOpen(!notifOpen)}><Bell size={19} />{data.events.some((e) => e.is_active) && <i />}</button>
            {notifOpen && (
              <div className="notification-popover">
                <h3>{t("notif_title")} <span>{data.events.filter((e) => e.is_active).length}</span></h3>
                {data.events.filter((e) => e.is_active).slice(0, 4).map((e) => (
                  <button key={e.id} onClick={() => { setSelected(e); setNotifOpen(false); }}>
                    <EventIcon type={e.type} /><span><strong>{e.destroyed ? "🔥 " : ""}{e.text.split(".")[0]}</strong><small>{e.region} · {Math.round(e.confidence * 100)}%</small></span><ChevronRight size={14} />
                  </button>
                ))}
                <p>{t("notif_note")}</p>
              </div>
            )}
          </div>
          <button className="theme-button" onClick={() => saveSettings({ ...settings, theme: settings.theme === "dark" ? "light" : "dark" })} aria-label="Переключить тему" title="Тёмная / светлая тема">
            {settings.theme === "dark" ? <Moon size={15} /> : <Sun size={15} />}{settings.theme === "dark" ? "Тёмная" : "Светлая"}
          </button>
          <button className="apk-button" onClick={() => setModal("android")}><Smartphone size={16} />{t("download_apk")}<Download size={14} /></button>
          <button className="icon-button" onClick={refresh} aria-label="Обновить данные"><RefreshCw size={17} className={refreshing ? "spin" : ""} /></button>
          <button className="avatar" onClick={() => setModal("settings")} aria-label={t("nav_settings")}>AK</button>
        </div>
      </header>

      {stale && <div className="dead-man">Данные устарели: нет подтверждения более 60 секунд. Не используйте для принятия решений.</div>}
      {offline && !stale && <div className="offline-banner"><AlertTriangle size={14} />Данные из кэша</div>}
      {hiddenByTrust > 0 && <div className="trust-banner"><ShieldCheck size={14} />Скрыто вашим выбором источников: {hiddenByTrust} событий. <button onClick={() => setModal("trust")}>Изменить</button></div>}

      <div className="workspace">
        <aside className={`sidebar ${mobileNav ? "mobile-open" : ""}`}>
          <div className="sidebar-main">
            {nav.map((n) => (
              <button key={n.id} className={view === n.id ? "active" : ""} title={n.label}
                onClick={() => { if (n.id === "sources") setModal("sources"); else { setView(n.id as "map" | "feed" | "analytics"); if (n.id === "feed") setExpanded(true); } setMobileNav(false); }}>
                <n.icon size={21} /><span>{n.label}</span>
              </button>
            ))}
          </div>
          <div className="sidebar-bottom">
            <button onClick={() => setModal("updates")} title="Обновления"><Download size={21} /><span>APK</span></button>
            <button onClick={() => setModal("trust")} title="Настройка источников"><ShieldCheck size={21} /><span>Доверие</span></button>
            <button onClick={() => setModal("android")} title="Android"><Smartphone size={21} /><span>Android</span></button>
            <button onClick={() => setModal("settings")} title={t("nav_settings")}><Settings size={21} /><span>Ещё</span></button>
            <button onClick={() => setModal("about")} title={t("nav_about")}><CircleHelp size={20} /></button>
          </div>
        </aside>

        <main className="main-content">
          <div className="page-heading">
            <div>
              <div className="heading-title">
                <h1>{headingTitle}</h1>
                <span className="live-badge"><span className={`status-dot ${uiLevel === "green" ? "green" : "amber"}`} />{data.features.demo_mode ? t("demo") : t("live")}</span>
                {destroyedCount > 0 && <span className="destroyed-badge"><Flame size={12} />{destroyedCount}</span>}
              </div>
              <p>{t("subtitle")}</p>
            </div>
            <div className="heading-actions">
              <button className="cinema-button" onClick={() => setModal("cinema")}><Play size={15} />Кино</button>
              <button className="region-button" onClick={() => setPickerOpen(true)}><ListFilter size={15} />{regionName}<ChevronDown size={14} /></button>
              <button className="icon-button settings-button" aria-label={t("nav_settings")} onClick={() => setModal("settings")}><SlidersHorizontal size={17} /></button>
              <button className="icon-button mobile-menu" aria-label="Menu" onClick={() => setMobileNav(!mobileNav)}><Menu size={20} /></button>
            </div>
          </div>

          <StatsCards stats={data.stats} demo={data.features.demo_mode} />

          {view === "analytics" ? <Analytics data={data} watchdog={watchdog} /> : (
            <div className={`monitoring-grid ${view === "feed" ? "feed-view" : ""}`}>
              {isRu ? (
                <RuMap events={visible} onSelect={setSelected} settings={settings} focus={focus} activeRegion={activeRegion}
                  onClearRegion={() => selectChip(null)}
                  onChipClick={(region) => selectChip(region)}
                  onProviderChange={(provider) => saveSettings({ ...settings, provider })}
                  onModeChange={(mapMode) => saveSettings({ ...settings, mapMode })} />
              ) : (
                <MapView events={visible as AirEvent[]} selected={selected} onSelect={setSelected} filter={filter === "destroyed" ? "drone" : filter} setFilter={setFilter as (f: EventType | "all") => void} tracks={settings.tracks} labels={settings.labels}
                  onToggleTracks={() => saveSettings({ ...settings, tracks: !settings.tracks })} onToggleLabels={() => saveSettings({ ...settings, labels: !settings.labels })} />
              )}
              <EventFeed events={visible} selected={selected?.id ?? null} onSelect={setSelected} expanded={expanded} onExpand={() => setExpanded(!expanded)}
                filter={filter} onFilterChange={setFilter} destroyedCount={destroyedCount} />
            </div>
          )}

          <footer className="status-footer">
            <div>
              <span className={`status-dot ${watchdog?.mutual_ok ? "green" : watchdog ? "amber" : "gray"}`} />
              <strong>{t("footer_watchdog")}</strong>
              <span className="footer-divider" />
              <span>{watchdog ? (watchdog.mutual_ok ? t("footer_wd_ok") : watchdog.conflict ? "расхождение вердиктов" : t("footer_wd_warn")) : "ожидание heartbeat"}</span>
              <span className="footer-divider" />
              <span>{t("footer_sync")}: <b>{data.last_success_at ? timeUtc(data.last_success_at) : "—"} UTC</b></span>
            </div>
            <div>
              <span><Wifi size={13} />{t("footer_latency")} <b>{(data.stats.latency_median_ms / 1000).toFixed(2)} с</b></span>
              <span className="footer-divider" />
              <span>API v1 · schema v2</span>
              <span className="footer-divider" />
              <button onClick={() => setModal("about")}>{t("footer_about")} <ExternalLink size={11} /></button>
            </div>
          </footer>
        </main>
      </div>

      {pickerOpen && <RegionPicker selected={activeRegion} onClose={() => setPickerOpen(false)} onSelect={(region) => { selectChip(region); setPickerOpen(false); }} />}
      {modal === "sources" && <SourcesPanel sources={data.sources} demo={data.features.demo_mode} watchdog={watchdog} onClose={() => setModal(null)} onRefresh={() => { refresh(); setToast(t("toast_sources")); }} />}
      {modal === "settings" && <SettingsPanel settings={settings} onChange={saveSettings} onClose={() => setModal(null)} locale={locale} setLocale={setLocale} />}
      {modal === "android" && <AndroidPanel onClose={() => setModal(null)} />}
      {modal === "cinema" && <Cinema events={data.events} demo={data.features.demo_mode} onClose={() => setModal(null)} />}
      {modal === "updates" && <UpdatesPanel onClose={() => setModal(null)} />}
      {modal === "trust" && <TrustPanel sources={data.sources} onClose={() => setModal(null)} onApplied={(selected, preset) => { setModal(null); trustedSourcesRef.current = selected; setTrustedSources(selected); setTrustPreset(preset); showHiddenRef.current = loadShowHidden(); setShowHiddenByTrust(loadShowHidden()); refresh(); }} />}
      {modal === "about" && (
        <Modal title={t("about_title")} subtitle="v2.0.0 · schema_version 2" onClose={() => setModal(null)}>
          <div className="about-content">
            <ShieldCheck size={42} />
            <p>{t("about_body")}</p>
            <h4>Consistency score</h4>
            <p>Каждый watchdog (Alpha и Beta) независимо проверяет источник 5 раз с интервалом 30 секунд в окне 10 минут. Score = (успешных/5)·0.5 + (стабильных/успешных)·0.5. Ниже 0.5 — источник не участвует в консенсусе.</p>
            <h4>Пороги</h4>
            <p>Дрон: ≥ 0.7 и ≥ 2 независимых источника (или 1 источник уровня A с весом ≥ 0.85). Ракета и тревога: ≥ 0.75. Взрыв дрона: ≥ 0.65. Ниже 0.5 — только в истории.</p>
            <h4>Приоритетные приграничные регионы</h4>
            <p>Ростовская, Краснодарский край, Белгородская, Брянская, Курская, Воронежская, Смоленская области: ускоренный опрос, бонус +0.05 к весу, увеличенные маркеры. Крым, Севастополь и Калининградская область в приоритет не входят.</p>
            <div className="notice amber">{data.features.demo_mode ? t("demo_mode") : ""} {t("about_disclaimer")}</div>
            <div className="about-links">
              <a className="text-link" href="/guide">Гайд по установке и хостингу <ExternalLink size={13} /></a>
              <a className="text-link" href="/api/v1/regions/priority" target="_blank">Приоритетные регионы (API) <ExternalLink size={13} /></a>
            </div>
          </div>
        </Modal>
      )}

      {selected && (
        <div className={`event-detail-floating ${selected.destroyed ? "destroyed" : ""}`}>
          <div>
            <EventIcon type={selected.type} />
            <strong>{selected.destroyed && selected.destroyed_type ? DESTROYED_LABEL[selected.destroyed_type] : selected.settlement}</strong>
            {selected.region_priority && <span className="badge red">приоритет #{selected.region_priority_rank}</span>}
            <span className={`badge ${selected.status === "confirmed" ? "green" : "amber"}`}>{t(selected.status)} · {Math.round(selected.confidence * 100)}%</span>
            <button className="icon-button" onClick={() => setSelected(null)} aria-label="Закрыть"><X size={16} /></button>
          </div>
          <p>{selected.text}</p>
          {selected.destroyed && (
            <div className="destroyed-meta">
              <span>Тип: {selected.destroyed_type}</span>
              <span>Время: {selected.destroyed_at ? timeUtc(selected.destroyed_at) : "—"} UTC</span>
              <span>Локация: {selected.destroyed_location_source}{selected.destroyed_geo_confidence !== null ? ` · ${Math.round(selected.destroyed_geo_confidence * 100)}%` : ""}</span>
              {destroyedDisplay(selected.destroyed_geo_confidence) === "approximate" && <span className="warn">локация приблизительна (реконструкция)</span>}
              {selected.destroyed_disputed && <span className="warn">Информация о взрыве оспаривается</span>}
            </div>
          )}
          {(selected.origin_lat !== null || selected.origin_label) && (
            <div className="origin-meta">Точка входа: {selected.origin_label ?? "не определена"} <span className="muted">({selected.origin_source})</span></div>
          )}
          <div className="detail-sources">
            {selected.sources.map((s) => {
              const trusted = !trustedSources || trustedSources.includes(s.source);
              return (
                <span key={`${s.source}-${s.message_id}`} className={`source-chip ${trusted ? "trusted" : "untrusted"}`} title={`latency ${s.latency_ms} мс`}>
                  <span className="source-chip-head">
                    {s.source_url ? <a href={s.source_url} target="_blank" rel="noreferrer">{s.source.split(":")[1]}<ExternalLink size={10} /></a> : s.source.split(":")[1]}
                    {trusted && trustedSources ? <span className="badge you">ВЫ</span> : null}
                  </span>
                  <small>w {s.weight_base.toFixed(2)} · q{Math.round(s.quality_score * 100)}% · c{Math.round(s.consistency_score * 100)}% · w_eff {s.weight_effective.toFixed(3)}</small>
                  <small>{s.published_at.slice(11, 19)} UTC · {s.latency_ms} мс</small>
                </span>
              );
            })}
          </div>
          <div className="trust-summary">Подтверждено: {selected.sources.filter((s) => !trustedSources || trustedSources.includes(s.source)).length} источников, суммарный вес {selected.sources.filter((s) => !trustedSources || trustedSources.includes(s.source)).reduce((n, s) => n + s.weight_effective, 0).toFixed(2)}</div>
          <div className="detail-footer">
            <small>α {selected.watchdog.verified_by_alpha ? "✓" : "✗"} · β {selected.watchdog.verified_by_beta ? "✓" : "✗"} · {selected.watchdog.alpha_beta_agree ? "согласованы" : "расхождение"}</small>
            {selected.watchdog.anomaly_flags.length > 0 && <small className="warn">{selected.watchdog.anomaly_flags.join(", ")}</small>}
            <button className="share-button" onClick={async () => {
              const link = `${window.location.origin}/?event=${selected.id}`;
              if (navigator.share) await navigator.share({ title: `AirGuard · ${selected.region}`, text: selected.text.split(".")[0], url: link }).catch(() => {});
              else { await navigator.clipboard.writeText(link); setToast("Ссылка скопирована"); }
            }}><ExternalLink size={13} />Поделиться</button>
          </div>
        </div>
      )}
      {toast && <div className="toast"><Check size={17} />{toast}</div>}
    </div>
  );
}
