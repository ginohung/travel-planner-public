import { LatLng } from "@/types/attraction";

/**
 * 用 OpenStreetMap Nominatim 把地址轉成經緯度（免費、不需金鑰）。
 * 找不到、逾時或被限流都回傳 null，讓呼叫端優雅降級
 * （跳過「飯店/機場作為出發起點」這個功能，不影響其他排程）。
 *
 * Nominatim 對完整門牌地址常常配不到（尤其日本地址），所以依序試多種
 * 「放寬」策略，取第一個配得到的結果。
 */

const cache = new Map<string, LatLng | null>();

/** 單次呼叫 Nominatim search API */
async function searchOnce(query: string): Promise<LatLng | null> {
  if (!query) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      // Nominatim 使用規範要求帶有意義的 User-Agent
      headers: { "User-Agent": "travel-planner-app (personal project)" },
    });
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const data = (await res.json()) as Array<{ lat: string; lon: string }>;
    const hit = data[0];
    return hit ? { lat: parseFloat(hit.lat), lng: parseFloat(hit.lon) } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * 去掉漢字地址結尾的門牌號碼（例如日式「2-1-1」「3丁目1番1號」，或台灣「101號」），
 * 只留下街廓/地區名稱做粗略定位。
 */
function simplifyTrailingHouseNumber(address: string): string {
  const m = address.match(/^(.*?)[\s　]*[0-9０-９][0-9０-９\-－ー丁目番地號号]*$/u);
  return m ? m[1].trim() : address;
}

/**
 * 去掉台灣地址開頭的郵遞區號（3 或 5 碼數字，例如「555南投縣...」的「555」）。
 * Nominatim 對「郵遞區號直接黏在地址前面、沒有分隔符」的查詢常常配不到，
 * 通常要連同結尾門牌號碼一起去掉才配得到街道層級的座標。
 */
function stripLeadingPostalCode(address: string): string {
  const m = address.match(/^[\s　]*[0-9０-９]{3,6}[\s　]*(\D.*)$/u);
  return m ? m[1].trim() : address;
}

const JP_POSTAL_CODE_RE = /\b(\d{3}-\d{4})\b/;

/**
 * 逐段拿掉最前面的逗號區塊。西式／羅馬拼音地址（例如
 * 「6 Chome-6-5 Kashiiriha, Higashi Ward, Fukuoka, 813-0017 Japan」）
 * 最前面通常是最精確、也最容易配不到的門牌部分，去掉後往往能配到
 * 區／市層級的座標。
 */
function* progressivelyBroaden(address: string): Generator<string> {
  const parts = address
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  for (let i = 1; i < parts.length; i++) {
    const candidate = parts.slice(i).join(", ");
    if (candidate) yield candidate;
  }
}

export async function geocodeAddress(address: string): Promise<LatLng | null> {
  const key = address.trim();
  if (!key) return null;
  if (cache.has(key)) return cache.get(key)!;

  let result = await searchOnce(key);

  // 日本郵遞區號（NNN-NNNN）單獨查詢，通常比整段地址還精準
  if (!result) {
    const postal = key.match(JP_POSTAL_CODE_RE)?.[1];
    if (postal) result = await searchOnce(postal);
  }

  // 中文地址：去掉門牌號碼
  let simplified = simplifyTrailingHouseNumber(key);
  if (!result && simplified !== key) {
    result = await searchOnce(simplified);
  }

  // 台灣地址：去掉開頭郵遞區號，通常也要一併去掉結尾門牌號碼才配得到
  // （例如「555南投縣魚池鄉日月村中正路101號」單獨去掉任一邊都配不到）
  if (!result) {
    const noPostal = stripLeadingPostalCode(key);
    if (noPostal !== key) {
      result = await searchOnce(noPostal);
      if (!result) {
        simplified = simplifyTrailingHouseNumber(noPostal);
        if (simplified !== noPostal) result = await searchOnce(simplified);
      }
    }
  }

  // 西式／羅馬拼音地址：逐段放寬
  if (!result) {
    for (const candidate of progressivelyBroaden(key)) {
      result = await searchOnce(candidate);
      if (result) break;
    }
  }

  cache.set(key, result);
  return result;
}
