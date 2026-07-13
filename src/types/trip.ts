/**
 * 旅計畫 — 核心資料結構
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

// ---------- UI 顯示用中文標籤 ----------

export const GROUP_TYPE_LABELS: Record<GroupType, string> = {
  couple: "夫妻",
  family: "家人",
  friends: "朋友",
  solo: "個人",
};
