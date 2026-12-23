import { Book } from './xlsxPatch';
import type { ShipWeek } from '../types';
import { weekName } from './week';

/**
 * 출하계획 업로드 엑셀: 사용자 양식(「출하12월4주_출하계획1팀.xlsx」의 Upload 시트) 그대로에
 * 확정한 주의 출하 줄을 한 줄 = 한 차로 채움. 출고저장위치(C)는 양식의 VLOOKUP 수식 그대로.
 * 인천 출하만 입고플랜트 SF51 / 입고저장위치 6918. 그 밖(포천 등)은 아직 정해지지 않아 입고 칸·판매구분을 비워 둠.
 */
const loadTpl = async () => (await import('virtual:tpl/upload')).default;
let has: boolean | null = null;
export const hasUploadTemplate = async () => (has ??= !!(await loadTpl()));

const FIRST = 2;
const LAST_TPL = 42; // 양식에 미리 채워진 마지막 줄
const VENDOR: Record<string, string> = { 비앤피: '삼성비앤피' };

export async function buildUploadXlsx(wk: ShipWeek) {
  const b64 = await loadTpl();
  if (!b64) throw new Error('no_template');
  const book = new Book(b64);
  const ws = book.sheet('Upload')!;
  const lk = book.sheet('출고저장위치')!;
  const known = new Set<string>();
  for (let r = 3; r <= 300; r++) { const t = lk.text(`D${r}`).trim(); if (t) known.add(t); }

  const rows = wk.rows
    .filter((r) => r.farm.trim() && Number(r.conf ?? r.plan))
    .sort((a, b) => a.date.localeCompare(b.date));
  const problems: string[] = [];
  const end = Math.max(LAST_TPL, FIRST + rows.length - 1);
  for (let i = 0; FIRST + i <= end; i++) {
    const n = FIRST + i;
    const r = rows[i];
    const st = (c: string) => `${c}${FIRST}`; // 새 줄은 2행 서식
    if (!r) {
      // 쓰지 않는 줄은 비움 (농장 없는 줄이 올라가지 않게)
      for (const c of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N']) ws.set(`${c}${n}`, null);
      continue;
    }
    const farm = r.farm.trim();
    if (!known.has(farm)) problems.push(`${farm}: 출고저장위치 목록에 없는 이름`);
    const incheon = (r.dest || '인천').trim() === '인천';
    ws.set(`A${n}`, Number(r.date.replace(/-/g, '')), st('A'));
    ws.set(`B${n}`, 'PF1B', st('B'));
    ws.set(`C${n}`, { f: `VLOOKUP(D${n},출고저장위치!$D$3:$E$141,2,0)` }, st('C'));
    ws.set(`D${n}`, farm, st('D'));
    ws.set(`E${n}`, 1325000043, st('E'));
    ws.set(`F${n}`, '비육돈/일반', st('F'));
    ws.set(`G${n}`, null);
    ws.set(`H${n}`, 1, st('H'));
    ws.set(`I${n}`, 4, st('I'));
    ws.set(`J${n}`, Number(r.conf ?? r.plan), st('J'));
    ws.set(`K${n}`, incheon ? 'SF51' : null, st('K'));
    ws.set(`L${n}`, incheon ? 6918 : null, st('L'));
    ws.set(`M${n}`, null);
    ws.set(`N${n}`, incheon ? (VENDOR[r.vendor] ?? r.vendor) || null : null, st('N'));
    if (!incheon) problems.push(`${r.date.slice(5)} ${farm} (${r.dest}): 입고 칸 비움`);
  }
  const name = weekName(wk.week);
  return { blob: book.blob(), problems, fileName: `출하${name.month}월${name.n}주_출하계획1팀.xlsx`, count: rows.length };
}
