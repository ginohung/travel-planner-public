# 旅計畫（公開版）

多人出遊的行程規劃、費用拆帳與 PDF 報告工具。
Next.js 16（App Router）＋ TypeScript ＋ Tailwind CSS v4 ＋ Zustand。

這是 [travel-planner](https://github.com/ginohung/travel-planner)（自用版）的公開分支，差異只有一個：
**訪客可以自帶 AI API Key（BYOK），不會吃到這個網站主人的額度。**兩邊程式碼其餘部分同步演進。

## 如何啟動

```bash
cd travel-planner-public
npm install
npm run dev        # http://localhost:3000
```

**不需要任何 API 金鑰就能完整使用**——所有外部服務（AI 景點擷取、路線計算、
票券推薦、旅遊須知）都有內建模擬（Mock）實作，適合開發與展示。

## 使用流程（四個頁面）

| 頁面 | 做什麼 |
|---|---|
| `/`（建立旅程） | 填旅程名稱、目的地國家、天數/夜數、同行群組（費用拆分單位）；送出後國家/天數/群組會帶入下面兩頁 |
| `/plan`（行程規劃） | 依每天貼上行程文字（或網址）→ AI 擷取景點 → 自動分析距離、交通方式、來回航班與住宿／午晚餐時間 → 產生後可用 ▲▼／搬到其他天／移除 手動調整（含 Google Maps 地圖/路線連結、Leaflet 行程地圖） |
| `/budget`（費用拆帳） | 機票時段計價（可自行輸入實際票價）、住宿方案比較（可自訂飯店與房價）、大眾運輸 vs 自駕、拆成單人/2人/全團與各群組應付 |
| `/report`（旅行報告） | 彙整行程表＋拆帳＋旅遊須知＋票券推薦，一鍵匯出 A4 PDF |

行程與拆帳結果會自動同步到報告頁（localStorage 持久化）。

## 訪客自帶 API Key（BYOK）

`/plan` 與 `/report` 頁面上方都有「🔑 使用自己的 AI API Key（選填）」面板，
訪客可以貼上自己的 Gemini／OpenRouter 金鑰：

- 金鑰只存在訪客自己瀏覽器的 localStorage。
- 送出分析請求時，金鑰會透過 `x-user-gemini-key` / `x-user-openrouter-key`
  標頭帶給這個網站的 API route，**當次請求用完即丟，伺服器不記錄、不落地儲存**
  （見 `src/lib/user-api-headers.ts`、`src/app/api/attractions/route.ts`、
  `src/app/api/tickets/route.ts`）。
- 訪客帶的金鑰優先於伺服器自己的環境變數（見 `src/lib/extractor.ts`、
  `src/lib/ticket-selector.ts` 的 `getAttractionExtractor()` / `getTicketRecommender()`）。
- 沒帶金鑰時退回內建的模擬資料，不會是錯誤畫面。

**給網站主人的建議：這個公開部署的 Vercel 環境變數建議不要設定
`GEMINI_API_KEY` / `OPENROUTER_API_KEY`**，讓「沒帶金鑰的訪客」直接退回模擬資料，
而不是意外用掉你自己的額度。自用版（travel-planner）才設定你自己的金鑰。

## 需要加 API 嗎？

**Google Maps 連結（每站地圖、路線導航）是純網址，永遠不用金鑰。**
以下是「模擬 → 真實」的升級點，全部藏在介面後面：

| 功能 | 目前 | 升級方式 |
|---|---|---|
| 交通距離/時間 | **OSRM 免費開源路線 API**（真實道路駕車時間，不需金鑰；失敗自動退回直線推估） | 想要真實大眾運輸時刻再設 `GOOGLE_MAPS_API_KEY`（Distance Matrix + Directions API，需綁帳單），程式自動切換，見 `src/lib/maps.ts` |
| 地址定位 | **OpenStreetMap Nominatim**（免金鑰，多層放寬策略處理日式地址），見 `src/lib/geocode.ts` | — |
| 景點擷取 / 票券推薦 | **內建題庫模擬 → 有金鑰後改用 AI 真正分析** | 依序：Gemini（`GEMINI_API_KEY`，免費免信用卡）→ OpenRouter（`OPENROUTER_API_KEY`，免費模型，Gemini 額度打滿時的備援）→ Claude（`ANTHROPIC_API_KEY`，只有景點擷取支援，付費）。任何一個失敗會自動試鏈上下一個，見 `src/lib/extractor.ts`、`src/lib/ticket-selector.ts` |
| 匯率/天氣 | 內建靜態資料（依國家，日本額外有北海道專屬氣候資料） | 換接台銀匯率、氣象 API，見 `src/lib/travel-report.ts` |
| 機票/房價 | 時段模擬價 | 不用 API——費用頁可直接手動輸入自己查到的實際價格 |

```bash
# .env.local（皆為選用；不設就用免費 mock，本機開發測試用）
GEMINI_API_KEY=你的金鑰        # 優先：Google Gemini（免費、免信用卡）
OPENROUTER_API_KEY=你的金鑰    # 備援：Gemini 額度打滿時自動接手，免費模型
ANTHROPIC_API_KEY=你的金鑰     # 景點擷取最後備援：Claude（需付費積分）
GOOGLE_MAPS_API_KEY=你的金鑰   # 交通時間改用 Google Maps 真實大眾運輸時刻
```

正式部署（Vercel）時這個公開版本建議留白，讓訪客自帶金鑰或使用模擬資料（見上一節）。

## 網站累計數據（瀏覽／讚／分享）

全站共用一份「👀 瀏覽次數・🤍 讚・🔗 分享」小工具（`src/components/SiteStats.tsx`，放在 root layout，
所有頁面共用），數字存在 Upstash Redis，跨 serverless 執行環境真正持久累加：

1. 到 [upstash.com](https://upstash.com/) 免費註冊（不需信用卡），建一個 Redis database。
2. 到該 database 的「REST API」分頁，複製 `UPSTASH_REDIS_REST_URL` 跟 `UPSTASH_REDIS_REST_TOKEN`。
3. 設進 Vercel 專案的環境變數（Production），或本機 `.env.local`。

```bash
UPSTASH_REDIS_REST_URL=你的網址
UPSTASH_REDIS_REST_TOKEN=你的 token
```

沒設定的話，瀏覽/讚/分享三個數字固定顯示 0，不影響網站其他功能（見 `src/lib/stats-store.ts`
的 `statsConfigured` 判斷）。「讚」用瀏覽器 localStorage 記是否按過，同一台瀏覽器只算一次；
分享按鈕在支援 Web Share API 的裝置（多為手機）會跳出系統分享選單，桌機則複製連結到剪貼簿。

## 注意事項

- 專案若放在 Google Drive 同步資料夾，dev server 的檔案監聽可能失效
  （改了檔案畫面沒更新）。解法：刪掉 `.next` 資料夾重啟，或把專案移到本機路徑。
- 所有金額為新台幣模擬價，實際以各平台報價為準。
