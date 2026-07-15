"use client";

import { useEffect, useRef } from "react";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import "leaflet/dist/leaflet.css";
import { Itinerary } from "@/types/itinerary";

/**
 * 行程地圖雛型：用 Leaflet + OpenStreetMap 圖磚（免費、不需金鑰），
 * 把每天的景點畫成編號圖釘、同一天的按順序連線，顏色依天數區分。
 *
 * 先做「所有天疊在同一張地圖」的簡單版本驗證可行性；如果要做到像
 * 「桌面版地圖固定在旁邊，捲動行程細節時不動」的效果，下一步是把整個
 * 每日行程表區塊改成左（地圖 sticky）右（行程卡片）的雙欄版面。
 */

const DAY_COLORS = ["#0284c7", "#059669", "#d97706", "#7c3aed", "#e11d48", "#0891b2", "#65a30d"];

export default function ItineraryMap({ itinerary }: { itinerary: Itinerary }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);

  useEffect(() => {
    let cancelled = false;

    import("leaflet").then((L) => {
      if (cancelled || !containerRef.current) return;

      if (!mapRef.current) {
        mapRef.current = L.map(containerRef.current, { scrollWheelZoom: false });
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          maxZoom: 19,
        }).addTo(mapRef.current);
        layerRef.current = L.layerGroup().addTo(mapRef.current);
      }
      const map = mapRef.current;
      const layer = layerRef.current!;
      layer.clearLayers();

      const bounds: [number, number][] = [];

      itinerary.days.forEach((day, dayIdx) => {
        const color = DAY_COLORS[dayIdx % DAY_COLORS.length];
        const points: [number, number][] = [];

        day.stops.forEach((stop, i) => {
          const loc = stop.attraction.location;
          if (!loc) return;
          const pt: [number, number] = [loc.lat, loc.lng];
          points.push(pt);
          bounds.push(pt);

          const icon = L.divIcon({
            className: "",
            html: `<div style="background:${color};color:#fff;width:24px;height:24px;border-radius:50%;
              display:flex;align-items:center;justify-content:center;font:700 12px system-ui;
              border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);">${i + 1}</div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          });
          L.marker(pt, { icon })
            .bindPopup(`<strong>Day ${day.day}</strong> · ${i + 1}. ${stop.attraction.name}`)
            .addTo(layer);
        });

        if (points.length > 1) {
          L.polyline(points, { color, weight: 3, opacity: 0.7 }).addTo(layer);
        }
      });

      if (bounds.length > 0) {
        map.fitBounds(bounds, { padding: [24, 24], maxZoom: 15 });
      } else {
        map.setView([35.0, 135.0], 5); // 沒有任何座標時的預設視角
      }
    });

    return () => {
      cancelled = true;
    };
  }, [itinerary]);

  useEffect(() => {
    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  const daysWithPoints = itinerary.days.filter((d) => d.stops.some((s) => s.attraction.location));

  return (
    <div className="mb-4 overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800">
      <div ref={containerRef} style={{ height: 360, width: "100%" }} />
      {daysWithPoints.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-zinc-200 bg-zinc-50 px-4 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900">
          {daysWithPoints.map((d) => (
            <span key={d.day} className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ background: DAY_COLORS[itinerary.days.indexOf(d) % DAY_COLORS.length] }}
              />
              Day {d.day}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
