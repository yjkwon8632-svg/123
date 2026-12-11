import { DEFAULT_PARAMS, type LotRec, type Params, type PlanEntry } from '../types';
import { addDays, diffDays, weekStart } from './date';

/**
 * 출하계획 자동 배정
 *
 * - 첫출하(114kg 도달 예상일)가 속한 주가 출하 1주차, 1주차 + 비율 칸 수(기본 5) = 총 6주에 걸쳐 출하
 * - 1주차: 현재고의 10%. 1차(60두)의 절반인 30두 미만이면 한 주 미룸, 90두 이상이면 2차
 * - 2~6주차: 남은 두수를 2:3:4:4:2 로 나눔 (1,000두 전입·육성율 96% 기준 60·120·180·240·240·120 과 같은 모양)
 * - 막탕(마지막 주)은 2차(120두) 이내. 넘치는 두수는 앞 주로 옮김
 * - 30두 미만인 주는 다음 주로 합침 (막탕 제외)
 * - 이미 출하가 시작된 로트는 첫 실출하일을 1주차로 보고, 남은 주에 현재고를 다시 나눔
 */
export function autoPlan(lot: LotRec, d: { stock: number; expected: number; firstShip: string }, p: Params, now: string): PlanEntry[] {
  const total = Math.round(Math.min(d.expected, d.stock));
  if (total <= 0) return [];
  const truck = p.truckSize > 0 ? p.truckSize : DEFAULT_PARAMS.truckSize;
  const curve = p.curve?.length ? p.curve : DEFAULT_PARAMS.curve;
  const cap = Math.max(1, p.lastLoads || DEFAULT_PARAMS.lastLoads) * truck;
  const half = truck / 2;
  const slots = curve.length + 1; // 기본 6주

  const shipped = lot.ships.filter((s) => s.count > 0 && s.date).map((s) => s.date).sort();
  const amt = new Map<number, number>(); // 출하 주차 → 두수
  let anchor: string; // 출하 1주차 날짜

  if (!shipped.length) {
    anchor = d.firstShip < now ? now : d.firstShip;
    let first = Math.min(total, Math.round(d.stock * (p.firstRate ?? DEFAULT_PARAMS.firstRate)));
    if (first < half) first = 0; // 30두 미만: 한 주 미룸
    amt.set(1, first);
    spread(amt, total - first, 2, curve, slots, cap);
  } else {
    anchor = shipped[0];
    const cur = diffDays(weekStart(anchor), weekStart(now)) / 7 + 1;
    const from = cur + (shipped.some((s) => s >= weekStart(now)) ? 1 : 0); // 이번 주에 이미 실었으면 다음 주부터
    if (from > slots) amt.set(from, total); // 예정 주차를 넘김: 남은 두수를 한 번에
    else spread(amt, total, from, curve, slots, cap);
  }

  // 30두 미만인 주는 다음 출하 주로 합침 (막탕 제외), 막탕은 cap 이내로
  const keys = [...amt.keys()].sort((a, b) => a - b);
  for (let i = 0; i < keys.length - 1; i++) {
    const v = amt.get(keys[i])!;
    if (v > 0 && v < half) { amt.set(keys[i], 0); amt.set(keys[i + 1], amt.get(keys[i + 1])! + v); }
  }
  const last = keys[keys.length - 1];
  const prev = [...keys].reverse().find((k) => k !== last && amt.get(k)! > 0) ?? keys[keys.length - 2];
  if (prev !== undefined && amt.get(last)! > cap) { amt.set(prev, amt.get(prev)! + amt.get(last)! - cap); amt.set(last, cap); }

  return keys
    .filter((k) => amt.get(k)! > 0)
    .map((k) => {
      const date = addDays(anchor, (k - 1) * 7);
      const count = amt.get(k)!;
      return { id: `auto-${k}`, date: date < now ? now : date, count, auto: true, slot: k, loads: Math.max(1, Math.round(count / truck)) };
    });
}

/** total 을 from 주차 ~ slots 주차에 비율대로 나눔. 막탕은 cap 이내 */
function spread(amt: Map<number, number>, total: number, from: number, curve: number[], slots: number, cap: number) {
  const ks = Array.from({ length: slots - from + 1 }, (_, i) => from + i);
  if (!ks.length) return;
  const w = ks.map((k) => curve[k - 2] ?? 1);
  if (ks.length === 1) { amt.set(ks[0], total); return; }
  const W = w.reduce((a, b) => a + b, 0);
  const last = Math.min(cap, Math.round((total * w[w.length - 1]) / W));
  const head = split(total - last, w.slice(0, -1));
  ks.slice(0, -1).forEach((k, i) => amt.set(k, head[i]));
  amt.set(ks[ks.length - 1], last);
}

/** 정수로 나눔 (나머지는 소수점이 큰 칸부터) */
function split(total: number, w: number[]): number[] {
  const W = w.reduce((a, b) => a + b, 0);
  if (!W || total <= 0) return w.map(() => 0);
  const raw = w.map((x) => (total * x) / W);
  const out = raw.map(Math.floor);
  const order = raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0]);
  for (let left = total - out.reduce((a, b) => a + b, 0), k = 0; left > 0; left--, k = (k + 1) % order.length) out[order[k][1]]++;
  return out;
}
