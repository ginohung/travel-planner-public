import { create } from "zustand";
import { persist } from "zustand/middleware";
import { HotelStay, Itinerary } from "@/types/itinerary";
import { BudgetSummary } from "@/types/report";
import { TravelerGroup } from "@/types/trip";

/** 行程規劃頁尚未送出分析前的表單草稿，F5 後要能原樣復原 */
export interface PlannerDraft {
  /** 這趟有沒有搭飛機（國內旅遊常常沒有，離島才可能需要） */
  hasFlight: boolean;
  dayDrafts: { day: number; content: string; free: boolean }[];
  arrivalTime: string;
  departureTime: string;
  airportAddress: string;
  hotelStays: HotelStay[];
  mode: string;
  dayModes: Record<number, string>;
}

/** 費用拆帳頁的表單草稿（機票時段、住宿方案、交通方式等選擇），F5 後要能原樣復原 */
export interface BudgetDraft {
  groups: TravelerGroup[];
  days: number;
  nights: number;
  /** 這趟有沒有搭飛機（國內旅遊常常沒有，離島才可能需要） */
  hasFlight: boolean;
  outboundHour: number;
  returnHour: number;
  customFlight: string;
  hotelPlanId: string;
  customHotel: { name: string; pricePerNight: number; rooms: number };
  transportMode: string;
  /** 自訂交通：全團總金額（例如高鐵/客運/包車，不套用大眾運輸或自駕的公式） */
  customTransport: { name: string; total: string };
}

/** 訪客自帶的 AI API 金鑰（BYOK）：只存在這台瀏覽器，送出請求時才會經伺服器轉發，不落地儲存 */
export interface UserApiKeys {
  gemini: string;
  openrouter: string;
}

/**
 * 旅行報告資料：由「建立旅程」「行程規劃」與「費用拆帳」頁寫入，
 * 報告頁讀取。以 localStorage 持久化，換頁不會消失。
 */
interface ReportState {
  country: string;
  /** 建立旅程頁填寫的天數／夜數／同行群組，供行程規劃頁與費用頁帶入預設值 */
  days: number;
  nights: number;
  tripGroups: TravelerGroup[];
  /** 行程規劃頁的表單草稿（分析前的每日文字、航班、住宿等輸入） */
  plannerDraft: PlannerDraft | null;
  /** 費用拆帳頁的表單草稿（機票時段、住宿方案、交通方式等選擇） */
  budgetDraft: BudgetDraft | null;
  itinerary: Itinerary | null;
  budget: BudgetSummary | null;
  userApiKeys: UserApiKeys;
  setCountry: (country: string) => void;
  /** 建立旅程頁送出時呼叫，一次寫入基本資訊 */
  setTripBasics: (basics: {
    country: string;
    days: number;
    nights: number;
    groups: TravelerGroup[];
  }) => void;
  setPlannerDraft: (draft: PlannerDraft) => void;
  setBudgetDraft: (draft: BudgetDraft) => void;
  setItinerary: (itinerary: Itinerary) => void;
  setBudget: (budget: BudgetSummary) => void;
  setUserApiKeys: (keys: Partial<UserApiKeys>) => void;
}

export const useReportStore = create<ReportState>()(
  persist(
    (set) => ({
      country: "日本",
      days: 5,
      nights: 4,
      tripGroups: [],
      plannerDraft: null,
      budgetDraft: null,
      itinerary: null,
      budget: null,
      userApiKeys: { gemini: "", openrouter: "" },
      setCountry: (country) => set({ country }),
      setTripBasics: ({ country, days, nights, groups }) =>
        set({ country, days, nights, tripGroups: groups }),
      setPlannerDraft: (draft) => set({ plannerDraft: draft }),
      setBudgetDraft: (draft) => set({ budgetDraft: draft }),
      setItinerary: (itinerary) => set({ itinerary }),
      setBudget: (budget) => set({ budget }),
      setUserApiKeys: (keys) =>
        set((s) => ({ userApiKeys: { ...s.userApiKeys, ...keys } })),
    }),
    { name: "travel-report" }
  )
);
