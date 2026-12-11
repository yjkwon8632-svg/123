import type { LossEntry, LotRec, Params, PlanEntry, ShipType } from '../types';
import { addDays, diffDays, today, weekLossDate, weekNo } from './date';
import { autoPlan } from './plan';

export interface Derived {
  net: number; // 실정산 두수
  avgW: number; // 평체
  age: number; // 일령(사육일수)
  week: number; // 현재 주차
  loss: number;
  lossRate: number;
  ship: number;
  shipBy: Record<ShipType, number>;
  stock: number; // 현재고
  survival: number; // 육성율
  firstShip: string; // 첫출하 예상일
  expected: number; // 출하예상두수
  plans: PlanEntry[]; // 화면에 쓰는 출하계획: 지난 계획 + (자동 또는 직접 입력한) 앞으로의 계획
  planAuto: boolean; // 자동 계획 사용 중
  planTotal: number; // 오늘 이후 계획 합계
  remain: number; // 출하예상 − 오늘 이후 계획
  active: boolean; // 재고 있음
  settled: boolean; // 사육비 정산 완료
  endWeek: number; // 주차 칸에 0을 채울 마지막 주차
}

const sum = (xs: { count: number }[]) => xs.reduce((s, x) => s + (Number(x.count) || 0), 0);

/** 엑셀 경기북부 시트의 수식과 같은 계산 */
export function derive(lot: LotRec, p: Params, now: string): Derived {
  const net = (lot.headIn || 0) - (lot.claim || 0);
  const avgW = net ? (lot.inWeight || 0) / net : 0;
  const loss = sum(lot.losses);
  const shipBy = { 내부: 0, 외부: 0, 종돈: 0, '이동·공제': 0 } as Record<ShipType, number>;
  for (const s of lot.ships) shipBy[s.type] = (shipBy[s.type] || 0) + (Number(s.count) || 0);
  const ship = sum(lot.ships);
  const stock = net - loss - ship;
  const lastShip = lot.ships.reduce((m, s) => (s.date > m ? s.date : m), '');
  // 재고가 0이면 일령은 마지막 출하 시점에서 멈춤
  const age = stock > 0 ? diffDays(lot.inDate, now) : lot.closedAge ?? diffDays(lot.inDate, lastShip && lastShip < now ? lastShip : now);
  const maxLossWeek = lot.losses.reduce((m, l) => Math.max(m, l.week || 0), 0);
  const endWeek = stock > 0 ? weekNo(lot.inDate, now) : Math.max(1, maxLossWeek, lastShip ? Math.min(weekNo(lot.inDate, lastShip), weekNo(lot.inDate, now)) : 0);
  const survival = net ? (ship + stock) / net : 0;
  const growDays = avgW > 0 ? (p.targetWeight - avgW) / p.adg : 160 - (lot.inAge || 0);
  const firstShip = addDays(lot.inDate, Math.floor(growDays + (lot.adjDays || 0)));
  const expected = ship > 0 ? stock : survival > p.survivalCut ? net * p.survivalCut : stock;
  const planAuto = lot.planMode !== 'manual';
  const plans = planAuto
    ? [...lot.plans.filter((x) => x.date < now), ...(stock > 0 ? autoPlan(lot, { stock, expected, firstShip }, p, now) : [])]
    : lot.plans;
  const planTotal = sum(plans.filter((x) => x.date >= now));
  return {
    net,
    avgW,
    age,
    week: weekNo(lot.inDate, now),
    loss,
    lossRate: net ? loss / net : 0,
    ship,
    shipBy,
    stock,
    survival,
    firstShip,
    expected,
    plans,
    planAuto,
    planTotal,
    remain: expected - planTotal,
    active: stock > 0,
    settled: !!lot.settled,
    endWeek,
  };
}

export const n0 = (v: number) => (Math.round(v) || 0).toLocaleString('ko-KR');
export const n1 = (v: number) => v.toLocaleString('ko-KR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

export const lotLabel = (l: LotRec) => `${l.farm}${l.barn ? ` ${l.barn}` : ''}`;

export const newId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* ---------- 주차별 손실 (엑셀의 1주~20주 + 보험처리 차감 칸) ---------- */

/** 주차 → 폐사·도태 합계 */
export function weekLossMap(lot: LotRec) {
  const m = new Map<number, number>();
  for (const l of lot.losses) if (l.kind !== '보험차감') m.set(l.week, (m.get(l.week) || 0) + l.count);
  return m;
}

export const insLoss = (lot: LotRec) => lot.losses.filter((l) => l.kind === '보험차감').reduce((s, l) => s + l.count, 0);

/** 해당 주차의 손실 합계를 count 로 바꾸는 패치 */
export function weekLossPatch(cur: LotRec, w: number, count: number): { losses: LossEntry[] } {
  const keep = cur.losses.filter((l) => !(l.week === w && l.kind !== '보험차감'));
  const add: LossEntry[] = count ? [{ id: newId('l'), date: weekLossDate(cur.inDate, w, today()), week: w, count, kind: '폐사', memo: '' }] : [];
  return { losses: [...keep, ...add] };
}

/** 보험처리 차감 합계를 count 로 바꾸는 패치 */
export function insLossPatch(cur: LotRec, count: number, date: string): { losses: LossEntry[] } {
  const add: LossEntry[] = count ? [{ id: newId('i'), date, week: 0, count, kind: '보험차감', memo: '' }] : [];
  return { losses: [...cur.losses.filter((l) => l.kind !== '보험차감'), ...add] };
}

/** 그룹명에서 농장명 앞부분을 지움: 형제파주-2026-12 → 2026-12 */
export const shortGroup = (g: string) => (g || '').replace(/^.*?-(?=\d{4})/, '');

/** 정산월 표시: 2026-11 → 26년 11월 */
export const monthLabel = (m: string) => (/^\d{4}-\d{2}$/.test(m) ? `${m.slice(2, 4)}년 ${Number(m.slice(5))}월` : m);

/** 계획을 직접 고치기 전에: 자동 계획을 저장된 계획으로 바꿈 (지난 계획은 그대로) */
export function manualPlans(cur: LotRec, p: Params, now: string): PlanEntry[] {
  if (cur.planMode === 'manual') return cur.plans;
  return derive(cur, p, now).plans.map((x) => (x.auto ? { id: newId('p'), date: x.date, count: x.count } : x));
}

/** 자동 계획으로 되돌림: 오늘 이후 저장된 계획을 지움 */
export const autoPlansPatch = (cur: LotRec, now: string) => ({ planMode: 'auto' as const, plans: cur.plans.filter((x) => x.date < now) });
