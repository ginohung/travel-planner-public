import { UserApiKeys } from "@/stores/reportStore";

/** 把訪客自帶的金鑰轉成請求標頭；沒填的欄位不會加進去 */
export function userApiKeyHeaders(keys: UserApiKeys): Record<string, string> {
  const headers: Record<string, string> = {};
  if (keys.gemini) headers["x-user-gemini-key"] = keys.gemini;
  if (keys.openrouter) headers["x-user-openrouter-key"] = keys.openrouter;
  return headers;
}
