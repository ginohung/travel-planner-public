# AI 旅遊計畫與投票分析系統

多人出遊的行程規劃、費用拆帳與 PDF 報告工具。
Next.js 16（App Router）＋ TypeScript ＋ Tailwind CSS v4 ＋ Zustand。

## 如何啟動

```bash
cd travel-planner
npm install
npm run dev        # http://localhost:3000
```

**不需要任何 API 金鑰就能完整使用**——所有外部服務（AI 景點擷取、路線計算、
票券推薦、旅遊須知）都有內建模擬（Mock）實作，適合開發與展示。

## 使用流程（四個頁面）

| 頁面 | 做什麼 |
|---|---|
| `/`（建立旅程） | 填國家、天數、同行群組（夫妻/家人標記）、各群組住宿需求與航班時段拉霸；送出後國家/天數/群組會帶入下面兩頁 |
| `/plan`（行程規劃） | 依每天貼上行程文字（或網址）→ AI 擷取景點 → 自動分析距離、交通方式、來回航班與住宿／午晚餐時間 → 產生後可用 ▲▼／搬到其他天／移除 手動調整（含 Google Maps 連結） |
| `/budget`（費用拆帳） | 機票時段計價（可自行輸入實際票價）、住宿方案比較（可自訂飯店與房價）、大眾運輸 vs 自駕、拆成單人/2人/全團與各群組應付 |
| `/report`（旅行報告） | 彙整行程表＋拆帳＋旅遊須知＋票券推薦，一鍵匯出 A4 PDF |

行程與拆帳結果會自動同步到報告頁（localStorage 持久化）。

## 需要加 API 嗎？

**Google Maps 連結（每站地圖、路線導航）是純網址，永遠不用金鑰。**
以下是「模擬 → 真實」的升級點，全部藏在介面後面，換掉一行即可：

| 功能 | 目前 | 升級方式 |
|---|---|---|
| 交通距離/時間 | **OSRM 免費開源路線 API**（真實道路駕車時間，不需金鑰；失敗自動退回直線推估） | 想要真實大眾運輸時刻再設 `GOOGLE_MAPS_API_KEY`（Distance Matrix + Directions API，需綁帳單），程式自動切換，見 `src/lib/maps.ts` |
| 景點擷取 | **內建景點池（沖繩/福岡）→ 設金鑰後改用 AI 真正讀取網址／文字** | 優先 `GEMINI_API_KEY`（Google Gemini，**免費、取得金鑰不需信用卡**：https://aistudio.google.com/ ），其次 `ANTHROPIC_API_KEY`（Claude）。程式依金鑰自動切換（`src/lib/extractor.ts`） |
| AI 排程 | 最近鄰演算法 | `src/lib/scheduler.ts` 的 `buildSchedulingPrompt()` 已備好 Prompt，接 Claude API 即可 |
| 票券推薦 | 內建關鍵字庫 | `src/lib/travel-report.ts` 的 `buildTicketPrompt()` 已備好 Prompt |
| 匯率/天氣 | 內建靜態資料 | 換接台銀匯率、氣象 API |
| 機票/房價 | 時段模擬價 | 不用 API——費用頁可直接手動輸入自己查到的實際價格 |

```bash
# .env.local（皆為選用；不設就用免費 mock）
GEMINI_API_KEY=你的金鑰        # 景點擷取用 Google Gemini（免費、免信用卡）— 推薦
ANTHROPIC_API_KEY=你的金鑰     # 景點擷取備援：改用 Claude（需付費積分）
GOOGLE_MAPS_API_KEY=你的金鑰   # 交通時間改用 Google Maps 真實大眾運輸時刻
```

## 注意事項

- 專案若放在 Google Drive 同步資料夾，dev server 的檔案監聽可能失效
  （改了檔案畫面沒更新）。解法：刪掉 `.next` 資料夾重啟，或把專案移到本機路徑。
- 所有金額為新台幣模擬價，實際以各平台報價為準。
