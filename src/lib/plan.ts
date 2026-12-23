import { DEFAULT_PARAMS, type LotRec, type Params, type PlanEntry } from '../types';
import { addDays, diffDays, weekStart } from './date';

/**
 * 출하계획 자동 배정
 *
 * - 첫출하(114kg 도달 예상일)가 속한 주가 출하 1주차, 1주차 + 비율 칸 수(기본 5) = 총 6주에 걸쳐 출하
 * - 1주차: 현재고의 10%. 1차(60두)의 절반인 30두 미만이면 한 주 미룸, 90두 이상이면 2차
 * - 2~6주차: 남은 두수를 2:3:4:4:2 로 나눔 (1,000두 전입·육성율 96% 예시 60·120·180·240·240·120 과 같은 모양)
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

  // 첫출하 예상보다 4주 넘게 이른 출하(다른 구간에서 옮겨온 1~2두 등)는 출하 시작으로 보지 않음
  const shipped = lot.ships.filter((s) => s.count > 0 && s.date && s.date >= addDays(d.firstShip, -28)).map((s) => s.date).sort();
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
    // 예정 주차를 넘겼거나 남은 두수가 막탕(2차) 이내면 한 번에
    if (from > slots || total <= cap) amt.set(from, total);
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

  // 끝자리를 0으로: 막탕 앞 주들은 10두 단위로 반올림하고, 막탕이 나머지를 받음
  const live = keys.filter((k) => amt.get(k)! > 0);
  if (live.length > 1) {
    const tail = live[live.length - 1];
    for (const k of live.slice(0, -1)) amt.set(k, Math.max(10, Math.round(amt.get(k)! / 10) * 10));
    let rest = total - live.slice(0, -1).reduce((s, k) => s + amt.get(k)!, 0);
    // 반올림으로 막탕이 모자라면 앞 주에서 10두씩 덜어냄
    for (let i = live.length - 2; rest < 1 && i >= 0; i--) {
      while (rest < 1 && amt.get(live[i])! > 10) { amt.set(live[i], amt.get(live[i])! - 10); rest += 10; }
    }
    amt.set(tail, rest);
  }

  // 출하는 월~금: 주말에 걸리면 월요일로. 같은 주에 둘이 겹치면 합침
  const out: PlanEntry[] = [];
  for (const k of keys.filter((k) => amt.get(k)! > 0)) {
    const raw = addDays(anchor, (k - 1) * 7);
    const date = workday(raw < now ? now : raw);
    const count = amt.get(k)!;
    const prevE = out[out.length - 1];
    if (prevE && weekStart(prevE.date) === weekStart(date)) { prevE.count += count; prevE.loads = Math.max(1, Math.round(prevE.count / truck)); continue; }
    out.push({ id: `auto-${k}`, date, count, auto: true, slot: k, loads: Math.max(1, Math.round(count / truck)) });
  }
  return out;
}

/** 토·일이면 다음 월요일 */
export const workday = (s: string) => {
  const wd = new Date(`${s}T00:00:00`).getDay();
  return wd === 6 ? addDays(s, 2) : wd === 0 ? addDays(s, 1) : s;
};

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

/**
 * 출하 지연: 원래 일정(첫출하 예상일부터 자동 배정했을 때)대로라면 오늘 전까지 실었어야 할 두수와 실제 출하를 비교.
 * 반 차(30두) 이상 모자라면 지연으로 봄.
 */
export function shipDelay(lot: LotRec, d: { stock: number; ship: number; firstShip: string }, p: Params, now: string) {
  if (d.stock <= 0 || d.firstShip >= now) return null;
  const truck = p.truckSize > 0 ? p.truckSize : DEFAULT_PARAMS.truckSize;
  const total = d.stock + d.ship;
  const base = autoPlan({ ...lot, ships: [] }, { stock: total, expected: total, firstShip: d.firstShip }, p, d.firstShip);
  const due = base.filter((x) => x.date < now);
  const dueSum = due.reduce((s, x) => s + x.count, 0);
  const behind = dueSum - d.ship;
  if (behind < truck / 2) return null;
  // 실적으로 채우지 못한 첫 계획일부터 오늘까지
  let cum = 0;
  const miss = due.find((x) => (cum += x.count) > d.ship) ?? due[0];
  const lastPlan = base[base.length - 1];
  return {
    behind,
    dueSum,
    days: diffDays(miss.date, now),
    since: miss.date,
    notStarted: d.ship === 0,
    pastLast: !!lastPlan && lastPlan.date < now, // 막탕 예정일도 지남
    lastDate: lastPlan?.date ?? '',
  };
}
