"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Pause, Play, RotateCcw, X } from "lucide-react";
import type { AirEvent } from "@/lib/types";
import { flightPath, pathLength, pointAt, strands, type LatLon } from "@/lib/flight";
import { MONO, tileLayer } from "@/lib/night-tiles";
import { PROVIDERS } from "./ru-map";

const SCENE = 6, FINALE = 8, MAX_SCENES = 4;
const ease = (x: number) => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };

export default function Cinema({ events, demo, onClose }: { events: AirEvent[]; demo: boolean; onClose: () => void }) {
  // Snapshot: a data refresh must not restart the film.
  const [flights] = useState(() => events
    .filter((e) => (e.type === "drone" || e.type === "drone_destroyed") && e.is_active && !e.shadow_mode && e.confidence >= 0.5)
    .map((event) => { const path = flightPath(event); return { event, path, km: pathLength(path) }; })
    .filter((f) => f.path.length > 1 && f.km > 5)
    .sort((a, b) => Number(b.event.status === "confirmed") - Number(a.event.status === "confirmed") || b.km - a.km));
  const scenes = Math.min(MAX_SCENES, flights.length);
  const total = scenes * SCENE + FINALE;
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), closeButton = useRef<HTMLButtonElement>(null);
  const clock = useRef(0), playingRef = useRef(true), closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [playing, setPlaying] = useState(true), [time, setTime] = useState(0);
  playingRef.current = playing;

  useEffect(() => {
    if (!box.current || !canvas.current || !flights.length) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const map = L.map(box.current, { zoomControl: false, zoomSnap: 0, fadeAnimation: false, attributionControl: true }).setView(flights[0].path[0], 7);
    let failures = 0;
    const add = (p: { url: string; attribution: string; maxZoom: number }) => tileLayer(p.url, { attribution: p.attribution, maxZoom: p.maxZoom }, MONO).addTo(map);
    const tiles = add(PROVIDERS.yandex);
    tiles.on("tileerror", () => { if (++failures === 3) { tiles.remove(); add(PROVIDERS.osm); } });
    const plane = new Image(); plane.src = "/assets/plane.svg";
    const ctx = canvas.current.getContext("2d")!;
    let scene = -1, frame = 0, previous = performance.now(), painted = 0;

    const xy = (p: LatLon) => map.latLngToContainerPoint(p);
    const line = (points: LatLon[]) => { ctx.beginPath(); points.forEach((p, i) => { const q = xy(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.stroke(); };
    const camera = (next: number) => {
      const paths = next < scenes ? [flights[next].path] : flights.map((f) => f.path);
      const options = { paddingTopLeft: [70, 110] as [number, number], paddingBottomRight: [70, 190] as [number, number], maxZoom: 9 };
      const bounds = L.latLngBounds(paths.flat());
      if (scene === -1 || calm) map.fitBounds(bounds, { ...options, animate: false });
      else map.flyToBounds(bounds, { ...options, duration: next < scenes ? 1.8 : 3 });
      scene = next;
    };
    const drawFlight = (path: LatLon[], progress: number, destroyed: boolean, boom: number, light: number) => {
      if (progress <= 0) return;
      ctx.save();
      ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round"; ctx.lineJoin = "round";
      strands(path, progress, light < 1 ? 8 : 13, 18).forEach((strand, i) => {
        const bright = 0.45 + 0.55 * Math.abs(Math.sin(i * 1.9));
        ctx.strokeStyle = `rgba(255,38,34,${0.12 * light})`; ctx.lineWidth = 7; if (i % 3 === 0) line(strand);
        ctx.strokeStyle = `rgba(255,${40 + (i % 3) * 14},36,${bright * light})`; ctx.lineWidth = 1 + (i % 3) * 0.6; line(strand);
      });
      ctx.restore();
      const head = pointAt(path, progress), at = xy(head);
      if (boom > 0) {
        for (let r = 0; r < 3; r++) {
          const wave = boom - r * 0.18; // one soft pass, no flashing
          if (wave <= 0 || wave >= 1) continue;
          ctx.strokeStyle = `rgba(255,120,50,${(1 - wave) * 0.9})`; ctx.lineWidth = 3 * (1 - wave) + 0.5;
          ctx.beginPath(); ctx.arc(at.x, at.y, wave * 85, 0, 7); ctx.stroke();
        }
        const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, 34);
        glow.addColorStop(0, "#fff4c4"); glow.addColorStop(0.35, "#ff8a2ecc"); glow.addColorStop(1, "#ff200000");
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(at.x, at.y, 34, 0, 7); ctx.fill();
      }
      if (!(destroyed && boom > 0) && plane.complete) {
        const back = xy(pointAt(path, Math.max(0, progress - 0.03))), front = xy(pointAt(path, Math.min(1, progress + 0.001)));
        ctx.save(); ctx.translate(at.x, at.y); ctx.rotate(Math.atan2(front.y - back.y, front.x - back.x) + Math.PI / 2);
        ctx.drawImage(plane, -24, -24, 48, 48); ctx.restore();
      }
    };
    const tick = (now: number) => {
      if (now - previous < 30) { frame = requestAnimationFrame(tick); return; } // ~30 fps is enough
      const delta = Math.max(0, Math.min(0.25, (now - previous) / 1000)); previous = now;
      if (playingRef.current) clock.current = Math.min(total, clock.current + delta);
      const t = clock.current, next = Math.min(scenes, Math.floor(t / SCENE));
      if (next !== scene) camera(next);
      const el = canvas.current!, size = map.getSize(), dpr = Math.min(2, devicePixelRatio || 1);
      if (el.width !== Math.round(size.x * dpr) || el.height !== Math.round(size.y * dpr)) { el.width = Math.round(size.x * dpr); el.height = Math.round(size.y * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, size.x, size.y);
      if (next < scenes) {
        const local = t - next * SCENE, f = flights[next], p = calm ? 1 : ease((local - 0.5) / 3.8);
        drawFlight(f.path, p, f.event.destroyed, f.event.destroyed ? Math.max(0, (local - 4.3) / 1.7) : 0, 1);
      } else {
        const local = t - scenes * SCENE;
        flights.forEach((f, i) => {
          const p = calm ? 1 : ease((local - 1.2 - i * 0.15) / 3);
          drawFlight(f.path, p, f.event.destroyed, f.event.destroyed && p >= 1 ? Math.max(0.01, (local - 4.2 - i * 0.15) / 3) : 0, 0.9);
        });
      }
      if (now - painted > 100) { painted = now; setTime(t); }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const resize = new ResizeObserver(() => map.invalidateSize()); resize.observe(box.current);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); map.remove(); };
  }, [flights, scenes, total]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); opener?.focus(); };
  }, []);

  const index = Math.min(scenes, Math.floor(time / SCENE)), current = index < scenes ? flights[index] : null;
  const summary = useMemo(() => ({ km: Math.round(flights.reduce((n, f) => n + f.km, 0)), down: flights.filter((f) => f.event.destroyed).length }), [flights]);
  const seek = (value: number) => { clock.current = value; setTime(value); };
  const count = ease((time - scenes * SCENE - 1.5) / 3);
  const ended = time >= total - 0.05;

  return (
    <div className="cinema" role="dialog" aria-modal="true" aria-label="Кино: пролёт дронов">
      <div className="cinema-map" ref={box} /><canvas ref={canvas} className="cinema-canvas" />
      <header className="cinema-top">
        <div><strong>{current ? current.event.region : flights.length ? "Все маршруты" : "Нет маршрутов"}</strong>
          <span>{current ? `${current.event.origin_label ?? "точка входа не определена"} → ${current.event.region.startsWith(current.event.settlement) ? current.event.region : current.event.settlement}` : "Итог по активным событиям"}</span></div>
        {demo && <b className="cinema-demo">ДЕМО-ДАННЫЕ</b>}
        <button ref={closeButton} onClick={onClose} aria-label="Закрыть"><X size={22} /></button>
      </header>
      {!flights.length && <p className="cinema-empty">Сейчас нет дронов с известным маршрутом.</p>}
      {current && <div className="cinema-km"><b>{Math.round(current.km * ease((time - index * SCENE - 0.5) / 3.8))}</b> км</div>}
      {!current && flights.length > 0 && <div className="cinema-final">
        <div><b>{Math.round(flights.length * count)}</b><span>маршрутов</span></div>
        <div><b>{Math.round(summary.km * count)}</b><span>км суммарно</span></div>
        <div><b>{Math.round(summary.down * count)}</b><span>сообщений о сбитии или взрыве</span></div>
      </div>}
      {flights.length > 0 && <footer className="cinema-bottom">
        <button onClick={() => { if (ended) { seek(0); setPlaying(true); } else setPlaying(!playing); }} aria-label={ended ? "Сначала" : playing ? "Пауза" : "Играть"}>{ended ? <RotateCcw size={20} /> : playing ? <Pause size={20} /> : <Play size={20} />}</button>
        <input type="range" min={0} max={total} step={0.1} value={time} onChange={(e) => seek(Number(e.target.value))} aria-label="Позиция" />
        <small>Пучок линий — эффект, а не число дронов. Путь между точками приблизительный.</small>
      </footer>}
    </div>
  );
}
