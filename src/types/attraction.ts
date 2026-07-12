/**
 * 景點擷取功能 — 資料結構
 */

// ---------- 參考來源 ----------

/** 發起人貼上的參考資料：網址或一段文字 */
export interface ReferenceSource {
  id: string;
  type: "url" | "text";
  content: string;
}

// ---------- 候選景點 ----------

/** 經緯度座標 */
export interface LatLng {
  lat: number;
  lng: number;
}

/** AI 從參考來源整理出的候選景點 */
export interface Attraction {
  id: string;
  name: string;
  description: string;
  /** 來自哪一筆參考來源（ReferenceSource.id） */
  sourceId: string;
  tags: string[];
  /** 座標（行程分析用；沒有時可由地理編碼補上） */
  location?: LatLng;
  /** 參考資料若標示了「第幾天」造訪，記錄天數（從 1 開始）；沒標示則省略 */
  day?: number;
}

// ---------- API 介面 ----------

/** POST /api/attractions 的請求格式 */
export interface ExtractAttractionsRequest {
  sources: ReferenceSource[];
}

/** POST /api/attractions 的回應格式 */
export interface ExtractAttractionsResponse {
  attractions: Attraction[];
  /** 給使用者的提示（例如某網址被機器人防護擋住、請改貼文字） */
  warnings?: string[];
}
