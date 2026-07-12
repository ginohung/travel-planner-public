/**
 * 共用的網頁抓取工具（給各家 AI 擷取器使用，本身不依賴任何 AI SDK）
 */

/** 把 HTML 粗略轉成純文字（去掉 script/style/標籤、還原常見實體、壓縮空白） */
export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#\d+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 常見的「被機器人防護擋住」特徵字串 */
const BLOCKED_MARKERS = [
  "incapsula",
  "request unsuccessful",
  "access denied",
  "captcha",
  "cf-browser-verification",
  "attention required",
  "驗證您是人類",
  "請完成驗證",
];

export interface FetchResult {
  /** 擷取到的純文字（被擋或失敗時為空） */
  text: string;
  /** 是否被機器人防護擋住 / 讀不到內容 */
  blocked: boolean;
}

/** 抓取單一網址並轉純文字，並判斷是否被防護擋住（8 秒逾時） */
export async function fetchPageText(url: string): Promise<FetchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36",
        "Accept-Language": "zh-TW,zh;q=0.9",
      },
    });
    if (!res.ok) return { text: "", blocked: true };
    const html = await res.text();
    const text = htmlToText(html).slice(0, 6000);
    const lower = text.toLowerCase();
    // 內容過短，或含有防護特徵字 → 視為被擋
    const blocked =
      text.length < 80 || BLOCKED_MARKERS.some((m) => lower.includes(m));
    return { text, blocked };
  } catch {
    return { text: "", blocked: true };
  } finally {
    clearTimeout(timeout);
  }
}

/** 小型穩定雜湊，用來產生景點 id */
export function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export interface SourceBlocks {
  /** 給 AI 讀的文字（各來源合併） */
  prompt: string;
  /** 被機器人防護擋住、讀不到內容的網址清單（用來提示使用者改貼文字） */
  blockedUrls: string[];
}

/** 把被擋的網址轉成給使用者看的提示訊息 */
export function blockedWarnings(blockedUrls: string[]): string[] {
  return blockedUrls.map(
    (u) =>
      `「${u}」讀不到內容（可能有機器人防護，例如 ezTravel／KKday／Klook）。` +
      `請改用：打開該頁面 → 複製行程／景點文字 → 貼到下方「文字」來源。`
  );
}

/** 把來源整理成給 AI 讀的文字區塊（網址會先抓取內容），並回報被擋的網址 */
export async function buildSourceBlocks(
  sources: { type: "url" | "text"; content: string }[]
): Promise<SourceBlocks> {
  const blockedUrls: string[] = [];
  const blocks = await Promise.all(
    sources.map(async (s, i) => {
      if (s.type === "url") {
        const { text, blocked } = await fetchPageText(s.content);
        if (blocked) blockedUrls.push(s.content);
        return (
          `【來源 ${i}】類型：網址\n網址：${s.content}\n` +
          `頁面內容：${
            blocked
              ? "（此網址無法擷取內容，可能有機器人防護。請勿虛構景點；若你完全不確定此連結涉及哪些景點，就略過這筆來源）"
              : text
          }`
        );
      }
      return `【來源 ${i}】類型：文字\n內容：${s.content}`;
    })
  );
  return { prompt: blocks.join("\n\n"), blockedUrls };
}
