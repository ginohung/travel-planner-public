import { routingService, RoutePoint } from "@/lib/maps";
import { geocodeAddress } from "@/lib/geocode";
import { buildItinerary } from "@/lib/scheduler";
import {
  BuildItineraryRequest,
  BuildItineraryResponse,
  FlightSchedule,
  HotelStay,
} from "@/types/itinerary";

/**
 * POST /api/itinerary
 * 依票選景點計算交通矩陣（自駕 + 大眾運輸），
 * 再用排程演算法把景點依順路程度分配到每天。
 * 飯店地址、機場地址都會先地理編碼，讓入境/離境的交通時間也用真實數據估算。
 */
export async function POST(request: Request) {
  let body: BuildItineraryRequest;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "無效的 JSON" }, { status: 400 });
  }

  if (!Array.isArray(body.attractions) || body.attractions.length === 0) {
    return Response.json({ error: "至少需要一個景點" }, { status: 400 });
  }
  if (!Number.isInteger(body.days) || body.days < 1) {
    return Response.json({ error: "天數必須是正整數" }, { status: 400 });
  }

  const missing = body.attractions.filter((a) => !a.location);
  if (missing.length > 0) {
    return Response.json(
      { error: `以下景點缺少座標：${missing.map((a) => a.name).join("、")}` },
      { status: 400 }
    );
  }

  // 幫每間飯店的地址做地理編碼（免費、不需金鑰）；找不到就保留原資料，
  // 排程器會偵測到沒有座標並優雅降級（跳過飯店出發起點功能，其餘照常運作）
  const hotelStays: HotelStay[] = [];
  for (const stay of body.hotelStays ?? []) {
    if (!stay.name.trim()) continue;
    const location = stay.address.trim() ? await geocodeAddress(stay.address) : null;
    hotelStays.push(location ? { ...stay, location } : stay);
  }

  // 機場地址也一併地理編碼，讓入境/離境的機場↔飯店交通時間用真實數據估算
  let flight: FlightSchedule | undefined = body.flight;
  if (flight?.airportAddress?.trim()) {
    const airportLocation = await geocodeAddress(flight.airportAddress);
    flight = airportLocation ? { ...flight, airportLocation } : flight;
  }

  const points: RoutePoint[] = body.attractions.map((a) => ({
    id: a.id,
    location: a.location!,
  }));
  const hotelPoints: RoutePoint[] = hotelStays
    .filter((s): s is HotelStay & { location: NonNullable<HotelStay["location"]> } => !!s.location)
    .map((s) => ({ id: `hotel-${s.id}`, location: s.location }));
  const airportPoints: RoutePoint[] = flight?.airportLocation
    ? [{ id: "airport", location: flight.airportLocation }]
    : [];
  const allPoints = [...points, ...hotelPoints, ...airportPoints];

  // 兩種交通方式的矩陣並行計算（含景點↔景點、飯店↔景點）
  const [driving, transit] = await Promise.all([
    routingService.distanceMatrix(allPoints, "driving"),
    routingService.distanceMatrix(allPoints, "transit"),
  ]);

  const itinerary = buildItinerary(
    body.attractions,
    body.days,
    { driving, transit },
    body.optimizeFor ?? "driving",
    flight,
    hotelStays,
    body.freeDays
  );

  const response: BuildItineraryResponse = { itinerary, matrices: { driving, transit } };
  return Response.json(response);
}
