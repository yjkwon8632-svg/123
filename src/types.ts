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
  auto?: boolean; // 자동 계획(저장되지 않고 매번 계산됨)
  loads?: number; // 상차 차수
  slot?: number; // 첫출하 기준 몇 주차 출하인지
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
  planMode?: 'auto' | 'manual'; // 출하계획: 자동(기본) / 직접 수정함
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
  truckSize: number; // 1차(트럭 한 대) 상차 두수
  firstRate: number; // 첫 주 출하 비율(재고 기준)
  curve: number[]; // 2주차~마지막 주 출하 비율
  lastLoads: number; // 막탕 최대 차수
  /** 주차별 폐사 마감: 이 토요일(YYYY-MM-DD)까지의 주는 고칠 수 없음 */
  lossLock?: string;
  lossLockBy?: string;
  lossLockAt?: string;
}

export const DEFAULT_PARAMS: Params = {
  targetWeight: 114,
  adg: 0.95,
  survivalCut: 0.95,
  truckSize: 60,
  firstRate: 0.1,
  curve: [2, 3, 4, 4, 2],
  lastLoads: 2,
};

/* ---------- 출하계획 업무: 주간 물류계획 (경기북부) ---------- */
/** 인천 출하 한 줄 (엑셀 ‘주간물류계획표’ 비앤피·농가축산·에이스푸드림 표) */
export interface ShipRow {
  id: string;
  date: string; // 출하일
  farm: string; // 농가
  plan: number | null; // 계획 두수
  conf: number | null; // 확정 두수
  dest: string; // 출하처 (인천)
  vendor: string; // 기타(업체): 농가축산 / 비앤피 / 에이스푸드림 / 이레팜
  note: string; // 참고 (막탕 등)
}

/** 분양 한 줄: 자돈농장 → 비육농장 */
export interface MoveRow {
  id: string;
  date: string;
  source: string; // 자돈농장
  plan: number | null;
  conf: number | null;
  farm: string; // 비육농장
  barn: string; // 기타 (동)
  note: string;
}

/** 한 주(일~토) 문서. id = 그 주 일요일 YYYY-MM-DD */
export interface TeamNums { raw: number | null; req: number | null; conf: number | null }

export interface ShipWeek {
  week: string;
  rows: ShipRow[];
  moves: MoveRow[];
  raw: number | null; // 원료돈
  request: number | null; // 요청
  confirmed: number | null; // 확정 (경기북부(외))
  /** 1팀 보고용 다른 구분(이천·삼죽·음성 동복, 음성 신선)의 원료돈·요청·확정 */
  teams?: Record<string, TeamNums>;
  /** 두 달에 걸친 주에서 다른 달 몫(새 보고 양식): split[YYYY-MM] = 그 달 외부 원료돈·요청·확정 */
  split?: Record<string, TeamNums>;
  done: boolean; // 주간 확정 완료
  doneBy: string;
  doneAt: string;
  memo: string;
  updatedAt: string;
  updatedBy: string;
}

export const SHIP_VENDORS = ['농가축산', '비앤피', '에이스푸드림', '이레팜'] as const;
/** 업체별 기본 출하처 (이레팜은 포천) */
export const VENDOR_DEST: Record<string, string> = { 이레팜: '포천' };

export const emptyWeek = (week: string): ShipWeek => ({
  week, rows: [], moves: [], raw: null, request: null, confirmed: null, done: false, doneBy: '', doneAt: '', memo: '', updatedAt: '', updatedBy: '',
});

/* ---------- 원료돈계획 업무 ---------- */
/** 사람이 세운 원료돈 수급계획 한 달치. id = YYYY-MM. cells[농가][그 주 일요일] = 두수 */
export interface RawPlan {
  ym: string;
  cells: Record<string, Record<string, number>>;
  /** 클로드 계획: 만들 때의 사육현황으로 한 번 계산해 고정 (사육현황이 바뀌어도 그대로) */
  calcSnap?: Record<string, Record<string, number>>;
  calcAt?: string;
  /** 확정 원본 파일 이름 (파일은 rawfiles/{ym}) */
  origName?: string;
  origAt?: string;
  updatedAt: string;
  updatedBy: string;
}

/* ---------- 출하실적 업무 ---------- */
/** 출하 한 차 (계량증명서 · 출고확인서 한 장) */
export interface ShipResult {
  id: string;
  date: string; // 출하일
  etc: string; // 전산 · 기타
  farm: string; // 농장
  head: number | null; // 두수
  weight: number | null; // 중량(kg)
  driver: string; // 출하기사
  plant: string; // 도축장(구매처)
  grade1?: number; // 1등급 출현두수 (엑셀 J)
  carcass?: number; // 지육중량 (엑셀 K)
  /**
   * 사육현황 출하 기록 연결 (선입선출).
   * 없음 = 이 기능 전 기록(엑셀 이관분과 겹쳐 연결 안 함) · auto = 자동 · ask = 구간 확인 필요 · set = 직접 정함 · none = 연결 안 함
   */
  link?: 'auto' | 'ask' | 'set' | 'none';
  alloc?: ResultAlloc[]; // 구간별 두수 (ask 일 때는 제안값)
  allocKey?: string; // 배정할 때의 농장|두수 (바뀌면 다시 배정)
}

export interface ResultAlloc { lot: string; count: number }

/** 한 달 출하실적. id = YYYY-MM */
export interface ResultMonth {
  ym: string;
  rows: ShipResult[];
  updatedAt: string;
  updatedBy: string;
}
