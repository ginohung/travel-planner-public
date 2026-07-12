/**
 * AI 旅遊計畫與投票分析系統 — 核心資料結構
 *
 * 設計原則：住宿與航班偏好都「依群組」記錄，
 * 之後才能依群組拆分住宿費與機票費。
 */

// ---------- 旅遊基本資訊 ----------

/** 同行群組類型：夫妻 / 家人 / 朋友 / 個人 */
export type GroupType = "couple" | "family" | "friends" | "solo";

/** 同行群組（例如「小明夫妻」「爸媽一家」）— 費用拆分的最小單位 */
export interface TravelerGroup {
  id: string;
  /** 群組顯示名稱，例如「小明夫妻」 */
  label: string;
  type: GroupType;
  /** 此群組人數 */
  memberCount: number;
}

/** 旅遊基本資訊 */
export interface TripBasicInfo {
  /** 目的地國家 */
  country: string;
  /** 天數（幾天） */
  days: number;
  /** 夜數（幾夜） */
  nights: number;
  /** 總人數（由各群組人數加總） */
  totalPeople: number;
  /** 同行群組標記（夫妻 / 家人等） */
  groups: TravelerGroup[];
}

// ---------- 住宿需求（依群組） ----------

/** 床位組合：大床 / 單人床各幾張，可自由搭配 */
export interface BedConfig {
  /** 大床（雙人床）數 */
  doubleBeds: number;
  /** 單人床數 */
  singleBeds: number;
}

/**
 * 單一群組的住宿需求。
 * 例：4 位家人 → 1 房、2 大床；3 人 → 1 房、1 大床 + 1 單人床。
 */
export interface GroupAccommodation {
  /** 對應 TravelerGroup.id */
  groupId: string;
  /** 房間數 */
  roomCount: number;
  /** 床位組合 */
  beds: BedConfig;
}

/** 床位可睡人數（大床算 2 人、單人床算 1 人） */
export function bedCapacity(beds: BedConfig): number {
  return beds.doubleBeds * 2 + beds.singleBeds;
}

// ---------- 航班偏好（依群組，時段區間） ----------

/** 時段區間（24 小時制，整點），例如 06:00–11:00 → { startHour: 6, endHour: 11 } */
export interface TimeRange {
  startHour: number;
  endHour: number;
}

/**
 * 單一群組的航班時段偏好。
 * 用「去程出發時段」+「回程出發時段」兩個拉霸表達，
 * 之後可依此區間搜尋符合的航空公司與航班。
 */
export interface GroupFlightPreference {
  /** 對應 TravelerGroup.id */
  groupId: string;
  /** 去程可接受的出發時段 */
  outbound: TimeRange;
  /** 回程可接受的出發時段 */
  inbound: TimeRange;
}

/** 常用組合快捷鍵：早去晚回 / 午去午回 / 晚去早回 */
export type FlightPresetKey =
  | "early-out-late-back"
  | "noon-out-noon-back"
  | "late-out-early-back";

export const FLIGHT_PRESETS: Record<
  FlightPresetKey,
  { label: string; outbound: TimeRange; inbound: TimeRange }
> = {
  "early-out-late-back": {
    label: "早去晚回",
    outbound: { startHour: 6, endHour: 11 },
    inbound: { startHour: 16, endHour: 22 },
  },
  "noon-out-noon-back": {
    label: "午去午回",
    outbound: { startHour: 11, endHour: 16 },
    inbound: { startHour: 11, endHour: 16 },
  },
  "late-out-early-back": {
    label: "晚去早回",
    outbound: { startHour: 16, endHour: 23 },
    inbound: { startHour: 6, endHour: 11 },
  },
};

// ---------- 旅程 ----------

/** 一趟完整的旅程計畫 */
export interface Trip {
  id: string;
  /** 旅程名稱，例如「2026 沖繩家族旅行」 */
  title: string;
  basicInfo: TripBasicInfo;
  /** 各群組的住宿需求（與 basicInfo.groups 以 groupId 對應） */
  accommodations: GroupAccommodation[];
  /** 各群組的航班時段偏好（與 basicInfo.groups 以 groupId 對應） */
  flightPreferences: GroupFlightPreference[];
  /** ISO 8601 建立時間 */
  createdAt: string;
}

/** 建立旅程表單送出時的資料（尚未有 id / createdAt） */
export type CreateTripInput = Omit<Trip, "id" | "createdAt">;

// ---------- UI 顯示用中文標籤 ----------

export const GROUP_TYPE_LABELS: Record<GroupType, string> = {
  couple: "夫妻",
  family: "家人",
  friends: "朋友",
  solo: "個人",
};

/** 將整點格式化為 HH:00 */
export function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}
