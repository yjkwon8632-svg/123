import { Book, colName, colNo, serial } from './xlsxPatch';
import { addMonths, type planWeeks } from './week';

/**
 * 원료돈 수급계획 엑셀: 사용자 양식(「원료돈 수급계획(26년 12월)_클로드」 신선 제출용 시트) 그대로에
 * 클로드 계획(농가별 주 두수)을 채움. 위쪽 요약표(권영제 전체·전월 실적)는 경기북부 밖 숫자라 비워 둠.
 */
const loadTpl = async () => (await import('virtual:tpl/raw')).default;
let has: boolean | null = null;
export const hasRawTemplate = async () => (has ??= !!(await loadTpl()));

type Month = { ym: string; month: number; cols: ReturnType<typeof planWeeks> };
const FARM0 = 10, FARM_N = 10; // 농가 행 10~19, 20 = 합계
const BLOCK = ['D', 'J', 'P']; // 달마다 5주 + 합계
const yy = (ym: string) => ym.slice(2, 4);
const mm = (ym: string) => ym.slice(5, 7);

export async function buildRawXlsx(months: Month[], farms: string[], value: (farm: string, key: string) => number) {
  const b64 = await loadTpl();
  if (!b64) throw new Error('no_template');
  const book = new Book(b64);
  const name0 = book.sheetNames[0];
  const ws = book.sheet(name0)!;
  const problems: string[] = [];
  const [m1, m2, m3] = months;
  const prev = addMonths(m1.ym, -1);

  // 제목·머리글
  ws.set('B1', ` ▣ 원료돈 출하계획표 (${m1.ym.slice(0, 4)}년) -신선 제출용`);
  ws.set('C2', `${Number(mm(prev))}월\n예상실적`);
  ws.set('D2', `${yy(m1.ym)}년 ${mm(m1.ym)}월 주간출하계획`);
  ws.set('J2', `${yy(m2.ym)}년 ${mm(m2.ym)}월 출하예상`);
  ws.set('L2', `${yy(m3.ym)}년 ${mm(m3.ym)}월 출하예상`);
  ws.set('P3', `${Number(mm(prev))}월 합계`);
  const label = (n: number, days: number) => `${n}주${days === 5 ? '' : `(${days}일)`}`;
  for (let i = 0; i < 5; i++) {
    const c = m1.cols[i];
    ws.set(`${colName(colNo('D') + i)}3`, c ? label(c.n, c.days) : `${i + 1}주(0일)`);
  }
  ws.set('I3', `합계(${m1.cols.reduce((s, c) => s + c.days, 0)}일)`);
  // 위 요약표: 경기북부 밖 숫자(동복·음성 등)라 비움 → 직접 입력
  for (const r of ['C4', 'D4', 'E4', 'F4', 'G4', 'H4', 'J4', 'L4', 'Q4', 'R4', 'S4', 'U4']) ws.set(r, null);

  // 농가: 양식에 있던 순서 그대로, 새 농가는 빈 행에
  const rows: string[] = [];
  for (let i = 0; i < FARM_N; i++) rows.push(ws.text(`C${FARM0 + i}`));
  for (const f of farms) if (!rows.includes(f)) {
    const k = rows.findIndex((x) => !x.trim());
    if (k >= 0) rows[k] = f; else problems.push(`${f} 은(는) 넣을 행이 없습니다 (양식 농가 ${FARM_N}줄)`);
  }

  months.forEach((m, bi) => {
    const base = colNo(BLOCK[bi]);
    ws.set(`${BLOCK[bi]}7`, `${mm(m.ym)}월`);
    for (let i = 0; i < 5; i++) {
      const col = colName(base + i);
      const c = m.cols[i];
      ws.set(`${col}8`, c ? label(c.n, c.days) : `${i + 1}주(0일)`, `${BLOCK[bi]}8`);
      ws.set(`${col}9`, c ? serial(c.sun < `${m.ym}-01` ? `${m.ym}-01` : c.sun) : null, `${BLOCK[bi]}9`);
      rows.forEach((farm, k) => {
        const r = `${col}${FARM0 + k}`;
        if (!farm) return ws.set(r, null);
        const v = c ? value(farm, c.key) : 0;
        ws.set(r, v ? v : !c || c.days === 0 ? 0 : null, `${col}${FARM0}`);
      });
    }
    if (m.cols.length > 5) problems.push(`${m.month}월은 주가 ${m.cols.length}개라 앞 5주만 넣었습니다`);
  });
  rows.forEach((f, k) => ws.set(`C${FARM0 + k}`, f || null));

  const sheetName = `원료돈 수급계획(${yy(m1.ym)}년 ${Number(mm(m1.ym))}월)_클로드`;
  book.rename(name0, sheetName);
  return { blob: book.blob(), problems, fileName: `원료돈 수급계획(${yy(m1.ym)}년 ${Number(mm(m1.ym))}월)_클로드.xlsx` };
}
