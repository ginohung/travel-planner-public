import {
  TicketSuggestion,
  TravelInfo,
} from "@/types/report";

/**
 * 旅行報告服務層：票券推薦 + 旅遊須知。
 * 與其他模組相同的模式：介面 + Mock 實作，
 * 之後把 Mock 換成呼叫 Claude API / 匯率 API / 氣象 API 即可。
 */

// ---------- 1. 票券推薦 Prompt 模板 ----------

/**
 * 產生給 AI 的票券推薦 Prompt。
 * 附上這趟行程實際會去的景點，讓 AI 推薦的關鍵字真正貼合行程，
 * 而不是只靠國家/城市名稱做通用猜測。
 */
export function buildTicketPrompt(country: string, city?: string, attractions: string[] = []): string {
  const place = city ? `${country}${city}` : country;
  const attractionLine =
    attractions.length > 0
      ? `\n使用者這趟行程實際會造訪的景點包含：${attractions.join("、")}。請優先推薦跟這些景點所在地區相關、實際用得到的票券，不要推薦其他不相關地區的商品。\n`
      : "";
  return `你是熟悉 KKday、Klook、ezTravel 等旅遊電商平台的旅遊顧問。
使用者即將前往「${place}」旅遊，請推薦在這些平台上最熱門、實用的商品搜尋關鍵字。
${attractionLine}
要求：
1. 依以下分類各提供 3–5 組關鍵字：
   - 一日遊 / 包車行程
   - 景點門票 / 體驗活動
   - 網卡 / eSIM / WiFi 分享器
   - 交通票券（機場接送、電車券、租車）
2. 關鍵字要能直接貼到平台搜尋框使用（地名 + 商品類型），地名請用行程中實際出現的地區。
3. 優先推薦當地旅客評價最多的類型。

請只回傳 JSON，格式為：
{ "suggestions": [ { "category": "一日遊", "keywords": ["...", "..."] }, ... ] }`;
}

export interface TicketRecommendResult {
  suggestions: TicketSuggestion[];
  warnings?: string[];
  /** 這個實作內部呼叫 AI 失敗、退回內建關鍵字時設為 true，讓外層的容錯鏈知道要不要試下一個供應商 */
  usedFallback?: boolean;
}

export interface TicketRecommender {
  recommend(country: string, city: string | undefined, attractions: string[]): Promise<TicketRecommendResult>;
}

/** 模擬 AI 回覆的票券關鍵字（依國家給不同內容） */
const TICKET_POOL: Record<string, TicketSuggestion[]> = {
  福岡: [
    { category: "一日遊 / 包車", keywords: ["太宰府 柳川一日遊", "別府 湯布院一日遊", "福岡包車 中文司機", "北九州 門司港行程"] },
    { category: "門票 / 體驗", keywords: ["太宰府 和服體驗", "柳川遊船船票", "海洋世界海之中道門票", "福岡塔展望台門票"] },
    { category: "網卡 / eSIM", keywords: ["日本 eSIM 無限流量", "日本 5G 網卡 5天", "日本 WiFi 分享器 機場取件"] },
    { category: "交通票券", keywords: ["福岡機場接送", "西鐵 太宰府柳川觀光套票", "福岡地鐵一日券", "JR 北九州鐵路周遊券"] },
  ],
  沖繩: [
    { category: "一日遊 / 包車", keywords: ["沖繩北部一日遊", "美麗海水族館巴士行程", "沖繩包車 中文司機", "那霸市區導覽"] },
    { category: "門票 / 體驗", keywords: ["美麗海水族館門票", "青之洞窟浮潛體驗", "沖繩世界文化王國門票", "琉球傳統服飾體驗"] },
    { category: "網卡 / eSIM", keywords: ["日本 eSIM 無限流量", "日本 5G 網卡 8天", "日本 WiFi 分享器 機場取件"] },
    { category: "交通票券", keywords: ["那霸機場接送", "沖繩租車 自駕", "單軌電車一日券", "沖繩觀光巴士周遊券"] },
  ],
  北海道: [
    { category: "一日遊 / 包車", keywords: ["富良野 美瑛一日遊", "小樽一日遊", "登別 洞爺湖一日遊", "札幌包車 中文司機"] },
    { category: "門票 / 體驗", keywords: ["旭山動物園門票", "白色戀人公園門票", "定山溪溫泉體驗", "小樽運河遊船"] },
    { category: "網卡 / eSIM", keywords: ["日本 eSIM 無限流量", "日本 5G 網卡 8天", "日本 WiFi 分享器 機場取件"] },
    { category: "交通票券", keywords: ["JR HOKKAIDO RAIL PASS", "新千歲機場接送", "札幌市區地下鐵一日券", "北海道租車 自駕"] },
  ],
  韓國: [
    { category: "一日遊 / 包車", keywords: ["首爾近郊一日遊", "南怡島 小法國村行程", "釜山包車遊覽"] },
    { category: "門票 / 體驗", keywords: ["樂天世界門票", "韓服體驗 景福宮", "N首爾塔門票"] },
    { category: "網卡 / eSIM", keywords: ["韓國 eSIM 吃到飽", "韓國網卡 5天", "韓國 WiFi 機"] },
    { category: "交通票券", keywords: ["仁川機場快線 AREX", "T-money 交通卡", "首爾機場接送"] },
  ],
  泰國: [
    { category: "一日遊 / 包車", keywords: ["曼谷水上市場一日遊", "大城遺跡一日遊", "清邁叢林飛索行程"] },
    { category: "門票 / 體驗", keywords: ["曼谷 Mahanakhon 觀景台", "泰式按摩 SPA 預約", "湄南河晚餐郵輪"] },
    { category: "網卡 / eSIM", keywords: ["泰國 eSIM 8天", "泰國 DTAC 網卡", "泰國 WiFi 分享器"] },
    { category: "交通票券", keywords: ["曼谷機場接送", "BTS 兔子卡", "曼谷包車一日"] },
  ],
};

const TICKET_FALLBACK: TicketSuggestion[] = [
  { category: "一日遊 / 包車", keywords: ["{國家} 市區一日遊", "{國家} 近郊行程", "{國家} 包車 中文導遊"] },
  { category: "門票 / 體驗", keywords: ["{國家} 熱門景點門票", "{國家} 在地體驗"] },
  { category: "網卡 / eSIM", keywords: ["{國家} eSIM", "{國家} 上網卡", "{國家} WiFi 分享器"] },
  { category: "交通票券", keywords: ["{國家} 機場接送", "{國家} 交通周遊券", "{國家} 租車"] },
];

export class MockTicketRecommender implements TicketRecommender {
  async recommend(country: string, _city?: string, _attractions?: string[]): Promise<TicketRecommendResult> {
    await new Promise((r) => setTimeout(r, 400)); // 模擬延遲
    // 取最精確（最長）的符合關鍵字：「日本福岡」優先命中「福岡」而非「日本」
    const hit = Object.keys(TICKET_POOL)
      .filter((k) => country.includes(k))
      .sort((a, b) => b.length - a.length)[0];
    if (hit) return { suggestions: TICKET_POOL[hit] };
    return {
      suggestions: TICKET_FALLBACK.map((s) => ({
        category: s.category,
        keywords: s.keywords.map((k) => k.replace("{國家}", country)),
      })),
    };
  }
}

// 實際使用哪個實作（Gemini 或這個 Mock）由 src/lib/ticket-selector.ts 決定，
// 避免這個檔案跟 gemini-ticket-recommender.ts 之間循環相依。

// ---------- 2. 貼心旅遊須知 ----------

export interface TravelInfoProvider {
  getInfo(country: string, month: number): Promise<TravelInfo>;
}

interface CountryProfile {
  currency: { name: string; code: string; rateToTWD: number; note: string };
  /** 依月份區間的天氣描述 */
  weatherByMonth: (month: number) => { summary: string; tempRange: string };
  visa: string[];
  clothingByMonth: (month: number) => string[];
  meds: string[];
  documents: string[];
}

const COUNTRY_PROFILES: Record<string, CountryProfile> = {
  日本: {
    currency: { name: "日圓", code: "JPY", rateToTWD: 0.215, note: "建議台灣先換部分現金，日本多數店家可刷卡" },
    weatherByMonth: (m) =>
      m >= 6 && m <= 9
        ? { summary: "炎熱潮濕，午後偶有雷陣雨，7–9 月留意颱風動態", tempRange: "26–33°C" }
        : m >= 12 || m <= 2
          ? { summary: "乾冷，本州以北會下雪，沖繩溫和", tempRange: "5–15°C（沖繩 15–20°C）" }
          : { summary: "舒適宜人，早晚溫差大", tempRange: "15–25°C" },
    visa: [
      "持台灣護照觀光免簽證，可停留 90 天",
      "護照效期建議 6 個月以上",
      "入境需完成 Visit Japan Web 線上申報（入境審查＋海關）",
    ],
    clothingByMonth: (m) =>
      m >= 6 && m <= 9
        ? ["透氣短袖與防曬外套", "遮陽帽與太陽眼鏡", "折疊雨傘或輕便雨衣", "好走的涼鞋或運動鞋"]
        : ["洋蔥式穿搭（薄長袖＋外套）", "保暖圍巾（冬季）", "舒適步行鞋"],
    meds: ["腸胃藥、止瀉藥", "暈車藥（跳島或山路）", "個人慢性病處方藥（附處方箋影本）", "防蚊液與防曬乳", "OK 繃與常備感冒藥"],
    documents: ["護照正本（效期 6 個月以上）", "電子機票與訂房確認信", "Visit Japan Web QR Code 截圖", "旅遊平安險保單", "駕照日文譯本（自駕必備）", "信用卡與部分日圓現金"],
  },
  北海道: {
    currency: { name: "日圓", code: "JPY", rateToTWD: 0.215, note: "建議台灣先換部分現金，日本多數店家可刷卡" },
    weatherByMonth: (m) =>
      m >= 6 && m <= 8
        ? { summary: "涼爽乾燥，沒有本州的梅雨與濕熱", tempRange: "18–26°C" }
        : m >= 11 || m <= 3
          ? { summary: "嚴寒多雪，市區道路易結冰，11 月起就可能下雪", tempRange: "-10–2°C" }
          : { summary: "早晚已偏涼，10 月山區可能提前下雪，日夜溫差大", tempRange: "5–16°C" },
    visa: [
      "持台灣護照觀光免簽證，可停留 90 天",
      "護照效期建議 6 個月以上",
      "入境需完成 Visit Japan Web 線上申報（入境審查＋海關）",
    ],
    clothingByMonth: (m) =>
      m >= 6 && m <= 8
        ? ["薄長袖與輕便外套（早晚仍涼）", "舒適步行鞋"]
        : m >= 11 || m <= 3
          ? ["羽絨外套與發熱衣", "手套毛帽圍巾", "防滑雪靴（結冰路面）"]
          : ["洋蔥式穿搭（厚長袖＋保暖外套）", "薄手套與圍巾（10 月起早晚已冷）", "防滑好走的鞋"],
    meds: ["腸胃藥、止瀉藥", "個人慢性病處方藥（附處方箋影本）", "護唇膏與乳液（乾冷易乾裂）", "OK 繃與常備感冒藥"],
    documents: ["護照正本（效期 6 個月以上）", "電子機票與訂房確認信", "Visit Japan Web QR Code 截圖", "旅遊平安險保單", "駕照日文譯本（自駕必備，冬季注意雪胎規定）", "信用卡與部分日圓現金"],
  },
  韓國: {
    currency: { name: "韓元", code: "KRW", rateToTWD: 0.024, note: "明洞換錢所匯率通常優於機場" },
    weatherByMonth: (m) =>
      m >= 6 && m <= 8
        ? { summary: "濕熱多雨，7 月為梅雨季", tempRange: "24–32°C" }
        : m >= 11 || m <= 3
          ? { summary: "乾冷，常低於 0°C，室內暖氣強", tempRange: "-5–8°C" }
          : { summary: "涼爽舒適，春季偶有沙塵", tempRange: "12–22°C" },
    visa: ["持台灣護照觀光免簽證，可停留 90 天", "需事先申請 K-ETA（電子旅行許可）並確認最新規定", "護照效期建議 6 個月以上"],
    clothingByMonth: (m) =>
      m >= 11 || m <= 3
        ? ["發熱衣＋厚外套（羽絨）", "手套毛帽", "防滑鞋（結冰路面）"]
        : ["輕便上衣與薄外套", "舒適步行鞋"],
    meds: ["腸胃藥", "個人處方藥", "退燒止痛藥", "防曬乳"],
    documents: ["護照正本", "K-ETA 許可截圖", "電子機票與訂房確認信", "旅遊平安險保單", "信用卡與韓元現金"],
  },
};

const DEFAULT_PROFILE: CountryProfile = {
  currency: { name: "當地貨幣", code: "—", rateToTWD: 1, note: "出發前請查詢台灣銀行牌告匯率" },
  weatherByMonth: () => ({ summary: "出發前一週請查詢當地氣象預報", tempRange: "—" }),
  visa: ["請至外交部領事事務局網站查詢最新簽證規定", "護照效期建議 6 個月以上"],
  clothingByMonth: () => ["依當地氣候採洋蔥式穿搭", "舒適步行鞋"],
  meds: ["腸胃藥、止瀉藥", "個人慢性病處方藥", "常備感冒藥與 OK 繃"],
  documents: ["護照正本", "電子機票與訂房確認信", "旅遊平安險保單", "信用卡與當地現金"],
};

export class MockTravelInfoProvider implements TravelInfoProvider {
  async getInfo(country: string, month: number): Promise<TravelInfo> {
    await new Promise((r) => setTimeout(r, 300));
    // 取最精確（最長）的符合關鍵字：「日本北海道」優先命中「北海道」而非「日本」
    const key = Object.keys(COUNTRY_PROFILES)
      .filter((k) => country.includes(k))
      .sort((a, b) => b.length - a.length)[0];
    const profile = key ? COUNTRY_PROFILES[key] : DEFAULT_PROFILE;
    const weather = profile.weatherByMonth(month);
    return {
      country,
      currency: profile.currency,
      weather: { month, ...weather },
      visa: profile.visa,
      clothing: profile.clothingByMonth(month),
      checklist: { meds: profile.meds, documents: profile.documents },
    };
  }
}

export const travelInfoProvider: TravelInfoProvider = new MockTravelInfoProvider();
