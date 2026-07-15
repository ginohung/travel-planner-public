import { ReferenceSource } from "@/types/attraction";
import { AttractionExtractor, ExtractResult, MockAttractionExtractor } from "@/lib/attraction-extractor";
import { ClaudeAttractionExtractor } from "@/lib/claude-attraction-extractor";
import { GeminiAttractionExtractor } from "@/lib/gemini-attraction-extractor";
import { OpenRouterAttractionExtractor } from "@/lib/openrouter-attraction-extractor";

/** 訪客自帶的金鑰（BYOK）：有填的話優先於伺服器自己設定的環境變數 */
export interface UserApiKeys {
  gemini?: string;
  openrouter?: string;
}

/**
 * 依金鑰組出實際可用的景點擷取供應商鏈（依序）：
 * 1. Gemini     → 訪客自帶的金鑰優先，沒帶才用伺服器的 GEMINI_API_KEY（免費，取得金鑰不需信用卡）
 * 2. OpenRouter → 訪客自帶的金鑰優先，沒帶才用伺服器的 OPENROUTER_API_KEY（免費模型）
 * 3. Claude     → 只有伺服器設定 ANTHROPIC_API_KEY 才會用（付費，不開放訪客自帶）
 *
 * 每次請求都重新組鏈（不是模組載入時就固定死），讓不同訪客帶的金鑰各自獨立生效，
 * 也不會把任何一方的金鑰快取在記憶體裡跨請求共用。
 *
 * ChainedAttractionExtractor 會在「這個供應商真的失敗」時（例如 429 額度限制）
 * 改試鏈上的下一個，而不是直接整批退回模擬擷取。
 */
function configuredExtractors(userKeys?: UserApiKeys): AttractionExtractor[] {
  const chain: AttractionExtractor[] = [];
  const geminiKey = userKeys?.gemini || process.env.GEMINI_API_KEY;
  if (geminiKey) chain.push(new GeminiAttractionExtractor(geminiKey));
  const openrouterKey = userKeys?.openrouter || process.env.OPENROUTER_API_KEY;
  if (openrouterKey) chain.push(new OpenRouterAttractionExtractor(openrouterKey));
  if (process.env.ANTHROPIC_API_KEY) chain.push(new ClaudeAttractionExtractor());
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

export function getAttractionExtractor(userKeys?: UserApiKeys): AttractionExtractor {
  const providers = configuredExtractors(userKeys);
  return providers.length > 0 ? new ChainedAttractionExtractor(providers) : new MockAttractionExtractor();
}
