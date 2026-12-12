import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { ShipResult } from '../types';

/**
 * 출하실적 엑셀: 사용자 파일(「0.2026년 출하실적_중부계열팀 권영제.xlsx」)을 양식으로 그대로 쓰고
 * 월 시트의 일자별 칸(B 날짜 · C 전산기타 · D 농장 · E 두수 · F 중량 · H 출하기사 · I 도축장 · J 1등급 · K 지육중량)만 채움.
 * 서식·수식·농장별/도축장별 표는 손대지 않음 (엑셀이 열 때 다시 계산).
 */

// 양식 파일은 저장소에 올리지 않음 (vite.config.ts 의 virtual:tpl 이 묶어 줌, 없으면 null)
const loadTpl = async () => (await import('virtual:tpl/results')).default;
let has: boolean | null = null;
/** 양식이 들어 있는지 (처음 한 번 불러봄) */
export const hasResultsTemplate = async () => (has ??= !!(await loadTpl()));

const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const COLS = ['B', 'C', 'D', 'E', 'F', 'H', 'I', 'J', 'K'] as const;
const colNo = (c: string) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const serial = (d: string) => (Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000;

type Val = string | number | null;
const valsOf = (r: ShipResult): Record<(typeof COLS)[number], Val> => ({
  B: r.date ? serial(r.date) : null,
  C: r.etc || null,
  D: r.farm || null,
  E: r.head ?? null,
  F: r.weight ?? null,
  H: r.driver || null,
  I: r.plant || null,
  J: r.grade1 ?? null,
  K: r.carcass ?? null,
});

const parse = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const ser = (d: Document) => new XMLSerializer().serializeToString(d);

export async function buildResultsXlsx(year: string, byYm: Record<string, ShipResult[]>) {
  const b64 = await loadTpl();
  if (!b64) throw new Error('no_template');
  const files = unzipSync(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)));
  const wb = parse(strFromU8(files['xl/workbook.xml']));
  const rels = parse(strFromU8(files['xl/_rels/workbook.xml.rels']));
  const ss = files['xl/sharedStrings.xml'] ? parse(strFromU8(files['xl/sharedStrings.xml'])) : null;
  const sst = ss ? [...ss.getElementsByTagName('si')].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent ?? '').join('')) : [];
  const target = new Map([...rels.getElementsByTagName('Relationship')].map((r) => [r.getAttribute('Id')!, r.getAttribute('Target')!]));
  const sheets = [...wb.getElementsByTagName('sheet')];
  const pathOf = (name: string) => {
    const s = sheets.find((x) => x.getAttribute('name') === name);
    const t = s && target.get(s.getAttributeNS(NS_REL, 'id') ?? s.getAttribute('r:id') ?? '');
    return t ? `xl/${t.replace(/^\/?xl\//, '')}` : null;
  };

  const problems: string[] = [];
  for (let m = 1; m <= 12; m++) {
    const ym = `${year}-${String(m).padStart(2, '0')}`;
    const rows = byYm[ym];
    if (!rows) continue;
    const path = pathOf(`${m}월`);
    if (!path) { if (rows.length) problems.push(`${m}월 시트가 없음`); continue; }
    const doc = parse(strFromU8(files[path]));
    const ns = doc.documentElement.namespaceURI!;
    const rowEls = new Map([...doc.getElementsByTagName('row')].map((r) => [Number(r.getAttribute('r')), r]));
    const cellOf = (row: Element, ref: string) => [...row.getElementsByTagName('c')].find((c) => c.getAttribute('r') === ref) ?? null;
    const text = (c: Element | null) => {
      if (!c) return '';
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      if (c.getAttribute('t') === 's') return sst[Number(v)] ?? '';
      if (c.getAttribute('t') === 'inlineStr') return c.getElementsByTagName('t')[0]?.textContent ?? '';
      return v;
    };
    // 합계 줄 찾기 (시트마다 위치가 다름)
    let tot = 0;
    for (const [n, r] of [...rowEls].sort((a, b) => a[0] - b[0])) if (n >= 6 && text(cellOf(r, `B${n}`)).replace(/\s/g, '') === '합계') { tot = n; break; }
    if (!tot) { problems.push(`${m}월 시트에서 합계 줄을 못 찾음`); continue; }
    const cap = tot - 6;
    // 엑셀에서 가져온 줄은 원래 순서 그대로, 대시보드에서 새로 넣은 줄만 날짜 자리에 끼워 넣음
    const list: ShipResult[] = rows.filter((r) => !r.link);
    for (const r of rows.filter((x) => x.link).sort((x, y) => x.date.localeCompare(y.date))) {
      let at = list.length;
      while (at > 0 && list[at - 1].date > r.date) at--;
      list.splice(at, 0, r);
    }
    if (list.length > cap) problems.push(`${m}월은 ${list.length}줄인데 엑셀 칸은 ${cap}줄이라 앞 ${cap}줄만 넣었습니다`);

    const setCell = (n: number, col: string, v: Val) => {
      let row = rowEls.get(n);
      if (!row) {
        row = doc.createElementNS(ns, 'row');
        row.setAttribute('r', String(n));
        const after = [...rowEls.keys()].filter((k) => k > n).sort((a, b) => a - b)[0];
        doc.getElementsByTagName('sheetData')[0].insertBefore(row, after ? rowEls.get(after)! : null);
        rowEls.set(n, row);
      }
      const ref = `${col}${n}`;
      let c = cellOf(row, ref);
      if (!c) {
        if (v == null) return;
        c = doc.createElementNS(ns, 'c');
        c.setAttribute('r', ref);
        const st = rowEls.get(6) && cellOf(rowEls.get(6)!, `${col}6`)?.getAttribute('s');
        if (st) c.setAttribute('s', st);
        const next = [...row.getElementsByTagName('c')].find((x) => colNo(x.getAttribute('r')!.replace(/\d+/g, '')) > colNo(col));
        row.insertBefore(c, next ?? null);
      }
      if (c.getElementsByTagName('f').length) return; // 수식 칸은 그대로
      while (c.firstChild) c.removeChild(c.firstChild);
      c.removeAttribute('t');
      if (v == null) return;
      if (typeof v === 'number') {
        const e = doc.createElementNS(ns, 'v'); e.textContent = String(v); c.appendChild(e);
      } else {
        c.setAttribute('t', 'inlineStr');
        const is = doc.createElementNS(ns, 'is'); const t = doc.createElementNS(ns, 't');
        t.textContent = v; is.appendChild(t); c.appendChild(is);
      }
    };
    for (let i = 0; i < cap; i++) {
      const r = list[i];
      const vals = r ? valsOf(r) : null;
      for (const col of COLS) setCell(6 + i, col, vals ? vals[col] : null);
    }
    // 수식 칸의 예전 계산값은 지움 → 어떤 프로그램으로 열어도 새로 계산
    for (const f of [...doc.getElementsByTagName('f')]) {
      const c = f.parentNode as Element;
      for (const v of [...c.getElementsByTagName('v')]) c.removeChild(v);
      if (c.getAttribute('t') === 'str' || c.getAttribute('t') === 'e' || c.getAttribute('t') === 'b') c.removeAttribute('t');
    }
    files[path] = strToU8(ser(doc));
  }

  // 엑셀이 열 때 수식을 모두 다시 계산
  let calc = wb.getElementsByTagName('calcPr')[0];
  if (!calc) { calc = wb.createElementNS(wb.documentElement.namespaceURI!, 'calcPr'); wb.documentElement.appendChild(calc); }
  calc.setAttribute('fullCalcOnLoad', '1');
  files['xl/workbook.xml'] = strToU8(ser(wb));

  const out = zipSync(files, { level: 6 });
  return { blob: new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), problems };
}
