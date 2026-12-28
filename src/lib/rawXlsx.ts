import { Book, colName, colNo, serial } from './xlsxPatch';
import { addMonths, type planWeeks } from './week';

/**
 * 원료돈 수급계획 엑셀: 사용자 양식(「원료돈_수급회의27년_01월」 시트) 그대로에 클로드 계획(농가별 주 두수)을 채움.
 * 담당자 묶음(권영제 · 심유선)마다 농가 행 + 합계 행. 농가는 C 칸 이름으로 찾아 넣음.
 * 위쪽 요약표의 담당별 주 합계는 아래 담당 합계 행을 가리키는 수식, 전월 실적·동복/음성 칸은 경기북부 밖 숫자라 비움.
 */
const loadTpl = async () => (await import('virtual:tpl/raw')).default;
let has: boolean | null = null;
export const hasRawTemplate = async () => (has ??= !!(await loadTpl()));

type Month = { ym: string; month: number; cols: ReturnType<typeof planWeeks> };
const BLOCK = ['D', 'J', 'P']; // 달마다 5주 + 합계
const TOT = ['I', 'O', 'U'];
const FIRST = 11; // 농가 첫 행
const yy = (ym: string) => ym.slice(2, 4);
const mm = (ym: string) => ym.slice(5, 7);
const label = (n: number, days: number) => `${n}주${days === 5 ? '' : `(${days}일)`}`;

export async function buildRawXlsx(months: Month[], farms: string[], value: (farm: string, key: string) => number) {
  const b64 = await loadTpl();
  if (!b64) throw new Error('no_template');
  const book = new Book(b64);
  const name0 = book.sheetNames[0];
  const ws = book.sheet(name0)!;
  const problems: string[] = [];
  const [m1, m2, m3] = months;
  const prev = addMonths(m1.ym, -1);

  // 담당 묶음 찾기: B 칸에 담당자 이름, C 칸 「합계」 행이 묶음 끝
  type Group = { owner: string; rows: number[]; sum: number };
  const groups: Group[] = [];
  let cur: Group | null = null;
  for (let r = FIRST; r < FIRST + 60; r++) {
    const b = ws.text(`B${r}`).trim();
    const c = ws.text(`C${r}`).trim();
    if (b) { cur = { owner: b, rows: [], sum: 0 }; groups.push(cur); }
    if (!cur) continue;
    if (c === '합계') { cur.sum = r; cur = null; continue; }
    cur.rows.push(r);
  }
  const rowOf = new Map<string, number>();
  for (const g of groups) for (const r of g.rows) { const f = ws.text(`C${r}`).trim(); if (f) rowOf.set(f, r); }
  for (const f of farms) if (!rowOf.has(f)) problems.push(`${f}: 양식에 칸이 없어 넣지 못함`);

  // 제목·머리글
  ws.set('B1', ` ▣ 원료돈 출하계획표 (${m1.ym.slice(0, 4)}년)`);
  ws.set('C2', `${Number(mm(prev))}월\n예상실적`);
  ws.set('D2', `${yy(m1.ym)}년 ${mm(m1.ym)}월 주간출하계획`);
  ws.set('J2', `${yy(m2.ym)}년 ${mm(m2.ym)}월 출하예상`);
  ws.set('L2', `${yy(m3.ym)}년 ${mm(m3.ym)}월 출하예상`);
  ws.set('P2', `${Number(mm(prev))}월 합계`);
  for (let i = 0; i < 5; i++) {
    const c = m1.cols[i];
    ws.set(`${colName(colNo('D') + i)}3`, c ? label(c.n, c.days) : `${i + 1}주(0일)`);
  }
  ws.set('I3', `합계(${m1.cols.reduce((s, c) => s + c.days, 0)}일)`);
  // 위 요약: 담당별 = 아래 담당 합계 행 (수식), 경기북부 밖 숫자는 비움
  groups.slice(0, 2).forEach((g, k) => {
    const r = 4 + k;
    if (!g.sum) return;
    ws.set(`C${r}`, null);
    for (let i = 0; i < 5; i++) { const col = colName(colNo('D') + i); ws.set(`${col}${r}`, { f: `${col}${g.sum}` }); }
    ws.set(`J${r}`, { f: `O${g.sum}` });
    ws.set(`L${r}`, { f: `U${g.sum}` });
    for (const x of ['Q', 'R', 'S']) ws.set(`${x}${r}`, null);
  });

  months.forEach((m, bi) => {
    const base = colNo(BLOCK[bi]);
    ws.set(`${BLOCK[bi]}8`, `${mm(m.ym)}월`);
    for (let i = 0; i < 5; i++) {
      const col = colName(base + i);
      const c = m.cols[i];
      ws.set(`${col}9`, c ? label(c.n, c.days) : `${i + 1}주(0)`, `${BLOCK[bi]}9`);
      ws.set(`${col}10`, c ? serial(c.sun < `${m.ym}-01` ? `${m.ym}-01` : c.sun) : null, `${BLOCK[bi]}10`);
      for (const g of groups) for (const r of g.rows) {
        const farm = ws.text(`C${r}`).trim();
        if (!farm) continue;
        const v = c && farms.includes(farm) ? value(farm, c.key) : 0;
        ws.set(`${col}${r}`, v ? v : !c || c.days === 0 ? 0 : null, `${col}${FIRST}`);
      }
    }
    if (m.cols.length > 5) problems.push(`${m.month}월은 주가 ${m.cols.length}개라 앞 5주만 넣었습니다`);
    // 담당 합계 행: 달마다 5주 + 합계
    for (const g of groups) if (g.sum && g.rows.length) {
      const a = g.rows[0], z = g.rows[g.rows.length - 1];
      for (let i = 0; i <= 5; i++) { const col = colName(base + i); ws.set(`${col}${g.sum}`, { f: `SUM(${col}${a}:${col}${z})` }, `${colName(colNo('D') + i)}${g.sum}`); }
    }
    for (const g of groups) for (const r of g.rows) ws.set(`${TOT[bi]}${r}`, { f: `SUM(${colName(base)}${r}:${colName(base + 4)}${r})` }, `I${r}`);
  });

  const sheetName = `원료돈 수급계획(${yy(m1.ym)}년 ${mm(m1.ym)}월)_클로드`;
  book.rename(name0, sheetName);
  return { blob: book.blob(), problems, fileName: `원료돈_수급계획(${yy(m1.ym)}년_${mm(m1.ym)}월)_클로드.xlsx` };
}
