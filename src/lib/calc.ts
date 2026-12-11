import type { LotRec, Params, ShipType } from '../types';
import { addDays, diffDays } from './date';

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
  planTotal: number;
  remain: number; // 계획 후 잔여
  active: boolean;
}

const sum = (xs: { count: number }[]) => xs.reduce((s, x) => s + (Number(x.count) || 0), 0);

/** 엑셀 경기북부 시트의 수식과 같은 계산 */
export function derive(lot: LotRec, p: Params, now: string): Derived {
  const net = (lot.headIn || 0) - (lot.claim || 0);
  const avgW = net ? (lot.inWeight || 0) / net : 0;
  const age = lot.closed && lot.closedAge != null ? lot.closedAge : diffDays(lot.inDate, now);
  const loss = sum(lot.losses);
  const shipBy = { 내부: 0, 외부: 0, 종돈: 0, '이동·공제': 0 } as Record<ShipType, number>;
  for (const s of lot.ships) shipBy[s.type] = (shipBy[s.type] || 0) + (Number(s.count) || 0);
  const ship = sum(lot.ships);
  const stock = net - loss - ship;
  const survival = net ? (ship + stock) / net : 0;
  const growDays = avgW > 0 ? (p.targetWeight - avgW) / p.adg : 160 - (lot.inAge || 0);
  const firstShip = addDays(lot.inDate, Math.floor(growDays + (lot.adjDays || 0)));
  const expected = ship > 0 ? stock : survival > p.survivalCut ? net * p.survivalCut : stock;
  const planTotal = sum(lot.plans);
  return {
    net,
    avgW,
    age,
    week: Math.floor(diffDays(lot.inDate, now) / 7) + 1,
    loss,
    lossRate: net ? loss / net : 0,
    ship,
    shipBy,
    stock,
    survival,
    firstShip,
    expected,
    planTotal,
    remain: expected - planTotal,
    active: stock > 0 && !lot.closed,
  };
}

export const n0 = (v: number) => (Math.round(v) || 0).toLocaleString('ko-KR');
export const n1 = (v: number) => v.toLocaleString('ko-KR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

export const lotLabel = (l: LotRec) => `${l.farm}${l.barn ? ` ${l.barn}` : ''}`;

export const newId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
