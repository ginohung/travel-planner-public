import { Attraction, LatLng } from "@/types/attraction";
import { DayHotel, DayPlan, TravelMode } from "@/types/itinerary";

/**
 * Google Maps 連結產生器（純 URL，不需 API 金鑰）。
 * 「行程規劃」與「旅行報告」頁共用，避免兩邊各刻一份。
 */

export function mapsHotelUrl(h: DayHotel): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${h.name} ${h.address}`.trim())}`;
}

export function mapsPlaceUrl(a: Attraction): string {
  const q = a.location ? `${a.name}@${a.location.lat},${a.location.lng}` : a.name;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export function mapsDirUrl(from: Attraction, to: Attraction, mode: TravelMode): string {
  if (!from.location || !to.location) return mapsPlaceUrl(to);
  return (
    `https://www.google.com/maps/dir/?api=1` +
    `&origin=${from.location.lat},${from.location.lng}` +
    `&destination=${to.location.lat},${to.location.lng}` +
    `&travelmode=${mode === "driving" ? "driving" : "transit"}`
  );
}

/** 從某個定點（飯店／機場）到景點的導航連結 */
export function mapsDirUrlFromPoint(from: LatLng, to: Attraction, mode: TravelMode): string {
  if (!to.location) return mapsPlaceUrl(to);
  return (
    `https://www.google.com/maps/dir/?api=1` +
    `&origin=${from.lat},${from.lng}` +
    `&destination=${to.location.lat},${to.location.lng}` +
    `&travelmode=${mode === "driving" ? "driving" : "transit"}`
  );
}

/** 從景點到某個定點（飯店／機場）的導航連結，每天最後一站返回飯店/機場用 */
export function mapsDirUrlToPoint(from: Attraction, to: LatLng, mode: TravelMode): string {
  if (!from.location) return "";
  return (
    `https://www.google.com/maps/dir/?api=1` +
    `&origin=${from.location.lat},${from.location.lng}` +
    `&destination=${to.lat},${to.lng}` +
    `&travelmode=${mode === "driving" ? "driving" : "transit"}`
  );
}

/** 從飯店座標出發到某個景點的導航連結（每天第一站可能從飯店出發） */
export function mapsDirUrlFromHotel(hotel: DayHotel, to: Attraction, mode: TravelMode): string {
  if (!hotel.location || !to.location) return mapsPlaceUrl(to);
  return (
    `https://www.google.com/maps/dir/?api=1` +
    `&origin=${hotel.location.lat},${hotel.location.lng}` +
    `&destination=${to.location.lat},${to.location.lng}` +
    `&travelmode=${mode === "driving" ? "driving" : "transit"}`
  );
}

/**
 * 某一天完整路線（含所有景點，串成一條多點導航）。
 * `leadingPoint`／`trailingPoint` 是當天實際的起訖點（今早出發的飯店或機場、
 * 今晚入住的飯店或離境機場）——不填的話路線只會從第一個景點開始、最後一個景點結束，
 * 少算了「飯店/機場↔第一站」與「最後一站↔飯店/機場」這兩段，不是真正的整日路線。
 */
export function mapsDayRouteUrl(
  day: DayPlan,
  mode: TravelMode,
  leadingPoint?: LatLng,
  trailingPoint?: LatLng
): string | null {
  const stopPts = day.stops.map((s) => s.attraction.location).filter(Boolean) as LatLng[];
  const pts = [
    ...(leadingPoint ? [leadingPoint] : []),
    ...stopPts,
    ...(trailingPoint ? [trailingPoint] : []),
  ];
  if (pts.length < 2) return null;
  const fmt = (p: LatLng) => `${p.lat},${p.lng}`;
  const waypoints = pts.slice(1, -1).map(fmt).join("|");
  return (
    `https://www.google.com/maps/dir/?api=1` +
    `&origin=${fmt(pts[0])}&destination=${fmt(pts[pts.length - 1])}` +
    (waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : "") +
    `&travelmode=${mode === "driving" ? "driving" : "transit"}`
  );
}

/**
 * 票券搜尋連結：同時限定 KKday / Klook / ezTravel 三個網域的 Google 搜尋，
 * 而不是直接猜各平台內部搜尋頁的網址格式（格式常改版，猜錯會連到錯誤頁面）。
 */
export function ticketSearchUrl(keyword: string): string {
  const q = `${keyword} (site:kkday.com OR site:klook.com OR site:eztravel.com.tw)`;
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}
