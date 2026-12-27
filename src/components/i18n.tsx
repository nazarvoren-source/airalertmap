"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Locale = "ru" | "uk" | "en";

const ru = {
  brand_sub: "МОНИТОРИНГ РОССИИ", title_map: "Карта воздушных угроз", title_feed: "Лента событий", title_analytics: "Аналитика и надёжность",
  subtitle: "Мультиисточниковый мониторинг • Россия • Обновление в реальном времени", live: "LIVE", demo: "DEMO", demo_mode: "Демо-режим",
  nav_monitor: "Мониторинг", nav_analytics: "Аналитика", nav_sources: "Источники", nav_map: "Карта", nav_feed: "События", nav_android: "Android", nav_settings: "Настройки", nav_about: "О проекте",
  region_all: "Вся Россия", download_apk: "Скачать APK", system_ok: "Система работает", system_wait: "Ожидание источников", lang_label: "Язык интерфейса",
  notif_title: "Уведомления", notif_note: "Оповещения не заменяют официальные сообщения МЧС и властей.",
  footer_watchdog: "Watchdog Alpha · Beta", footer_wd_ok: "взаимная проверка активна", footer_wd_warn: "требуется внимание", footer_sync: "Последняя синхронизация", footer_latency: "Задержка", footer_about: "О системе",
  toast_offline: "Нет связи с сервером. Показаны последние данные.", toast_sources: "Статусы источников обновлены",
  map_all: "Все события", map_alert: "Тревоги", map_drone: "БПЛА", map_missile: "Ракеты", map_update: "Обновление каждые 10 сек", map_threshold: "Подтверждение: ≥ 2 источника и ≥ 75%",
  map_loading: "Загрузка карты…", map_attribution: "Тайлы: Яндекс / 2ГИС / OSM", map_tile_warning: "Провайдер карт недоступен — показан резервный слой",
  map_legend_alert: "Тревога", map_legend_drone: "БПЛА подтверждён", map_legend_drone_prob: "БПЛА вероятный", map_legend_missile: "Ракета",
  feed_title: "Лента событий", feed_all: "Все события", feed_confirmed: "Подтверждённые", feed_show_all: "Показать все события", feed_collapse: "Свернуть ленту",
  feed_search: "Регион или сообщение…", feed_empty: "Нет событий", feed_empty_sub: "Попробуйте другой фильтр или регион", search_label: "Поиск событий",
  stat_active: "Активные угрозы", sub_active: "по субъектам РФ", stat_drones: "Дроны в воздухе", sub_drones: "с отслеживанием движения",
  stat_confirmed: "Подтверждённые", sub_confirmed: "консенсус ≥ 2 источников", stat_sources: "Источники онлайн", sub_sources: "Telegram и агрегаторы", sub_sources_demo: "демонстрационный статус",
  confirmed: "Подтверждено", probable: "Вероятно", unconfirmed: "Неподтверждено", sources_word: "источников",
  detail_approx: "Позиция приблизительна", detail_ok: "Геолокация подтверждена",
  about_title: "AirGuard · мониторинг угроз РФ", about_body: "AirGuard объединяет открытые агрегаторы и Telegram-каналы. Уверенность: 1 − Π(1 − wᵢ). Статус «подтверждено» — только при ≥ 2 независимых источниках и уверенности ≥ 75%. Два watchdog (Alpha и Beta) проверяют друг друга и перезапускают зависший процесс.",
  about_disclaimer: "Неофициальный агрегатор. Не заменяет сообщения МЧС, властей и официальные предупреждения.",
};
export type MessageKey = keyof typeof ru;

const uk: Record<MessageKey, string> = {
  brand_sub: "МОНІТОРИНГ РОСІЇ", title_map: "Карта повітряних загроз", title_feed: "Стрічка подій", title_analytics: "Аналітика та надійність",
  subtitle: "Багатоджерельний моніторинг • Росія • Оновлення в реальному часі", live: "LIVE", demo: "DEMO", demo_mode: "Демо-режим",
  nav_monitor: "Моніторинг", nav_analytics: "Аналітика", nav_sources: "Джерела", nav_map: "Карта", nav_feed: "Події", nav_android: "Android", nav_settings: "Налаштування", nav_about: "Про проєкт",
  region_all: "Уся Росія", download_apk: "Завантажити APK", system_ok: "Система працює", system_wait: "Очікування джерел", lang_label: "Мова інтерфейсу",
  notif_title: "Сповіщення", notif_note: "Сповіщення не замінюють офіційні повідомлення МНС та влади.",
  footer_watchdog: "Watchdog Alpha · Beta", footer_wd_ok: "взаємна перевірка активна", footer_wd_warn: "потрібна увага", footer_sync: "Остання синхронізація", footer_latency: "Затримка", footer_about: "Про систему",
  toast_offline: "Немає зв'язку з сервером. Показано останні дані.", toast_sources: "Статуси джерел оновлено",
  map_all: "Усі події", map_alert: "Тривоги", map_drone: "БПЛА", map_missile: "Ракети", map_update: "Оновлення кожні 10 с", map_threshold: "Підтвердження: ≥ 2 джерела і ≥ 75%",
  map_loading: "Завантаження карти…", map_attribution: "Тайли: Яндекс / 2ГІС / OSM", map_tile_warning: "Провайдер карт недоступний — показано резервний шар",
  map_legend_alert: "Тривога", map_legend_drone: "БПЛА підтверджено", map_legend_drone_prob: "БПЛА імовірний", map_legend_missile: "Ракета",
  feed_title: "Стрічка подій", feed_all: "Усі події", feed_confirmed: "Підтверджені", feed_show_all: "Показати всі події", feed_collapse: "Згорнути стрічку",
  feed_search: "Регіон або повідомлення…", feed_empty: "Немає подій", feed_empty_sub: "Спробуйте інший фільтр або регіон", search_label: "Пошук подій",
  stat_active: "Активні загрози", sub_active: "за суб'єктами РФ", stat_drones: "Дрони в повітрі", sub_drones: "з відстеженням руху",
  stat_confirmed: "Підтверджені", sub_confirmed: "консенсус ≥ 2 джерел", stat_sources: "Джерела онлайн", sub_sources: "Telegram і агрегатори", sub_sources_demo: "демонстраційний статус",
  confirmed: "Підтверджено", probable: "Імовірно", unconfirmed: "Не підтверджено", sources_word: "джерел",
  detail_approx: "Позиція приблизна", detail_ok: "Геолокацію підтверджено",
  about_title: "AirGuard · моніторинг загроз РФ", about_body: "AirGuard об'єднує відкриті агрегатори та Telegram-канали. Впевненість: 1 − Π(1 − wᵢ). Статус «підтверджено» — лише за ≥ 2 незалежними джерелами і впевненості ≥ 75%. Два watchdog (Alpha і Beta) перевіряють один одного і перезапускають завислий процес.",
  about_disclaimer: "Неофіційний агрегатор. Не замінює повідомлення МНС, влади та офіційні попередження.",
};

const en: Record<MessageKey, string> = {
  brand_sub: "RUSSIA MONITORING", title_map: "Air threat map", title_feed: "Event feed", title_analytics: "Analytics & reliability",
  subtitle: "Multi-source monitoring • Russia • Real-time updates", live: "LIVE", demo: "DEMO", demo_mode: "Demo mode",
  nav_monitor: "Monitoring", nav_analytics: "Analytics", nav_sources: "Sources", nav_map: "Map", nav_feed: "Events", nav_android: "Android", nav_settings: "Settings", nav_about: "About",
  region_all: "All Russia", download_apk: "Download APK", system_ok: "System operational", system_wait: "Waiting for sources", lang_label: "Interface language",
  notif_title: "Notifications", notif_note: "Alerts do not replace official emergency services or authority messages.",
  footer_watchdog: "Watchdog Alpha · Beta", footer_wd_ok: "mutual check active", footer_wd_warn: "attention needed", footer_sync: "Last sync", footer_latency: "Latency", footer_about: "About",
  toast_offline: "No server connection. Showing last data.", toast_sources: "Source status refreshed",
  map_all: "All events", map_alert: "Alerts", map_drone: "Drones", map_missile: "Missiles", map_update: "Updates every 10 s", map_threshold: "Confirmed: ≥ 2 sources and ≥ 75%",
  map_loading: "Loading map…", map_attribution: "Tiles: Yandex / 2GIS / OSM", map_tile_warning: "Map provider unavailable — fallback layer shown",
  map_legend_alert: "Alert", map_legend_drone: "Drone confirmed", map_legend_drone_prob: "Drone probable", map_legend_missile: "Missile",
  feed_title: "Event feed", feed_all: "All events", feed_confirmed: "Confirmed", feed_show_all: "Show all events", feed_collapse: "Collapse feed",
  feed_search: "Region or message…", feed_empty: "No events", feed_empty_sub: "Try another filter or region", search_label: "Search events",
  stat_active: "Active threats", sub_active: "across Russian regions", stat_drones: "Drones airborne", sub_drones: "with movement tracking",
  stat_confirmed: "Confirmed", sub_confirmed: "consensus ≥ 2 sources", stat_sources: "Sources online", sub_sources: "Telegram and aggregators", sub_sources_demo: "demo status",
  confirmed: "Confirmed", probable: "Probable", unconfirmed: "Unconfirmed", sources_word: "sources",
  detail_approx: "Position approximate", detail_ok: "Location confirmed",
  about_title: "AirGuard · Russia threat monitoring", about_body: "AirGuard combines open aggregators and Telegram channels. Confidence: 1 − Π(1 − wᵢ). Status “confirmed” requires ≥ 2 independent sources and confidence ≥ 75%. Two watchdogs (Alpha and Beta) verify each other and restart a stalled process.",
  about_disclaimer: "Unofficial aggregator. Does not replace official emergency or authority messages.",
};

const dictionaries: Record<Locale, Record<MessageKey, string>> = { ru, uk, en };
type Ctx = { locale: Locale; setLocale: (locale: Locale) => void; t: (key: MessageKey) => string };
const I18nContext = createContext<Ctx>({ locale: "ru", setLocale: () => {}, t: (key) => ru[key] });

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("ru");
  useEffect(() => {
    const saved = localStorage.getItem("airguard-lang");
    if (saved === "ru" || saved === "uk" || saved === "en") setLocaleState(saved);
  }, []);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  const setLocale = useCallback((next: Locale) => { setLocaleState(next); localStorage.setItem("airguard-lang", next); }, []);
  const value = useMemo<Ctx>(() => ({ locale, setLocale, t: (key) => dictionaries[locale][key] ?? ru[key] }), [locale, setLocale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() { return useContext(I18nContext); }
