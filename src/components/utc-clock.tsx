"use client";
import { useEffect, useState } from "react";
/** Isolated so a ticking second never re-renders the map. */
export default function UtcClock() {
  const [value, setValue] = useState("");
  useEffect(() => { const tick = () => setValue(new Date().toISOString().slice(11, 19)); tick(); const id = setInterval(tick, 1000); return () => clearInterval(id); }, []);
  return <span className="utc-clock">{value || "00:00:00"}<small>UTC</small></span>;
}
