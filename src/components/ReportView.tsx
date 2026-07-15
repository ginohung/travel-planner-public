"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useReportStore } from "@/stores/reportStore";
import { exportReportPdf } from "@/lib/pdf-export";
import { formatNTD } from "@/lib/pricing";
import { userApiKeyHeaders } from "@/lib/user-api-headers";
import ApiKeySettings from "@/components/ApiKeySettings";
import {
  mapsDayRouteUrl,
  mapsDirUrl,
  mapsDirUrlFromHotel,
  mapsDirUrlFromPoint,
  ticketSearchUrl,
} from "@/lib/maps-links";
import {
  TicketRecommendResponse,
  TicketSuggestion,
  TravelInfo,
  TravelInfoResponse,
} from "@/types/report";

const DAY_START_HOUR = 9;

function formatClock(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.round(minutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatMin(seconds: number): string {
  return `${Math.round(seconds / 60)} 分`;
}

/** Google Maps 搜尋連結（純 URL，不需 API 金鑰） */
function mapsUrl(name: string, location?: { lat: number; lng: number }): string {
  const q = location ? `${name}@${location.lat},${location.lng}` : name;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

// ---- 報告文件的印刷風格（僅用內聯 hex 色，白紙黑字，深色模式下仍是白紙）----
const paper: React.CSSProperties = {
  background: "#ffffff",
  color: "#1a1a1a",
  fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
};
const blockStyle: React.CSSProperties = {
  ...paper,
  padding: "20px 24px",
};
const h2Style: React.CSSProperties = {
  fontSize: 15,
  fontWeight: 700,
  color: "#0c4a6e",
  borderBottom: "2px solid #0369a1",
  paddingBottom: 6,
  marginBottom: 12,
};
const mutedStyle: React.CSSProperties = { color: "#666", fontSize: 11 };
const thStyle: React.CSSProperties = {
  textAlign: "left",
  fontSize: 11,
  color: "#666",
  fontWeight: 600,
  padding: "4px 8px",
  borderBottom: "1px solid #ddd",
};
const tdStyle: React.CSSProperties = {
  fontSize: 12,
  padding: "6px 8px",
  borderBottom: "1px solid #eee",
  verticalAlign: "top",
};
const placeholderStyle: React.CSSProperties = {
  border: "1px dashed #ccc",
  borderRadius: 8,
  padding: 16,
  fontSize: 12,
  color: "#888",
};

export default function ReportView() {
  const [mounted, setMounted] = useState(false);
  const country = useReportStore((s) => s.country);
  const setCountry = useReportStore((s) => s.setCountry);
  const itinerary = useReportStore((s) => s.itinerary);
  const budget = useReportStore((s) => s.budget);
  const userApiKeys = useReportStore((s) => s.userApiKeys);

  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [info, setInfo] = useState<TravelInfo | null>(null);
  const [tickets, setTickets] = useState<TicketSuggestion[] | null>(null);
  const [promptUsed, setPromptUsed] = useState<string | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticketWarnings, setTicketWarnings] = useState<string[]>([]);
  const docRef = useRef<HTMLDivElement>(null);

  // persist store 需等 client hydration 完成再渲染，避免 SSR 不一致
  useEffect(() => setMounted(true), []);

  async function handleGenerate() {
    setError(null);
    setTicketWarnings([]);
    setLoading(true);
    try {
      // 附上行程實際景點，讓票券推薦真正貼合這趟行程，而不是只靠國家名稱猜
      const attractions = Array.from(
        new Set(itinerary?.days.flatMap((d) => d.stops.map((s) => s.attraction.name)) ?? [])
      );
      const [infoRes, ticketRes] = await Promise.all([
        fetch("/api/travel-info", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ country, month }),
        }),
        fetch("/api/tickets", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...userApiKeyHeaders(userApiKeys) },
          body: JSON.stringify({ country, attractions }),
        }),
      ]);
      if (!infoRes.ok || !ticketRes.ok) throw new Error("產生失敗，請稍後再試");
      const infoData: TravelInfoResponse = await infoRes.json();
      const ticketData: TicketRecommendResponse = await ticketRes.json();
      setInfo(infoData.info);
      setTickets(ticketData.suggestions);
      setPromptUsed(ticketData.promptUsed);
      setTicketWarnings(ticketData.warnings ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "產生失敗");
    } finally {
      setLoading(false);
    }
  }

  async function handleExport() {
    if (!docRef.current) return;
    setError(null);
    setExporting(true);
    try {
      const pages = await exportReportPdf(
        docRef.current,
        `旅遊報告-${country}-${new Date().toISOString().slice(0, 10)}.pdf`
      );
      console.log(`PDF 已產生（${pages} 頁）`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "PDF 匯出失敗");
    } finally {
      setExporting(false);
    }
  }

  if (!mounted) return null;

  return (
    <div className="flex flex-col gap-6">
      <ApiKeySettings />
      {/* 控制列 */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/50">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              旅遊國家 / 城市
            </label>
            <input
              className="w-48 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="例如：日本"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              出發月份
            </label>
            <input
              type="number"
              min={1}
              max={12}
              className="w-20 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              value={month}
              onChange={(e) => setMonth(Math.min(12, Math.max(1, Number(e.target.value))))}
            />
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading || !country.trim()}
            className="rounded-lg bg-sky-600 px-5 py-2 text-sm font-semibold text-white shadow hover:bg-sky-500 disabled:cursor-wait disabled:opacity-60"
          >
            {loading ? "AI 產生中…" : "🤖 產生須知與票券推薦"}
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow hover:bg-emerald-500 disabled:cursor-wait disabled:opacity-60"
          >
            {exporting ? "匯出中…" : "📄 匯出 A4 PDF"}
          </button>
        </div>
        {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
        {ticketWarnings.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/50">
            <ul className="list-disc pl-5 text-xs text-amber-700 dark:text-amber-400">
              {ticketWarnings.map((w) => (
                <li key={w} className="break-all">{w}</li>
              ))}
            </ul>
          </div>
        )}
        {promptUsed && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setShowPrompt((v) => !v)}
              className="text-xs text-sky-600 hover:underline dark:text-sky-400"
            >
              {showPrompt ? "▲ 收合" : "▼ 檢視"} AI Prompt 模板（票券推薦）
            </button>
            {showPrompt && (
              <pre className="mt-2 overflow-x-auto rounded-lg bg-zinc-100 p-3 text-xs text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                {promptUsed}
              </pre>
            )}
          </div>
        )}
      </section>

      {/* ===== 報告文件（匯出 PDF 的內容）===== */}
      <div
        ref={docRef}
        style={paper}
        className="overflow-hidden rounded-xl border border-zinc-300 shadow-md dark:border-zinc-700"
      >
        {/* 標題區 */}
        <div className="pdf-block" style={{ ...blockStyle, borderBottom: "3px solid #0369a1" }}>
          <p style={{ fontSize: 11, color: "#0369a1", letterSpacing: 2 }}>TRAVEL REPORT</p>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: "4px 0" }}>
            {country} 旅遊計畫報告
          </h1>
          <p style={mutedStyle}>
            產生日期：{new Date().toLocaleDateString("zh-TW")}
            {budget && ` ・ ${budget.people} 人 ・ ${budget.days} 天 ${budget.nights} 夜`}
          </p>
        </div>

        {/* 一、每日行程表 */}
        <div className="pdf-block" style={blockStyle}>
          <h2 style={h2Style}>一、每日行程表</h2>
          {!itinerary ? (
            <div style={placeholderStyle}>
              尚未產生行程 —— 請先到「行程規劃」頁貼上每日行程並按「AI 分析行程」。
            </div>
          ) : (
            itinerary.days.map((day, dayIdx) => {
              let clock = day.startMinutes ?? DAY_START_HOUR * 60;
              let lunchDone = clock >= 13 * 60;
              let dinnerDone = false;
              const mode = itinerary.optimizedFor;
              const airportLoc = itinerary.flight?.airportLocation;
              // 整日路線的起訖點：第一天優先從機場出發、最後一天優先以機場收尾，
              // 其餘則是當天實際入住/出發的飯店——不只是頭尾景點，才是真正的整日路線
              const isLastDay = dayIdx === itinerary.days.length - 1;
              const leadingPoint = dayIdx === 0 && airportLoc ? airportLoc : day.departureHotel?.location;
              const trailingPoint = isLastDay && airportLoc ? airportLoc : day.hotel?.location;
              const dayRouteUrl = mapsDayRouteUrl(day, mode, leadingPoint, trailingPoint);
              return (
                <div key={day.day} style={{ marginBottom: 14 }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: "#0369a1", margin: "8px 0 4px" }}>
                    Day {day.day}
                  </p>
                  {(day.notes ?? []).map((n) => (
                    <p key={n} style={{ fontSize: 11, color: "#92600a", background: "#fef8e7", borderRadius: 6, padding: "3px 8px", margin: "0 0 4px" }}>
                      {n}
                    </p>
                  ))}
                  {day.departureHotel && (
                    <p style={{ fontSize: 11, color: "#666", margin: "0 0 4px" }}>
                      🚏 今早從「{day.departureHotel.name}」出發
                    </p>
                  )}
                  {day.hotel && (
                    <p style={{ fontSize: 11, color: "#0c4a6e", background: "#f0f9ff", borderRadius: 6, padding: "3px 8px", margin: "0 0 6px" }}>
                      🏨 今晚住宿：
                      <a
                        href={mapsUrl(day.hotel.name, day.hotel.location)}
                        data-map-url={mapsUrl(day.hotel.name, day.hotel.location)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: "#0c4a6e", textDecoration: "underline" }}
                      >
                        {day.hotel.name}
                      </a>
                      {day.hotel.address ? `（${day.hotel.address}）` : ""}
                    </p>
                  )}
                  {day.stops.length === 0 && !day.free && (
                    <p style={{ fontSize: 12, color: "#888", margin: 0 }}>自由活動（航班日或機動日）</p>
                  )}
                  {dayRouteUrl && (
                    <p style={{ margin: "0 0 6px" }}>
                      <a
                        href={dayRouteUrl}
                        data-map-url={dayRouteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: "#0369a1", fontSize: 11, textDecoration: "underline" }}
                      >
                        🗺️ 在 Google Maps 開啟整日路線
                      </a>
                    </p>
                  )}
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr>
                        <th style={{ ...thStyle, width: 60 }}>時間</th>
                        <th style={thStyle}>景點</th>
                        <th style={{ ...thStyle, width: 70 }}>停留</th>
                        <th style={{ ...thStyle, width: 130 }}>交通（自駕 / 大眾）</th>
                        <th style={{ ...thStyle, width: 50 }}>地圖</th>
                      </tr>
                    </thead>
                    <tbody>
                      {day.stops.map((stop, i) => {
                        const leg = stop.travelFromPrev;
                        if (leg) clock += leg.driving.durationSeconds / 60;
                        let meal: { label: string; start: number } | null = null;
                        if (!lunchDone && clock >= 11 * 60 + 30) {
                          meal = { label: "🍜 午餐時間", start: clock };
                          clock += 60;
                          lunchDone = true;
                        } else if (!dinnerDone && clock >= 17 * 60 + 30) {
                          meal = { label: "🍣 晚餐時間", start: clock };
                          clock += 60;
                          dinnerDone = true;
                        }
                        const arrival = clock;
                        clock += stop.stayMinutes;
                        const stopMapsUrl = mapsUrl(stop.attraction.name, stop.attraction.location);
                        const prevAttraction = i > 0 ? day.stops[i - 1].attraction : null;
                        // 第一天第一站優先以機場為起點（行程本來就是入境後直接前往，不會先繞去飯店）；
                        // 只有沒填機場地址時才退而求其次用飯店位置估算
                        let dirUrl: string | null = null;
                        if (prevAttraction) {
                          dirUrl = mapsDirUrl(prevAttraction, stop.attraction, mode);
                        } else if (dayIdx === 0 && airportLoc) {
                          dirUrl = mapsDirUrlFromPoint(airportLoc, stop.attraction, mode);
                        } else if (day.departureHotel) {
                          dirUrl = mapsDirUrlFromHotel(day.departureHotel, stop.attraction, mode);
                        }
                        return (
                          <Fragment key={stop.attraction.id}>
                          {meal && (
                            <tr>
                              <td colSpan={5} style={{ ...tdStyle, color: "#b45309", background: "#fff7ed" }}>
                                {meal.label} {formatClock(meal.start)}–{formatClock(meal.start + 60)}
                              </td>
                            </tr>
                          )}
                          <tr>
                            <td style={{ ...tdStyle, fontWeight: 600, color: "#0369a1" }}>
                              {formatClock(arrival)}
                            </td>
                            <td style={tdStyle}>
                              {i + 1}. {stop.attraction.name}
                              <span style={{ ...mutedStyle, display: "block" }}>
                                {stop.attraction.tags.join("・")}
                              </span>
                            </td>
                            <td style={tdStyle}>{stop.stayMinutes} 分</td>
                            <td style={tdStyle}>
                              {leg
                                ? `🚗 ${formatMin(leg.driving.durationSeconds)} / 🚌 ${formatMin(leg.transit.durationSeconds)}`
                                : "—"}
                              {dirUrl && (
                                <a
                                  href={dirUrl}
                                  data-map-url={dirUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ color: "#0369a1", marginLeft: 6, textDecoration: "underline" }}
                                >
                                  🗺️路線
                                </a>
                              )}
                            </td>
                            <td style={tdStyle}>
                              <a
                                href={stopMapsUrl}
                                data-map-url={stopMapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: "#0369a1", textDecoration: "underline" }}
                              >
                                📍地圖
                              </a>
                            </td>
                          </tr>
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })
          )}
        </div>

        {/* 二、拆帳明細 */}
        <div className="pdf-block" style={blockStyle}>
          <h2 style={h2Style}>二、費用拆帳明細</h2>
          {!budget ? (
            <div style={placeholderStyle}>
              尚未計算費用 —— 請先到「費用計算與拆帳」頁設定，結果會自動帶入。
            </div>
          ) : (
            <>
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 12 }}>
                <thead>
                  <tr>
                    <th style={thStyle}>項目</th>
                    <th style={thStyle}>內容</th>
                    <th style={{ ...thStyle, textAlign: "right", width: 100 }}>金額</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={tdStyle}>✈️ 機票</td>
                    <td style={tdStyle}>{budget.flightDesc}</td>
                    <td style={{ ...tdStyle, textAlign: "right" }}>{formatNTD(budget.flightTotal)}</td>
                  </tr>
                  <tr>
                    <td style={tdStyle}>🏨 住宿</td>
                    <td style={tdStyle}>{budget.hotelDesc}</td>
                    <td style={{ ...tdStyle, textAlign: "right" }}>{formatNTD(budget.hotelTotal)}</td>
                  </tr>
                  <tr>
                    <td style={tdStyle}>🚗 交通</td>
                    <td style={tdStyle}>{budget.transportDesc}</td>
                    <td style={{ ...tdStyle, textAlign: "right" }}>{formatNTD(budget.transportTotal)}</td>
                  </tr>
                  <tr>
                    <td style={{ ...tdStyle, fontWeight: 700 }}>合計</td>
                    <td style={tdStyle}></td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700 }}>
                      {formatNTD(budget.grandTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
              <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                {[
                  ["單人費用", budget.perPerson],
                  ["情侶 / 家庭（2 人）", budget.perCouple],
                  [`全團（${budget.people} 人）`, budget.grandTotal],
                ].map(([label, value]) => (
                  <div
                    key={label as string}
                    style={{
                      flex: 1,
                      border: "1px solid #bae6fd",
                      background: "#f0f9ff",
                      borderRadius: 8,
                      padding: "8px 10px",
                      textAlign: "center",
                    }}
                  >
                    <div style={mutedStyle}>{label}</div>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>{formatNTD(value as number)}</div>
                  </div>
                ))}
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={thStyle}>群組應付</th>
                    <th style={{ ...thStyle, textAlign: "right" }}>金額</th>
                  </tr>
                </thead>
                <tbody>
                  {budget.groups.map((g, i) => (
                    <tr key={i}>
                      <td style={tdStyle}>
                        {g.label || `群組 ${i + 1}`}（{g.memberCount} 人）
                      </td>
                      <td style={{ ...tdStyle, textAlign: "right" }}>
                        {formatNTD(budget.perPerson * g.memberCount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>

        {/* 三、貼心旅遊須知 */}
        <div className="pdf-block" style={blockStyle}>
          <h2 style={h2Style}>三、貼心旅遊須知</h2>
          {!info ? (
            <div style={placeholderStyle}>按上方「產生須知與票券推薦」取得 {country} 的旅遊須知。</div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <p style={{ fontSize: 12, fontWeight: 700, margin: "0 0 4px" }}>💱 貨幣匯率</p>
                <p style={{ fontSize: 12, margin: 0 }}>
                  {info.currency.name}（{info.currency.code}）・1 {info.currency.code} ≈{" "}
                  {info.currency.rateToTWD} TWD
                </p>
                <p style={{ ...mutedStyle, margin: "2px 0 0" }}>{info.currency.note}</p>
              </div>
              <div>
                <p style={{ fontSize: 12, fontWeight: 700, margin: "0 0 4px" }}>
                  🌤️ 預期天氣（{info.weather.month} 月）
                </p>
                <p style={{ fontSize: 12, margin: 0 }}>
                  {info.weather.summary}・氣溫 {info.weather.tempRange}
                </p>
              </div>
              <div>
                <p style={{ fontSize: 12, fontWeight: 700, margin: "0 0 4px" }}>🛂 護照 / 簽證</p>
                <ul style={{ fontSize: 12, margin: 0, paddingLeft: 18 }}>
                  {info.visa.map((v) => (
                    <li key={v}>{v}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p style={{ fontSize: 12, fontWeight: 700, margin: "0 0 4px" }}>👕 建議穿著</p>
                <ul style={{ fontSize: 12, margin: 0, paddingLeft: 18 }}>
                  {info.clothing.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p style={{ fontSize: 12, fontWeight: 700, margin: "0 0 4px" }}>💊 必備藥物</p>
                <ul style={{ fontSize: 12, margin: 0, paddingLeft: 18 }}>
                  {info.checklist.meds.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p style={{ fontSize: 12, fontWeight: 700, margin: "0 0 4px" }}>📋 必備文件</p>
                <ul style={{ fontSize: 12, margin: 0, paddingLeft: 18 }}>
                  {info.checklist.documents.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* 四、票券推薦 */}
        <div className="pdf-block" style={blockStyle}>
          <h2 style={h2Style}>四、行程周邊票券推薦（KKday / Klook / ezTravel 搜尋關鍵字）</h2>
          {!tickets ? (
            <div style={placeholderStyle}>按上方「產生須知與票券推薦」取得建議關鍵字。</div>
          ) : (
            tickets.map((s) => (
              <div key={s.category} style={{ marginBottom: 10 }}>
                <p style={{ fontSize: 12, fontWeight: 700, margin: "0 0 4px" }}>🎫 {s.category}</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {s.keywords.map((k) => {
                    const url = ticketSearchUrl(k);
                    return (
                      <a
                        key={k}
                        href={url}
                        data-map-url={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          fontSize: 11,
                          border: "1px solid #bae6fd",
                          background: "#f0f9ff",
                          color: "#0c4a6e",
                          borderRadius: 999,
                          padding: "2px 10px",
                          textDecoration: "none",
                        }}
                      >
                        🔎 {k}
                      </a>
                    );
                  })}
                </div>
              </div>
            ))
          )}
          <p style={{ ...mutedStyle, marginTop: 12 }}>
            ※ 本報告之價格為模擬試算，實際金額以各平台與航空公司報價為準。
          </p>
        </div>
      </div>

      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        行程表來自
        <Link href="/plan" className="mx-1 text-sky-600 hover:underline dark:text-sky-400">
          行程規劃
        </Link>
        的「AI 分析行程」，拆帳明細來自
        <Link href="/budget" className="mx-1 text-sky-600 hover:underline dark:text-sky-400">
          費用計算
        </Link>
        頁，皆會自動同步到此報告。
      </p>
    </div>
  );
}
