"use client";
import { X, Radar, Plane, Rocket, ShieldCheck, Radio, Check, Flame } from "lucide-react";
import type { ReactNode } from "react";
import type { EventType } from "@/lib/types";
export function EventIcon({ type, size = 18 }: { type: EventType; size?: number }) { return type === "drone_destroyed" ? <Flame size={size} /> : type === "drone" ? <Plane size={size} /> : type === "missile" ? <Rocket size={size} /> : type === "all_clear" ? <ShieldCheck size={size} /> : <Radar size={size} />; }
export function TypeLabel({ type }: { type: EventType }) { return <>{({ alert: "Воздушная тревога", drone: "БПЛА", drone_destroyed: "Взрыв БПЛА", missile: "Ракетная опасность", all_clear: "Отбой тревоги", unknown: "Сообщение" })[type]}</>; }
export function Modal({ title, subtitle, children, onClose, wide = false }: { title: string; subtitle?: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><section className={`modal ${wide ? "modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}><div className="modal-header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button" onClick={onClose} aria-label="Закрыть"><X size={20} /></button></div>{children}</section></div>;
}
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) { return <button type="button" className={`toggle ${checked ? "on" : ""}`} onClick={onChange} role="switch" aria-checked={checked} aria-label={label}><span>{checked && <Check size={10} />}</span></button>; }
export function timeAgo(iso: string) { const m = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000)); return m < 1 ? "только что" : m < 60 ? `${m} мин назад` : `${Math.floor(m / 60)} ч назад`; }
export function timeUtc(iso: string) { return new Date(iso).toLocaleTimeString("ru-RU", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit" }); }
export function SourceDot({ status }: { status: string }) { return <span className={`status-dot ${status === "online" ? "green" : status === "degraded" ? "amber" : "gray"}`} />; }
export function Empty({ title, subtitle }: { title: string; subtitle: string }) { return <div className="empty-state"><Radio size={34}/><h3>{title}</h3><p>{subtitle}</p></div>; }
