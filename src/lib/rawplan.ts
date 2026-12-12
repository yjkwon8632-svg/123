import type { LotRec, Params } from '../types';
import { derive } from './calc';
import { addDays } from './date';
import { addMonths, planWeeks } from './week';

export type PlanCol = ReturnType<typeof planWeeks>[number];

/** start 달부터 count 달치 주 칸 */
export const planMonths = (start: string, count = 3) =>
  Array.from({ length: count }, (_, i) => {
    const ym = addMonths(start, i);
    return { ym, month: Number(ym.slice(5)), cols: planWeeks(ym) };
  });

/**
 * 사육현황으로 계산한 원료돈(농가별 주 두수).
 * - 오늘까지: 사육현황에 기록된 출하(내부·외부) 실적
 * - 오늘 이후: 사육현황 자동 출하 예정
 * - 달이 걸친 주는 날짜가 속한 달로 나눔
 * 결과: farm → `${ym}|${sun}` → 두수, 그리고 농가별 현재고
 */
export function calcRaw(lots: LotRec[], params: Params, now: string) {
  const cells = new Map<string, Map<string, number>>();
  const stock = new Map<string, number>();
  const order: string[] = [];
  const add = (farm: string, date: string, n: number) => {
    if (!n) return;
    const d = new Date(date + 'T00:00:00');
    const sun = addDays(date, -d.getDay());
    const key = `${date.slice(0, 7)}|${sun}`;
    const row = cells.get(farm) ?? new Map<string, number>();
    row.set(key, (row.get(key) || 0) + n);
    cells.set(farm, row);
  };
  for (const l of lots) {
    if (!l.farm) continue;
    const x = derive(l, params, now);
    if (!order.includes(l.farm) && (x.stock > 0 || l.ships.some((s) => s.date >= addDays(now, -60)))) order.push(l.farm);
    stock.set(l.farm, (stock.get(l.farm) || 0) + Math.max(0, x.stock));
    for (const s of l.ships) if ((s.type === '내부' || s.type === '외부') && s.date && s.date <= now) add(l.farm, s.date, s.count);
    for (const p of x.plans) if (p.auto && p.date >= now) add(l.farm, p.date, p.count);
  }
  return { cells, stock, order };
}
