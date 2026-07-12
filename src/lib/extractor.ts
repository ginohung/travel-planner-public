import { AttractionExtractor, MockAttractionExtractor } from "@/lib/attraction-extractor";
import { ClaudeAttractionExtractor } from "@/lib/claude-attraction-extractor";
import { GeminiAttractionExtractor } from "@/lib/gemini-attraction-extractor";

/**
 * 目前使用的景點擷取實作，依金鑰自動選擇（優先順序）：
 * 1. GEMINI_API_KEY  → 用 Google Gemini（免費，取得金鑰不需信用卡）真正讀取網址／文字
 * 2. ANTHROPIC_API_KEY → 用 Claude 真正讀取網址／文字
 * 3. 都沒有 → 內建題庫的模擬擷取（開發／展示用，不需金鑰）
 */
function selectExtractor(): AttractionExtractor {
  if (process.env.GEMINI_API_KEY) {
    return new GeminiAttractionExtractor(process.env.GEMINI_API_KEY);
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return new ClaudeAttractionExtractor();
  }
  return new MockAttractionExtractor();
}

export const attractionExtractor: AttractionExtractor = selectExtractor();
