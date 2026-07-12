import { routingService } from "@/lib/maps";
import { LatLng } from "@/types/attraction";
import { TravelEstimates } from "@/types/itinerary";

interface DirectionsRequest {
  origin: LatLng;
  destination: LatLng;
}

/**
 * POST /api/directions
 * 算單一兩點之間的交通時間（自駕＋大眾運輸）。
 * 給前端在手動加入/搬動自訂景點時，補算原本距離矩陣裡沒有的路段，
 * 不用重新整批呼叫 /api/itinerary。
 */
export async function POST(request: Request) {
  let body: DirectionsRequest;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "無效的 JSON" }, { status: 400 });
  }

  if (
    !body.origin ||
    !body.destination ||
    typeof body.origin.lat !== "number" ||
    typeof body.origin.lng !== "number" ||
    typeof body.destination.lat !== "number" ||
    typeof body.destination.lng !== "number"
  ) {
    return Response.json({ error: "缺少 origin/destination 座標" }, { status: 400 });
  }

  const [drivingResult, transitResult] = await Promise.all([
    routingService.directions(body.origin, body.destination, "driving"),
    routingService.directions(body.origin, body.destination, "transit"),
  ]);

  const legs: TravelEstimates = {
    driving: {
      distanceMeters: drivingResult.distanceMeters,
      durationSeconds: drivingResult.durationSeconds,
    },
    transit: {
      distanceMeters: transitResult.distanceMeters,
      durationSeconds: transitResult.durationSeconds,
    },
  };
  return Response.json(legs);
}
