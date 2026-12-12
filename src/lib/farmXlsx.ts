import type { LotRec, Params } from '../types';
import { derive, weekLossMap } from './calc';
import { addDays, weekStart } from './date';
import { Book, colName, colNo, fromSerial, serial, type CellVal } from './xlsxPatch';

/**
 * 사육현황 엑셀: 사용자 파일(「0.2026년 사육현황_권영제.xlsx」)의 경기북부 시트를 그대로 두고
 * 구간 한 줄(엑셀의 한 행)마다 입력 칸만 대시보드 내용으로 고침. 수식·서식·메모·경기남부 시트는 그대로.
 * 엑셀에서 가져온 구간(id gb-행번호)은 원래 행에, 새로 등록한 구간은 아래 빈 행에 씀.
 */
const loadTpl = async () => (await import('virtual:tpl/farm')).default;
let has: boolean | null = null;
export const hasFarmTemplate = async () => (has ??= !!(await loadTpl()));

const SHEET = '경기북부';
const FIRST = 5;
const LAST = 151; // 아래는 출하계획 합계 줄
const SHIP_ORDER = ['이동·공제', '종돈', '내부', '외부'] as const;
const c = (col: string, n: number) => `${col}${n}`;
const add = (col: string, k: number) => colName(colNo(col) + k);
const numOrText = (s: string): CellVal => (s === '' ? null : /^\d+(\.\d+)?$/.test(s) ? Number(s) : s);

export async function buildFarmXlsx(lots: LotRec[], p: Params, now: string) {
  const b64 = await loadTpl();
  if (!b64) throw new Error('no_template');
  const book = new Book(b64);
  const ws = book.sheet(SHEET);
  if (!ws) throw new Error('no_sheet');
  const problems: string[] = [];

  /* ---- 머리글에서 칸 위치 읽기 ---- */
  // 출하실적: AS = 작년까지 합계, AX… = 1~11월, DA… = 12월 주별 "(1~5)"
  const year = Number((ws.text('AS3').match(/(\d{4})/) ?? [])[1] ?? '2025') + 1;
  const monthCol = new Map<number, string>();
  for (let k = colNo('AX'); k <= colNo('CV'); k += 5) { const m = Number((ws.text(`${colName(k)}3`).match(/(\d+)월/) ?? [])[1]); if (m) monthCol.set(m, colName(k)); }
  const decWeeks: { col: string; from: number; to: number }[] = [];
  for (let k = colNo('DA'); k <= colNo('DU'); k += 5) {
    const mm = ws.text(`${colName(k)}3`).match(/\((\d+)\s*~\s*(\d+)\)/);
    if (mm) decWeeks.push({ col: colName(k), from: Number(mm[1]), to: Number(mm[2]) });
  }
  const shipCol = (d: string) => {
    const y = Number(d.slice(0, 4)); const m = Number(d.slice(5, 7)); const day = Number(d.slice(8, 10));
    if (y < year) return 'AS';
    if (y > year) return null;
    if (m < 12) return monthCol.get(m) ?? null;
    return decWeeks.find((w) => day >= w.from && day <= w.to)?.col ?? null;
  };
  // 출하계획: EV3 = 차주 일요일(일별 EV~FB), FD4~HK4 = 주별 날짜
  const nextSun = addDays(weekStart(now), 7);
  ws.set('EV3', serial(nextSun));
  const daily = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ col: add('EV', i), date: addDays(nextSun, i) }));
  // 주별 칸은 1~12월 × 5칸. 다가오는 4달은 내년 날짜로 넘김 (엑셀에서 1·2월을 2027년으로 바꿔 쓰시던 것처럼)
  const cm = Number(now.slice(5, 7)); const cy = Number(now.slice(0, 4));
  const rolled: string[] = [];
  for (let m = 1; m <= 12; m++) {
    const start = colNo('FD') + (m - 1) * 5;
    const rel = (m - cm + 12) % 12;
    const ty = rel <= 4 ? (cm + rel > 12 ? cy + 1 : cy) : (m < cm ? cy : cy - 1);
    const first = ws.get(`${colName(start)}4`);
    if (typeof first === 'number' && Number(fromSerial(first).slice(0, 4)) === ty) continue;
    const mm = String(m).padStart(2, '0');
    const days: string[] = [];
    const d1 = `${ty}-${mm}-01`;
    for (let d = d1; d.slice(5, 7) === mm; d = addDays(d, 1)) if (d === d1 || new Date(d).getUTCDay() === 0) days.push(d);
    if (new Date(d1).getUTCDay() === 0 || days.length > 5) days.shift();
    for (let i = 0; i < 5; i++) {
      const col = colName(start + i);
      ws.set(`${col}4`, days[i] ? serial(days[i]) : null, `${colName(start)}4`);
      rolled.push(col);
    }
  }
  // 넘긴 달의 예전(작년) 계획 숫자는 지움
  for (const col of rolled) for (let n = FIRST; n <= LAST; n++) ws.put(`${col}${n}`, null);
  const weekly: { col: string; date: string }[] = [];
  for (let k = colNo('FD'); k <= colNo('HK'); k++) { const v = ws.get(`${colName(k)}4`); if (typeof v === 'number') weekly.push({ col: colName(k), date: fromSerial(v) }); }
  weekly.sort((a, b) => a.date.localeCompare(b.date));
  const thisSun = weekStart(now);
  const planCol = (d: string) => {
    if (d >= nextSun && d <= addDays(nextSun, 6)) return daily[(new Date(d).getTime() - new Date(nextSun).getTime()) / 86400000].col;
    const w = [...weekly].reverse().find((x) => x.date <= d);
    return w && d <= addDays(w.date, 13) ? w.col : null;
  };
  const liveWeekly = weekly.filter((w) => addDays(w.date, 6) >= thisSun); // 지난 주 칸은 엑셀 기록 그대로

  /* ---- 구간 → 행 ---- */
  const used = new Set<number>();
  const rowOf = new Map<string, number>();
  for (const l of lots) {
    const n = Number(/^gb-(\d+)$/.exec(l.id)?.[1]);
    if (!n || n < FIRST || n > LAST) continue;
    const d = ws.get(`D${n}`);
    if (d == null || (typeof d === 'number' && fromSerial(d) === l.inDate) || ws.text(`E${n}`) === l.farm) { rowOf.set(l.id, n); used.add(n); }
  }
  for (let n = FIRST; n <= LAST; n++) if (ws.get(`D${n}`) != null || ws.text(`E${n}`)) used.add(n);
  const lastUsed = Math.max(FIRST, ...used);
  let free = lastUsed + 2; // 한 줄 띄우고
  for (const l of [...lots].sort((a, b) => a.inDate.localeCompare(b.inDate))) {
    if (rowOf.has(l.id)) continue;
    while (free <= LAST && used.has(free)) free++;
    if (free > LAST) { problems.push(`${l.farm} ${l.barn} (${l.inDate}) 넣을 빈 행이 없습니다`); continue; }
    rowOf.set(l.id, free); used.add(free); free++;
  }

  /* ---- 행 채우기 ---- */
  const ref = (col: string) => `${col}${lastUsed}`; // 새 칸 서식
  const late: string[] = [];
  for (const l of lots) {
    const n = rowOf.get(l.id);
    if (!n) continue;
    const x = derive(l, p, now);
    const fresh = ws.get(`D${n}`) == null; // 새로 쓰는 행
    const put = (col: string, v: CellVal) => ws.put(c(col, n), v, ref(col));
    // 정산월: 엑셀은 "10월" 또는 10
    const sm = /^\d{4}-(\d{2})$/.exec(l.settleMonth)?.[1];
    if (sm) { if (ws.text(`A${n}`).replace('월', '') !== String(Number(sm))) put('A', `${Number(sm)}월`); }
    else put('A', l.settleMonthRaw || l.settleMonth || null);
    put('B', l.endDate ? serial(l.endDate) : null);
    put('C', l.groupName || null);
    put('D', serial(l.inDate));
    put('E', l.farm);
    put('F', numOrText(l.barn));
    const vx = (v: string): CellVal => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? serial(v) : v || null);
    put('G', vx(l.vaccines.fmd)); put('H', vx(l.vaccines.apx)); put('I', vx(l.vaccines.prrs)); put('J', vx(l.vaccines.deworm));
    if (l.closed) put('K', `${l.closedAge ?? x.age}(종료)`);
    else if (ws.get(`K${n}`) == null || /종료/.test(ws.text(`K${n}`))) ws.set(c('K', n), { f: `$E$2-D${n}` }, ref('K'));
    put('L', l.source || null);
    put('M', l.headIn); put('N', l.claim);
    put('Q', l.inWeight || null);
    put('S', l.inAge || null);
    // 주차별 손실 1~20주, 보험처리 차감(1)(2)
    const wk = weekLossMap(l);
    for (let w = 1; w <= 20; w++) {
      const v = wk.get(w) ?? 0;
      const col = add('U', w - 1);
      const cur = ws.get(c(col, n));
      put(col, v ? v : fresh ? (w <= x.endWeek ? 0 : null) : cur === 0 ? 0 : null);
    }
    const over = [...wk].filter(([w]) => w > 20).reduce((s, [, v]) => s + v, 0);
    if (over) problems.push(`${l.farm} ${l.barn}: 20주 넘은 폐사 ${over}두는 칸이 없어 20주에 더했습니다`), put('AN', (wk.get(20) ?? 0) + over);
    // 보험처리 차감: 엑셀 (2)칸에서 온 것은 AP, 나머지는 AO
    const ins = l.losses.filter((e) => e.kind === '보험차감');
    const ap = ins.filter((e) => /\(2\)/.test(e.memo)).reduce((s, e) => s + e.count, 0);
    const ao = ins.filter((e) => !/\(2\)/.test(e.memo)).reduce((s, e) => s + e.count, 0);
    put('AO', ao || (ws.get(`AO${n}`) === 0 ? 0 : null));
    put('AP', ap || (ws.get(`AP${n}`) === 0 ? 0 : null));
    // 출하 (이동·공제 / 종돈 / 내부 / 외부)
    const cells = new Map<string, number>();
    for (const s of l.ships) {
      if (!s.count) continue;
      const base = s.date ? shipCol(s.date) : 'AS';
      if (!base) { late.push(`${l.farm} ${s.date} ${s.count}두`); continue; }
      const k = add(base, SHIP_ORDER.indexOf(s.type));
      cells.set(k, (cells.get(k) ?? 0) + s.count);
    }
    const blocks = ['AS', ...monthCol.values(), ...decWeeks.map((w) => w.col)];
    for (const b of blocks) for (let t = 0; t < 4; t++) {
      const col = add(b, t);
      const v = cells.get(col) ?? 0;
      put(col, v || ws.get(c(col, n)) != null ? v : null);
    }
    put('EM', l.adjDays || null);
    put('EQ', l.summerShip || null);
    // 출하계획: 이번 주부터 앞으로 (지난 주 칸은 그대로)
    const plan = new Map<string, number>();
    for (const q of x.plans) {
      if (q.date < now || !q.count) continue;
      const col = planCol(q.date);
      if (!col) { problems.push(`${l.farm} ${l.barn} ${q.date} 계획 ${q.count}두는 엑셀에 칸이 없습니다`); continue; }
      plan.set(col, (plan.get(col) ?? 0) + q.count);
    }
    for (const { col } of [...daily, ...liveWeekly]) put(col, plan.get(col) ?? null);
  }
  if (late.length) problems.push(`${year + 1}년 출하는 엑셀에 칸이 없어 빠졌습니다: ${late.join(', ')}`);
  return { blob: book.blob(), problems };
}
