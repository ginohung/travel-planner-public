import { LatLng } from "@/types/attraction";
import { DistanceMatrix, LegEstimate, TravelMode } from "@/types/itinerary";

/**
 * 地圖路線服務層。
 *
 * - 設定環境變數 GOOGLE_MAPS_API_KEY 時使用 GoogleMapsRoutingService
 *   （呼叫 Distance Matrix API 與 Directions API）。
 * - 未設定時使用 MockRoutingService（以直線距離推估車程），
 *   開發階段不需要金鑰也能跑完整流程。
 */

/** 需要計算路線的地點 */
export interface RoutePoint {
  id: string;
  location: LatLng;
}

/** Directions API 單一路線摘要 */
export interface DirectionsResult {
  mode: TravelMode;
  distanceMeters: number;
  durationSeconds: number;
  /** 路線概述（經過的主要道路），mock 時為空字串 */
  summary: string;
}

export interface RoutingService {
  /** 兩兩之間的距離與時間（對應 Google Distance Matrix API） */
  distanceMatrix(points: RoutePoint[], mode: TravelMode): Promise<DistanceMatrix>;
  /** 單一起訖點的路線（對應 Google Directions API） */
  directions(origin: LatLng, destination: LatLng, mode: TravelMode): Promise<DirectionsResult>;
}

// ---------- Google Maps 實作 ----------

const GOOGLE_API_BASE = "https://maps.googleapis.com/maps/api";

function toParam(p: LatLng): string {
  return `${p.lat},${p.lng}`;
}

export class GoogleMapsRoutingService implements RoutingService {
  constructor(private apiKey: string) {}

  async distanceMatrix(points: RoutePoint[], mode: TravelMode): Promise<DistanceMatrix> {
    const coords = points.map((p) => toParam(p.location)).join("|");
    const url =
      `${GOOGLE_API_BASE}/distancematrix/json` +
      `?origins=${encodeURIComponent(coords)}` +
      `&destinations=${encodeURIComponent(coords)}` +
      `&mode=${mode}&language=zh-TW&key=${this.apiKey}`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Distance Matrix API 錯誤：HTTP ${res.status}`);
    const data = await res.json();
    if (data.status !== "OK") throw new Error(`Distance Matrix API 錯誤：${data.status}`);

    const matrix: DistanceMatrix = {};
    data.rows.forEach((row: { elements: Array<{ status: string; distance?: { value: number }; duration?: { value: number } }> }, i: number) => {
      matrix[points[i].id] = {};
      row.elements.forEach((el, j) => {
        if (i === j) return;
        matrix[points[i].id][points[j].id] =
          el.status === "OK" && el.distance && el.duration
            ? { distanceMeters: el.distance.value, durationSeconds: el.duration.value }
            : { distanceMeters: Infinity, durationSeconds: Infinity };
      });
    });
    return matrix;
  }

  async directions(origin: LatLng, destination: LatLng, mode: TravelMode): Promise<DirectionsResult> {
    const url =
      `${GOOGLE_API_BASE}/directions/json` +
      `?origin=${toParam(origin)}&destination=${toParam(destination)}` +
      `&mode=${mode}&language=zh-TW&key=${this.apiKey}`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Directions API 錯誤：HTTP ${res.status}`);
    const data = await res.json();
    if (data.status !== "OK" || !data.routes?.length) {
      throw new Error(`Directions API 錯誤：${data.status}`);
    }
    const route = data.routes[0];
    const leg = route.legs[0];
    return {
      mode,
      distanceMeters: leg.distance.value,
      durationSeconds: leg.duration.value,
      summary: route.summary ?? "",
    };
  }
}

// ---------- 模擬實作（無金鑰時） ----------

/** 兩點間直線距離（公尺），haversine 公式 */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/**
 * 以直線距離推估交通時間：
 * - 自駕：路網繞行係數 1.3，平均 40 km/h，外加 5 分鐘停車
 * - 大眾運輸：係數 1.4，平均 22 km/h，外加 12 分鐘候車轉乘
 */
function mockEstimate(a: LatLng, b: LatLng, mode: TravelMode): LegEstimate {
  const straight = haversineMeters(a, b);
  if (mode === "driving") {
    const distance = straight * 1.3;
    return {
      distanceMeters: Math.round(distance),
      durationSeconds: Math.round((distance / (40_000 / 3600)) + 5 * 60),
    };
  }
  const distance = straight * 1.4;
  return {
    distanceMeters: Math.round(distance),
    durationSeconds: Math.round((distance / (22_000 / 3600)) + 12 * 60),
  };
}

export class MockRoutingService implements RoutingService {
  async distanceMatrix(points: RoutePoint[], mode: TravelMode): Promise<DistanceMatrix> {
    const matrix: DistanceMatrix = {};
    for (const from of points) {
      matrix[from.id] = {};
      for (const to of points) {
        if (from.id === to.id) continue;
        matrix[from.id][to.id] = mockEstimate(from.location, to.location, mode);
      }
    }
    return matrix;
  }

  async directions(origin: LatLng, destination: LatLng, mode: TravelMode): Promise<DirectionsResult> {
    const est = mockEstimate(origin, destination, mode);
    return { mode, ...est, summary: "" };
  }
}

// ---------- OSRM 免費實作（開源路線服務，不需金鑰） ----------

const OSRM_BASE = "https://router.project-osrm.org";

/**
 * OSRM 公開伺服器：真實道路網的駕車路線，完全免費、不用註冊。
 * 限制：只支援駕車（driving），所以大眾運輸時間由駕車距離推估；
 * 公開伺服器有流量禮讓限制，失敗時自動退回直線距離推估。
 */
export class OsrmRoutingService implements RoutingService {
  private fallback = new MockRoutingService();

  async distanceMatrix(points: RoutePoint[], mode: TravelMode): Promise<DistanceMatrix> {
    try {
      const coords = points.map((p) => `${p.location.lng},${p.location.lat}`).join(";");
      const url = `${OSRM_BASE}/table/v1/driving/${coords}?annotations=duration,distance`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
      const data = await res.json();
      if (data.code !== "Ok") throw new Error(`OSRM: ${data.code}`);

      const matrix: DistanceMatrix = {};
      points.forEach((from, i) => {
        matrix[from.id] = {};
        points.forEach((to, j) => {
          if (i === j) return;
          const distanceMeters = Math.round(data.distances[i][j] ?? 0);
          const drivingSeconds = Math.round(data.durations[i][j] ?? 0);
          matrix[from.id][to.id] =
            mode === "driving"
              ? { distanceMeters, durationSeconds: drivingSeconds + 5 * 60 } // 停車緩衝
              : {
                  // 大眾運輸推估：同路網距離、車速較慢＋候車轉乘
                  distanceMeters,
                  durationSeconds: Math.round(distanceMeters / (22_000 / 3600)) + 12 * 60,
                };
        });
      });
      return matrix;
    } catch {
      // 公開伺服器不可用時退回直線距離推估，功能不中斷
      return this.fallback.distanceMatrix(points, mode);
    }
  }

  async directions(origin: LatLng, destination: LatLng, mode: TravelMode): Promise<DirectionsResult> {
    try {
      const url =
        `${OSRM_BASE}/route/v1/driving/` +
        `${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=false`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
      const data = await res.json();
      if (data.code !== "Ok" || !data.routes?.length) throw new Error(`OSRM: ${data.code}`);
      const route = data.routes[0];
      return {
        mode,
        distanceMeters: Math.round(route.distance),
        durationSeconds: Math.round(route.duration),
        summary: "",
      };
    } catch {
      return this.fallback.directions(origin, destination, mode);
    }
  }
}

/**
 * 目前使用的實作（優先順序）：
 * 1. 設了 GOOGLE_MAPS_API_KEY → Google Maps（付費，含真實大眾運輸）
 * 2. 否則 → OSRM 免費公開伺服器（真實道路駕車時間，不需金鑰）
 *    OSRM 失敗時自動退回直線距離推估
 */
export const routingService: RoutingService = process.env.GOOGLE_MAPS_API_KEY
  ? new GoogleMapsRoutingService(process.env.GOOGLE_MAPS_API_KEY)
  : new OsrmRoutingService();
