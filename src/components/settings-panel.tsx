"use client";
import { Bell, MapPin, Layers, Monitor, Flame, Gauge, Battery, KeyRound, Volume2 } from "lucide-react";
import type { AppSettings } from "@/lib/types";
import { regions } from "@/lib/regions";
import { Modal, Toggle } from "./ui";

// Spec 4.2.7 / 4.1.1 / 13: map provider, 2D/3D, animation, explosions, battery saver, language.
export default function SettingsPanel({ settings, onChange, onClose, locale, setLocale }: { settings: AppSettings; onChange: (settings: AppSettings) => void; onClose: () => void; locale: string; setLocale: (locale: "ru" | "uk" | "en") => void }) {
  const change = (key: keyof AppSettings, value: boolean | string | number) => onChange({ ...settings, [key]: value } as AppSettings);
  return (
    <Modal title="Настройки" subtitle="Сохраняются на этом устройстве" onClose={onClose}>
      <div className="settings-section">
        <h3><Monitor size={16} />Карта</h3>
        <label className="field-label">Провайдер тайлов
          <select value={settings.provider} onChange={(e) => change("provider", e.target.value)}>
            <option value="yandex">Яндекс Карты (основной)</option>
            <option value="2gis">2ГИС (резерв)</option>
            <option value="osm">OpenStreetMap (fallback)</option>
          </select>
        </label>
        <label className="field-label">Yandex API key (необязательно)<input type="password" value={settings.yandexKey} onChange={(e) => change("yandexKey", e.target.value)} placeholder="оставьте пустым для тайлов без ключа" /></label>
        <div className="setting-row"><div><strong>3D-режим (MapLibre GL)</strong><p>Рельеф и объёмы; на слабых устройствах может тормозить</p></div><Toggle label="3D-режим" checked={settings.mapMode === "3d"} onChange={() => change("mapMode", settings.mapMode === "3d" ? "2d" : "3d")} /></div>
        <div className="setting-row"><div><strong>Названия регионов</strong></div><Toggle label="Названия регионов" checked={settings.labels} onChange={() => change("labels", !settings.labels)} /></div>
      </div>

      <div className="settings-section">
        <h3><Gauge size={16} />Анимация дронов</h3>
        <label className="field-label">Скорость анимации
          <select value={settings.animationSpeed} onChange={(e) => change("animationSpeed", Number(e.target.value))}>
            <option value={1}>1× (реальное время)</option>
            <option value={10}>10×</option>
            <option value={60}>60× (1 с = 1 мин полёта)</option>
            <option value={300}>300×</option>
          </select>
        </label>
        <div className="setting-row"><div><strong>Линия от точки входа</strong><p>Красная линия origin → текущая позиция</p></div><Toggle label="Линия от точки входа" checked={settings.originLine} onChange={() => change("originLine", !settings.originLine)} /></div>
        <div className="setting-row"><div><strong>Счётчик расстояния</strong><p>«Пройдено: N км» рядом с дроном</p></div><Toggle label="Счётчик расстояния" checked={settings.distanceCounter} onChange={() => change("distanceCounter", !settings.distanceCounter)} /></div>
        <div className="setting-row"><div><strong>Треки дронов</strong><p>Только для подтверждённых событий</p></div><Toggle label="Треки дронов" checked={settings.tracks} onChange={() => change("tracks", !settings.tracks)} /></div>
        <div className="setting-row"><div><strong>След дрона (trail)</strong><p>Затухающая линия последних 5–10 позиций</p></div><Toggle label="След дрона" checked={settings.trail} onChange={() => change("trail", !settings.trail)} /></div>
        <label className="field-label">Анимация взрыва
          <select value={settings.explosionAnimation} onChange={(e) => change("explosionAnimation", e.target.value)}>
            <option value="both">Огонёк + круг</option>
            <option value="flame">Только огонёк</option>
            <option value="circle">Только пульсирующий круг</option>
            <option value="off">Выключена</option>
          </select>
        </label>
      </div>

      <div className="settings-section">
        <h3><Bell size={16} />Уведомления и звук</h3>
        <div className="setting-row"><div><strong>Звуковые оповещения</strong><p>Только подтверждённые события</p></div><Toggle label="Звук" checked={settings.sound} onChange={() => change("sound", !settings.sound)} /></div>
        <div className="setting-row"><div><strong>Отдельный звук взрыва 🔥</strong></div><Toggle label="Звук взрыва" checked={settings.destroyedSound} onChange={() => change("destroyedSound", !settings.destroyedSound)} /></div>
        <div className="setting-row"><div><strong>Уведомления браузера</strong><p>Приоритетные регионы — с повышенным приоритетом</p></div><Toggle label="Уведомления" checked={settings.notifications} onChange={async () => { if (!settings.notifications && "Notification" in window && (await Notification.requestPermission()) !== "granted") return; change("notifications", !settings.notifications); }} /></div>
        <div className="setting-row"><div><strong>Только подтверждённые</strong></div><Toggle label="Только подтверждённые" checked={settings.highConfidenceOnly} onChange={() => change("highConfidenceOnly", !settings.highConfidenceOnly)} /></div>
      </div>

      <div className="settings-section">
        <h3><Monitor size={16} />Оформление</h3>
        <label className="field-label">Тема приложения
          <select value={settings.theme} onChange={(e) => change("theme", e.target.value)} aria-label="Тема приложения">
            <option value="dark">Тёмная (ночная карта)</option>
            <option value="light">Светлая (обычные тайлы)</option>
          </select>
        </label>
        <p className="muted">В тёмной теме тайлы карты приглушаются и инвертируются: светящиеся дроны и шлейфы лучше видны.</p>
      </div>

      <div className="settings-section">
        <h3><Battery size={16} />Батарея и язык</h3>
        <div className="setting-row"><div><strong>Экономия батареи</strong><p>Реже обновляет данные: задержка до 15 минут</p></div><Toggle label="Экономия батареи" checked={settings.batterySaver} onChange={() => change("batterySaver", !settings.batterySaver)} /></div>
        <label className="field-label">Язык интерфейса
          <select value={locale} onChange={(e) => setLocale(e.target.value as "ru" | "uk" | "en")}>
            <option value="ru">Русский (по умолчанию)</option>
            <option value="uk">Українська</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className="field-label">Мой регион
          <select value={settings.region} onChange={(e) => change("region", e.target.value)}>
            <option value="all">Вся Россия</option>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
      </div>

      <div className="settings-footer"><KeyRound size={16} />GitHub-токен хранится только на устройстве (экран «Обновления») и не отправляется на сервер.</div>
    </Modal>
  );
}
