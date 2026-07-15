import { Attraction, ReferenceSource } from "@/types/attraction";

/** 擷取結果：候選景點 + 給使用者的提示（例如某網址被擋、請改貼文字） */
export interface ExtractResult {
  attractions: Attraction[];
  warnings: string[];
  /** 這個實作內部呼叫 AI 失敗、退回模擬擷取時設為 true，讓外層的容錯鏈知道要不要試下一個供應商 */
  usedFallback?: boolean;
}

/**
 * AI 景點擷取器介面。
 * 各家實作（Mock / Claude / Gemini）都回傳同樣的結果格式。
 */
export interface AttractionExtractor {
  extract(sources: ReferenceSource[]): Promise<ExtractResult>;
}

interface PoolItem {
  name: string;
  description: string;
  tags: string[];
  location: { lat: number; lng: number };
}

/** 福岡景點池（座標為真實位置） */
const FUKUOKA_POOL: PoolItem[] = [
  { name: "太宰府天滿宮", description: "祭祀學問之神菅原道真，參道必吃梅枝餅。", tags: ["文化", "歷史"], location: { lat: 33.5211, lng: 130.5349 } },
  { name: "柳川遊船", description: "乘小舟悠遊水鄉柳川，岸邊有百年鰻魚飯名店。", tags: ["體驗", "自然"], location: { lat: 33.1631, lng: 130.4058 } },
  { name: "中洲屋台街", description: "傍晚河畔亮起的屋台，一蘭發源地的豚骨拉麵與串燒。", tags: ["美食", "夜間"], location: { lat: 33.5938, lng: 130.4043 } },
  { name: "天神地下街", description: "歐風石板地下街，購物與甜點集中地。", tags: ["購物", "美食"], location: { lat: 33.5904, lng: 130.4017 } },
  { name: "博多運河城", description: "運河貫穿的大型購物中心，整點噴水秀。", tags: ["購物", "親子"], location: { lat: 33.5899, lng: 130.4114 } },
  { name: "福岡塔", description: "百道海濱的地標塔，看博多灣夕陽。", tags: ["海景", "日落", "門票"], location: { lat: 33.5932, lng: 130.3512 } },
  { name: "大濠公園", description: "環湖步道與湖景咖啡，福岡人的日常綠洲。", tags: ["自然", "免費"], location: { lat: 33.586, lng: 130.376 } },
  { name: "櫛田神社", description: "博多總鎮守，展示祇園山笠的巨大山車。", tags: ["文化", "免費"], location: { lat: 33.5934, lng: 130.4103 } },
  { name: "門司港懷舊區", description: "明治大正洋樓群與名物燒咖哩，北九州復古港町。", tags: ["歷史", "美食"], location: { lat: 33.9459, lng: 130.9619 } },
  { name: "海之中道海濱公園", description: "四季花海與海洋世界水族館。", tags: ["親子", "自然", "門票"], location: { lat: 33.6595, lng: 130.3577 } },
];

/** 沖繩景點池（座標為真實位置，供行程分析計算距離） */
const MOCK_POOL: PoolItem[] = [
  { name: "美麗海水族館", description: "沖繩最知名的水族館，巨大黑潮之海水槽可近距離看鯨鯊。", tags: ["親子", "室內", "門票"], location: { lat: 26.6944, lng: 127.8779 } },
  { name: "首里城公園", description: "琉球王國的王城遺跡，紅色正殿與石牆景觀。", tags: ["歷史", "文化"], location: { lat: 26.217, lng: 127.7195 } },
  { name: "古宇利大橋", description: "跨海大橋與清澈海水，適合開車兜風與拍照。", tags: ["海景", "兜風", "免費"], location: { lat: 26.6976, lng: 128.0163 } },
  { name: "國際通商店街", description: "那霸最熱鬧的購物街，伴手禮與美食集中地。", tags: ["購物", "美食", "夜間"], location: { lat: 26.214, lng: 127.6864 } },
  { name: "萬座毛", description: "象鼻岩斷崖與草原海景，日落時分特別漂亮。", tags: ["海景", "免費", "日落"], location: { lat: 26.5052, lng: 127.8508 } },
  { name: "美國村", description: "美式風格的購物娛樂區，摩天輪與海濱夕陽。", tags: ["購物", "夜間", "美食"], location: { lat: 26.3162, lng: 127.7576 } },
  { name: "瀨長島 Umikaji Terrace", description: "白色希臘風露台商場，看飛機起降與海景咖啡。", tags: ["咖啡", "海景", "拍照"], location: { lat: 26.1772, lng: 127.6465 } },
  { name: "残波岬燈塔", description: "斷崖絕壁上的白色燈塔，視野開闊。", tags: ["海景", "燈塔"], location: { lat: 26.4356, lng: 127.7118 } },
  { name: "玉泉洞（沖繩世界）", description: "日本第二大鐘乳石洞，搭配琉球文化體驗園區。", tags: ["自然", "室內", "門票"], location: { lat: 26.1408, lng: 127.7492 } },
  { name: "波上宮", description: "建在懸崖上的神社，旁邊就是市區內的波之上海灘。", tags: ["文化", "海灘", "免費"], location: { lat: 26.2205, lng: 127.666 } },
  { name: "青之洞窟浮潛", description: "真榮田岬的藍色洞窟，浮潛與潛水的熱門地點。", tags: ["水上活動", "體驗", "預約"], location: { lat: 26.4442, lng: 127.771 } },
  { name: "港川外人住宅區", description: "舊美軍住宅改造的文青小店與咖啡廳聚落。", tags: ["咖啡", "拍照", "甜點"], location: { lat: 26.276, lng: 127.722 } },
];

/** 依來源內容關鍵字挑選地區景點池（預設沖繩） */
const REGION_KEYWORDS: Array<{ keywords: string[]; pool: PoolItem[] }> = [
  { keywords: ["福岡", "博多", "九州", "太宰府", "天神", "柳川", "fuk", "fukuoka", "kyushu"], pool: FUKUOKA_POOL },
  { keywords: ["沖繩", "那霸", "okinawa", "naha"], pool: MOCK_POOL },
];

function poolForSource(content: string): PoolItem[] {
  const lower = content.toLowerCase();
  for (const region of REGION_KEYWORDS) {
    if (region.keywords.some((k) => lower.includes(k))) return region.pool;
  }
  return MOCK_POOL;
}

/** 由字串產生穩定的整數（同樣輸入 → 同樣結果，方便測試） */
function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * 模擬 AI：依來源內容從景點池挑出 2–3 個候選景點。
 * 挑選以內容雜湊決定，同樣的輸入永遠得到同樣的結果。
 */
export class MockAttractionExtractor implements AttractionExtractor {
  async extract(sources: ReferenceSource[]): Promise<ExtractResult> {
    // 模擬 AI 呼叫延遲
    await new Promise((r) => setTimeout(r, 600));

    const seen = new Set<string>();
    const result: Attraction[] = [];

    for (const source of sources) {
      const pool = poolForSource(source.content);
      const seed = hashString(source.content);
      const count = 2 + (seed % 2); // 2 或 3 個
      let picked = 0;
      // 從雜湊決定的起點往後找，跳過已被其他來源選走的景點（去重後遞補）
      for (let offset = 0; offset < pool.length && picked < count; offset++) {
        const pick = pool[(seed + offset * 7) % pool.length];
        if (seen.has(pick.name)) continue;
        seen.add(pick.name);
        picked += 1;
        result.push({
          id: `attraction-${hashString(pick.name + source.id)}`,
          name: pick.name,
          description: pick.description,
          sourceId: source.id,
          tags: pick.tags,
          location: pick.location,
        });
      }
    }
    return { attractions: result, warnings: [] };
  }
}

// 實作的選用（Mock vs Claude）移到 src/lib/extractor.ts，
// 以避免與 claude-attraction-extractor.ts 之間的循環相依。
