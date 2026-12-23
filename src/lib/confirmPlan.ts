import { derive } from './calc';
import { addDays, weekStart } from './date';
import type { LotRec, Params, PlanEntry, ShipWeek } from '../types';

export const isConfPlan = (p: PlanEntry) => p.id.startsWith('conf-');

/**
 * 출하계획(주간 물류계획)이 확정된 주는 자동계산 대신 확정 두수를 씀.
 * - 확정된 주의 농장별 두수(확정 없으면 계획)를 그 농장 구간에 선입선출로 나눔 (정산 끝난 구간 제외)
 * - 이번 주는 오늘 이후 줄만 (지난 날은 이미 출하실적으로 재고에서 빠짐)
 * - 마지막 확정 주 다음 주부터는 남은 재고로 자동계산을 다시 함
 * 돌려주는 값: 구간 id → 출하 예정 (확정분 + 자동분)
 */
export function plansWithConfirmed(lots: LotRec[], base: Map<string, PlanEntry[]>, stock: Map<string, number>, weeks: Record<string, ShipWeek>, p: Params, now: string) {
  const thisWeek = weekStart(now);
  // 확정한 주 + 이번 주(계획이 있으면 확정 전이라도 이번 주 남은 출하는 계획대로)
  const conf = [...new Set([...Object.values(weeks).filter((w) => w.done && w.week >= thisWeek).map((w) => w.week), ...(weeks[thisWeek]?.rows.length ? [thisWeek] : [])])].sort();
  if (!conf.length) return base;
  const cut = addDays(conf[conf.length - 1], 7); // 이 날부터 다시 자동계산
  const confSet = new Set(conf);

  const left = new Map(stock);
  const extra = new Map<string, PlanEntry[]>(); // 확정분·사이 주 자동분 (가상 출하)
  const add = (id: string, e: PlanEntry) => { extra.set(id, [...(extra.get(id) ?? []), e]); left.set(id, (left.get(id) ?? 0) - e.count); };

  // 확정 안 된 사이 주(예: 이번 주 미확정, 다음 주 확정)는 원래 자동계산을 그대로 씀
  for (const l of lots) for (const e of base.get(l.id) ?? []) {
    if (e.auto && e.date < cut && !confSet.has(weekStart(e.date))) add(l.id, e);
  }
  // 확정 주: 농장별로 선입선출
  const byFarm = new Map<string, LotRec[]>();
  for (const l of [...lots].sort((a, b) => a.inDate.localeCompare(b.inDate) || (a.order ?? 0) - (b.order ?? 0))) {
    if (l.settled || (stock.get(l.id) ?? 0) <= 0) continue;
    byFarm.set(l.farm, [...(byFarm.get(l.farm) ?? []), l]);
  }
  const weekEnd = addDays(thisWeek, 7);
  const doneFarm = new Map<string, number>(); // 이번 주에 이미 실은 두수 (농장별)
  for (const l of lots) for (const sh of l.ships) if (sh.date >= thisWeek && sh.date < weekEnd) doneFarm.set(l.farm, (doneFarm.get(l.farm) ?? 0) + (Number(sh.count) || 0));
  for (const wk of conf) {
    let rows = [...weeks[wk].rows].sort((a, b) => a.date.localeCompare(b.date));
    if (wk === thisWeek) {
      // 계획보다 조금 덜 실은 것(반 차 미만)은 다 실은 것으로 봄
      const rest = (n: number) => (n >= (p.truckSize || 60) / 2 ? n : 0);
      // 이번 주: 농장별 계획 − 이미 실은 두수 = 남은 예정 (오늘 이후 날짜로)
      const by = new Map<string, { n: number; date: string; id: string }>();
      for (const r of rows) {
        const f = r.farm.trim(); const v = by.get(f) ?? { n: 0, date: now, id: r.id };
        v.n += Number(r.conf ?? r.plan) || 0; if (r.date > v.date) v.date = r.date; by.set(f, v);
      }
      rows = [...by.entries()].map(([farm, v]) => ({ ...rows[0], id: v.id, farm, date: v.date, plan: rest(v.n - (doneFarm.get(farm) ?? 0)), conf: null }));
    } else rows = rows.filter((r) => r.date >= now);
    for (const r of rows) {
      let need = Number(r.conf ?? r.plan) || 0;
      for (const l of byFarm.get(r.farm.trim()) ?? []) {
        if (need <= 0) break;
        const take = Math.min(need, left.get(l.id) ?? 0);
        if (take <= 0) continue;
        add(l.id, { id: `conf-${r.id}-${l.id}`, date: r.date, count: take, auto: true, loads: Math.max(1, Math.round(take / (p.truckSize || 60))) });
        need -= take;
      }
    }
  }

  const out = new Map<string, PlanEntry[]>();
  for (const l of lots) {
    const ex = extra.get(l.id) ?? [];
    // 확정분까지 실었다고 보고 마지막 확정 주 다음 주부터 다시 계산
    const virt: LotRec = { ...l, ships: [...l.ships, ...ex.map((e) => ({ id: e.id, date: e.date, type: '내부' as const, count: e.count, memo: '' }))] };
    const after = (left.get(l.id) ?? 0) > 0 ? derive(virt, p, cut).plans.filter((e) => e.auto && e.date >= cut) : [];
    // 이전 기록(지난 날짜, 저장된 계획)은 그대로
    const past = (base.get(l.id) ?? []).filter((e) => !e.auto);
    out.set(l.id, [...past, ...ex, ...after]);
  }
  return out;
}
