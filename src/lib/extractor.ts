import { ReferenceSource } from "@/types/attraction";
import { AttractionExtractor, ExtractResult, MockAttractionExtractor } from "@/lib/attraction-extractor";
import { ClaudeAttractionExtractor } from "@/lib/claude-attraction-extractor";
import { GeminiAttractionExtractor } from "@/lib/gemini-attraction-extractor";
import { OpenRouterAttractionExtractor } from "@/lib/openrouter-attraction-extractor";

/**
 * 依金鑰組出實際可用的景點擷取供應商鏈（依序）：
 * 1. GEMINI_API_KEY     → Google Gemini（免費，取得金鑰不需信用卡）
 * 2. OPENROUTER_API_KEY → OpenRouter 免費模型（Gemini 額度打滿時的第二道免費防線）
 * 3. ANTHROPIC_API_KEY  → Claude（付費）
 *
 * 跟舊版「只挑一個」不同：ChainedAttractionExtractor 會在「這個供應商真的失敗」
 * 時（例如 429 額度限制）改試鏈上的下一個，而不是直接整批退回模擬擷取——
 * 這樣單一供應商臨時卡住也不會讓使用者整趟都拿不到真正的 AI 分析結果。
 */
function configuredExtractors(): AttractionExtractor[] {
  const chain: AttractionExtractor[] = [];
  if (process.env.GEMINI_API_KEY) {
    chain.push(new GeminiAttractionExtractor(process.env.GEMINI_API_KEY));
  }
  if (process.env.OPENROUTER_API_KEY) {
    chain.push(new OpenRouterAttractionExtractor(process.env.OPENROUTER_API_KEY));
  }
  if (process.env.ANTHROPIC_API_KEY) {
    chain.push(new ClaudeAttractionExtractor());
  }
  return chain;
}

class ChainedAttractionExtractor implements AttractionExtractor {
  private fallback = new MockAttractionExtractor();

  constructor(private providers: AttractionExtractor[]) {}

  async extract(sources: ReferenceSource[]): Promise<ExtractResult> {
    let last: ExtractResult | null = null;
    for (const provider of this.providers) {
      const result = await provider.extract(sources);
      if (!result.usedFallback) return result;
      last = result; // 記住最後一個供應商的退回結果（含最貼切的警告訊息），全部試完都失敗時用它
    }
    return last ?? this.fallback.extract(sources);
  }
}

const providers = configuredExtractors();
export const attractionExtractor: AttractionExtractor =
  providers.length > 0 ? new ChainedAttractionExtractor(providers) : new MockAttractionExtractor();
