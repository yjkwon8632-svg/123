import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

/**
 * 엑셀 파일(xlsx)을 양식으로 열어 칸 값만 바꾸는 도구.
 * 서식·병합·메모·그림·다른 시트는 그대로 두고, 바꾼 시트의 수식은 열 때 다시 계산되게 함.
 */
export type CellVal = string | number | null | { f: string };

const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const colNo = (c: string) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
export const colName = (n: number) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
export const serial = (d: string) => (Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000;
export const fromSerial = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10);

const parse = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const ser = (d: Document) => new XMLSerializer().serializeToString(d);

export class Sheet {
  readonly doc: Document;
  private ns: string;
  private rows: Map<number, Element>;
  private sst: string[];
  constructor(xml: string, sst: string[]) {
    this.doc = parse(xml);
    this.ns = this.doc.documentElement.namespaceURI!;
    this.sst = sst;
    this.rows = new Map([...this.doc.getElementsByTagName('row')].map((r) => [Number(r.getAttribute('r')), r]));
  }
  private cell(ref: string) {
    const n = Number(ref.replace(/[A-Z]+/, ''));
    const row = this.rows.get(n);
    return row ? [...row.getElementsByTagName('c')].find((c) => c.getAttribute('r') === ref) ?? null : null;
  }
  /** 칸의 값 (수식 칸은 { f }) */
  get(ref: string): CellVal {
    const c = this.cell(ref);
    if (!c) return null;
    const f = c.getElementsByTagName('f')[0];
    if (f) return { f: f.textContent ?? '' };
    const t = c.getAttribute('t');
    if (t === 'inlineStr') return c.getElementsByTagName('t')[0]?.textContent ?? '';
    const v = c.getElementsByTagName('v')[0]?.textContent;
    if (v == null) return null;
    if (t === 's') return this.sst[Number(v)] ?? '';
    if (t === 'str') return v;
    return Number(v);
  }
  text(ref: string) { const v = this.get(ref); return v == null || typeof v === 'object' ? '' : String(v); }
  /** 값 넣기. 서식(s)은 그 칸 것을 그대로, 없던 칸이면 styleFrom 칸의 서식을 씀 */
  set(ref: string, v: CellVal, styleFrom?: string) {
    const col = ref.replace(/\d+/g, '');
    const n = Number(ref.replace(/[A-Z]+/, ''));
    let c = this.cell(ref);
    if (!c) {
      if (v == null) return;
      let row = this.rows.get(n);
      if (!row) {
        row = this.doc.createElementNS(this.ns, 'row');
        row.setAttribute('r', String(n));
        const after = [...this.rows.keys()].filter((k) => k > n).sort((a, b) => a - b)[0];
        this.doc.getElementsByTagName('sheetData')[0].insertBefore(row, after ? this.rows.get(after)! : null);
        this.rows.set(n, row);
      }
      c = this.doc.createElementNS(this.ns, 'c');
      c.setAttribute('r', ref);
      const st = styleFrom && this.cell(styleFrom)?.getAttribute('s');
      if (st) c.setAttribute('s', st);
      const next = [...row.getElementsByTagName('c')].find((x) => colNo(x.getAttribute('r')!.replace(/\d+/g, '')) > colNo(col));
      row.insertBefore(c, next ?? null);
    }
    while (c.firstChild) c.removeChild(c.firstChild);
    c.removeAttribute('t');
    if (v == null) return;
    if (typeof v === 'object') {
      const f = this.doc.createElementNS(this.ns, 'f'); f.textContent = v.f; c.appendChild(f);
    } else if (typeof v === 'number') {
      const e = this.doc.createElementNS(this.ns, 'v'); e.textContent = String(v); c.appendChild(e);
    } else {
      c.setAttribute('t', 'inlineStr');
      const is = this.doc.createElementNS(this.ns, 'is'); const t = this.doc.createElementNS(this.ns, 't');
      t.textContent = v; is.appendChild(t); c.appendChild(is);
    }
  }
  /** 값이 달라졌을 때만 넣기 (같으면 손대지 않음: 숫자 1 과 글자 "1" 도 같게 봄) */
  put(ref: string, v: CellVal, styleFrom?: string) {
    const cur = this.get(ref);
    const norm = (x: CellVal) => (x == null || x === '' ? '' : typeof x === 'object' ? `=${x.f.replace(/^\+/, '')}` : String(x).trim());
    if (norm(cur) === norm(v)) return;
    this.set(ref, v, styleFrom);
  }
  /** 수식 칸의 예전 계산값을 지움 → 열 때 새로 계산 */
  dropCache() {
    for (const f of [...this.doc.getElementsByTagName('f')]) {
      const c = f.parentNode as Element;
      for (const v of [...c.getElementsByTagName('v')]) c.removeChild(v);
      if (['str', 'e', 'b'].includes(c.getAttribute('t') ?? '')) c.removeAttribute('t');
    }
  }
  xml() { return ser(this.doc); }
}

export class Book {
  private files: Record<string, Uint8Array>;
  private wb: Document;
  private sst: string[];
  private paths = new Map<string, string>();
  private open = new Map<string, Sheet>();
  constructor(b64: string) {
    this.files = unzipSync(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)));
    this.wb = parse(strFromU8(this.files['xl/workbook.xml']));
    const rels = parse(strFromU8(this.files['xl/_rels/workbook.xml.rels']));
    const ss = this.files['xl/sharedStrings.xml'] ? parse(strFromU8(this.files['xl/sharedStrings.xml'])) : null;
    this.sst = ss ? [...ss.getElementsByTagName('si')].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent ?? '').join('')) : [];
    const target = new Map([...rels.getElementsByTagName('Relationship')].map((r) => [r.getAttribute('Id')!, r.getAttribute('Target')!]));
    for (const s of this.wb.getElementsByTagName('sheet')) {
      const t = target.get(s.getAttributeNS(NS_REL, 'id') ?? s.getAttribute('r:id') ?? '');
      if (t) this.paths.set(s.getAttribute('name')!, `xl/${t.replace(/^\/?xl\//, '')}`);
    }
  }
  sheet(name: string) {
    const p = this.paths.get(name);
    if (!p) return null;
    if (!this.open.has(name)) this.open.set(name, new Sheet(strFromU8(this.files[p]), this.sst));
    return this.open.get(name)!;
  }
  /** 시트 이름 바꾸기 */
  rename(from: string, to: string) {
    const el = [...this.wb.getElementsByTagName('sheet')].find((x) => x.getAttribute('name') === from);
    if (!el || from === to) return;
    el.setAttribute('name', to);
    this.paths.set(to, this.paths.get(from)!); this.paths.delete(from);
    const s = this.open.get(from); if (s) { this.open.set(to, s); this.open.delete(from); }
  }
  get sheetNames() { return [...this.paths.keys()]; }
  blob() {
    for (const [name, s] of this.open) { s.dropCache(); this.files[this.paths.get(name)!] = strToU8(s.xml()); }
    let calc = this.wb.getElementsByTagName('calcPr')[0];
    if (!calc) { calc = this.wb.createElementNS(this.wb.documentElement.namespaceURI!, 'calcPr'); this.wb.documentElement.appendChild(calc); }
    calc.setAttribute('fullCalcOnLoad', '1');
    this.files['xl/workbook.xml'] = strToU8(ser(this.wb));
    return new Blob([zipSync(this.files, { level: 6 })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
}
