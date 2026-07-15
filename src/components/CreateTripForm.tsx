"use client";

import { useEffect, useMemo, useState } from "react";
import { GROUP_TYPE_LABELS, GroupType, TravelerGroup } from "@/types/trip";
import { useReportStore } from "@/stores/reportStore";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PlusIcon, Trash2Icon } from "lucide-react";

let groupSeq = 0;
function newGroup(): TravelerGroup {
  groupSeq += 1;
  // 不能用 Date.now()：初始群組是在 useState 初始化時建立，SSR 跟 client hydrate
  // 各自呼叫一次，時間點不同會讓 id（連帶 Label 的 htmlFor）對不上，造成 hydration mismatch
  return { id: `group-${groupSeq}`, label: "", type: "couple", memberCount: 2 };
}

/** 初始群組固定用這個 id，不透過 newGroup()：eager useState([newGroup()]) 每次 render 都會
 * 呼叫一次、React Strict Mode 在 dev 模式又會多 render 一次，光靠遞增計數器仍會讓
 * server／client 算出的 groupSeq 對不上，唯有固定字面值才能保證 SSR 與 client 一致 */
const INITIAL_GROUP: TravelerGroup = { id: "group-initial", label: "", type: "couple", memberCount: 2 };

/**
 * 建立旅程：只收集會真正被下游頁面用到的基本資訊（國家/天數/夜數/同行群組），
 * 住宿房型與航班時段偏好留到「費用拆帳」頁再選——那邊的選擇才會直接影響金額。
 */
export default function CreateTripForm() {
  const [title, setTitle] = useState("");
  const [country, setCountry] = useState("");
  const [days, setDays] = useState(5);
  const [nights, setNights] = useState(4);
  const [groups, setGroups] = useState<TravelerGroup[]>(() => [INITIAL_GROUP]);
  const [submitted, setSubmitted] = useState(false);

  // 其他頁面（行程規劃／費用拆帳）都可能已經改過國家/天數/群組，回來這頁時要
  // 反映最新值，不然「前後資料串連」只有這頁送出時是單向的——只寫進 store、
  // 從來不讀出來，回頭看這頁永遠是空的或舊的
  useEffect(() => {
    function seed() {
      const stored = useReportStore.getState();
      if (stored.country) setCountry(stored.country);
      if (stored.days > 0) setDays(stored.days);
      if (stored.nights > 0) setNights(stored.nights);
      if (stored.tripGroups.length > 0) setGroups(stored.tripGroups.map((g) => ({ ...g })));
    }
    if (useReportStore.persist.hasHydrated()) {
      seed();
    } else {
      return useReportStore.persist.onFinishHydration(seed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalPeople = useMemo(
    () => groups.reduce((sum, g) => sum + (g.memberCount || 0), 0),
    [groups]
  );

  function updateGroup(id: string, patch: Partial<TravelerGroup>) {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    useReportStore.getState().setTripBasics({ country, days, nights, groups });
    setSubmitted(true);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">🌏 旅遊基本資訊</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="trip-title">旅程名稱</Label>
              <Input
                id="trip-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：2026 沖繩家族旅行"
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="trip-country">目的地國家</Label>
              <Input
                id="trip-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="例如：日本"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="trip-days">天數（天）</Label>
                <Input
                  id="trip-days"
                  type="number"
                  min={1}
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="trip-nights">夜數（夜）</Label>
                <Input
                  id="trip-nights"
                  type="number"
                  min={0}
                  value={nights}
                  onChange={(e) => setNights(Number(e.target.value))}
                  required
                />
              </div>
            </div>
          </div>

          {/* 同行群組 */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label>同行群組（費用拆分單位）</Label>
              <span className="text-sm text-muted-foreground">
                總人數：<strong className="text-primary">{totalPeople}</strong> 人
              </span>
            </div>
            <div className="flex flex-col gap-3">
              {groups.map((g, i) => (
                <div
                  key={g.id}
                  className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-muted/40 p-3"
                >
                  <div className="min-w-40 flex-1">
                    <Label htmlFor={`group-label-${g.id}`} className="mb-1.5">
                      群組名稱
                    </Label>
                    <Input
                      id={`group-label-${g.id}`}
                      value={g.label}
                      onChange={(e) => updateGroup(g.id, { label: e.target.value })}
                      placeholder={`例如：群組 ${i + 1}（小明夫妻）`}
                      required
                    />
                  </div>
                  <div className="w-32">
                    <Label className="mb-1.5">類型</Label>
                    <Select
                      value={g.type}
                      onValueChange={(v) => updateGroup(g.id, { type: v as GroupType })}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>
                          {(v: GroupType) => GROUP_TYPE_LABELS[v] ?? v}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(GROUP_TYPE_LABELS) as GroupType[]).map((t) => (
                          <SelectItem key={t} value={t}>
                            {GROUP_TYPE_LABELS[t]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="w-24">
                    <Label htmlFor={`group-count-${g.id}`} className="mb-1.5">
                      人數
                    </Label>
                    <Input
                      id={`group-count-${g.id}`}
                      type="number"
                      min={1}
                      value={g.memberCount}
                      onChange={(e) => updateGroup(g.id, { memberCount: Number(e.target.value) })}
                      required
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setGroups((prev) => prev.filter((x) => x.id !== g.id))}
                    disabled={groups.length === 1}
                    aria-label="移除群組"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setGroups((prev) => [...prev, newGroup()])}
              className="mt-3"
            >
              <PlusIcon /> 新增群組
            </Button>
          </div>
        </CardContent>
      </Card>

      <Button type="submit" size="lg" className="self-start px-6">
        建立旅程
      </Button>

      {submitted && (
        <Card className="border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950">
          <CardContent>
            <CardDescription className="font-semibold text-emerald-700 dark:text-emerald-300">
              ✅ 旅程資料已建立，國家/天數/同行群組已帶入「行程規劃」與「費用拆帳」頁
            </CardDescription>
          </CardContent>
        </Card>
      )}
    </form>
  );
}
