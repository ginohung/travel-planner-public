import { create } from "zustand";
import { persist } from "zustand/middleware";
import { Itinerary } from "@/types/itinerary";
import { BudgetSummary } from "@/types/report";
import { TravelerGroup } from "@/types/trip";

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
  itinerary: Itinerary | null;
  budget: BudgetSummary | null;
  setCountry: (country: string) => void;
  /** 建立旅程頁送出時呼叫，一次寫入基本資訊 */
  setTripBasics: (basics: {
    country: string;
    days: number;
    nights: number;
    groups: TravelerGroup[];
  }) => void;
  setItinerary: (itinerary: Itinerary) => void;
  setBudget: (budget: BudgetSummary) => void;
}

export const useReportStore = create<ReportState>()(
  persist(
    (set) => ({
      country: "日本",
      days: 5,
      nights: 4,
      tripGroups: [],
      itinerary: null,
      budget: null,
      setCountry: (country) => set({ country }),
      setTripBasics: ({ country, days, nights, groups }) =>
        set({ country, days, nights, tripGroups: groups }),
      setItinerary: (itinerary) => set({ itinerary }),
      setBudget: (budget) => set({ budget }),
    }),
    { name: "travel-report" }
  )
);
