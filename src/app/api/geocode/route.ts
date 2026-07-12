import { geocodeAddress } from "@/lib/geocode";

interface GeocodeRequest {
  address: string;
}

/**
 * POST /api/geocode
 * 把地址／地名轉成經緯度（免費、不需金鑰）。
 * 給前端手動新增自訂景點時使用，讓新景點也能算出真實交通時間。
 */
export async function POST(request: Request) {
  let body: GeocodeRequest;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "無效的 JSON" }, { status: 400 });
  }

  if (!body.address?.trim()) {
    return Response.json({ error: "請提供地址或地名" }, { status: 400 });
  }

  const location = await geocodeAddress(body.address);
  return Response.json({ location });
}
