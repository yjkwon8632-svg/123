export const SHIP_TYPES = ['내부', '외부', '종돈', '이동·공제'] as const;
export type ShipType = (typeof SHIP_TYPES)[number];
export const LOSS_KINDS = ['폐사', '도태', '보험차감'] as const;
export type LossKind = (typeof LOSS_KINDS)[number];

export interface LossEntry {
  id: string;
  date: string; // YYYY-MM-DD (보험차감 이관분은 빈 값일 수 있음)
  week: number; // 전입 후 몇 주차 (보험차감은 0)
  count: number;
  kind: LossKind;
  memo: string;
}

export interface ShipEntry {
  id: string;
  date: string;
  type: ShipType;
  count: number;
  memo: string;
}

export interface PlanEntry {
  id: string;
  date: string;
  count: number;
}

export interface Vaccines {
  fmd: string; // 구제역
  apx: string;
  prrs: string;
  deworm: string; // 구충
}

/** 하나의 전입 단위(엑셀의 한 행) */
export interface Lot {
  region: string;
  order: number;
  settleMonth: string; // 사육비 정산월 YYYY-MM
  settled?: boolean; // 사육비 정산 완료 (완료되어야 종료된 그룹)
  settleMonthRaw?: string; // 엑셀 원래 값
  endDate: string; // 종료일
  groupName: string;
  inDate: string; // 전입일
  farm: string; // 농가명
  barn: string; // 동
  vaccines: Vaccines;
  source: string; // 자돈 출처
  headIn: number; // 전입두수
  claim: number; // 크레임
  inWeight: number; // 전입체중 합계(kg)
  inAge: number | null; // 전입 일령
  closed: boolean;
  closedAge: number | null;
  adjDays: number; // 첫출하 보정일수
  summerShip: string; // 하절기 첫출하
  memo: string;
  losses: LossEntry[];
  ships: ShipEntry[];
  plans: PlanEntry[];
  updatedAt: string;
  updatedBy: string;
}

export interface LotRec extends Lot {
  id: string;
}

export interface Params {
  targetWeight: number; // 출하 목표 체중(kg)
  adg: number; // 일당증체(kg)
  survivalCut: number; // 출하예상두수 기준 육성율
}

export const DEFAULT_PARAMS: Params = { targetWeight: 114, adg: 0.95, survivalCut: 0.95 };
