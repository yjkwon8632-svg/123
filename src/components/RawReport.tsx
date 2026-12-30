import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { SEND_MSG, saveImage } from '../lib/share';
import { n0 } from '../lib/calc';
import { monthWeeks, planWeeks, weekName } from '../lib/week';
import type { ShipWeek, TeamNums } from '../types';
import { Card, CommitInput } from './ui';

const FONT = "'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif";
const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^\d.-]/g, '')) || 0);
const shipSum = (w?: ShipWeek) => (w ? w.rows.reduce((s, r) => s + (r.plan || 0), 0) : 0);
const BLANK: TeamNums = { raw: null, req: null, conf: null };

/** 1팀 보고 구분. gn = 경기북부(외): 출하계획의 원료돈·요청·확정 칸을 그대로 씀 */
type Base = { key: string; label: string };
const BASE: Base[] = [
  { key: 'ichon', label: '이천(동복)' },
  { key: 'samjuk', label: '삼죽(동복)' },
  { key: 'eumDB', label: '음성(동복)' },
  { key: 'eumSS', label: '음성(신)' },
  { key: 'gn', label: '경기북부(외)' },
];
/** 보고 줄 순서: 기본 줄과 합계 줄 */
const LAYOUT: ({ base: string } | { sum: string; label: string; of: string[]; team?: boolean })[] = [
  { base: 'ichon' }, { base: 'samjuk' }, { base: 'eumDB' },
  { sum: 'dongbok', label: '동복 합계', of: ['ichon', 'samjuk', 'eumDB'] },
  { base: 'eumSS' },
  { sum: 'sinsun', label: '신선 합계', of: ['eumSS'] },
  { base: 'gn' },
  { sum: 'out', label: '외부 합계', of: ['gn'] },
  // 1팀 = 음성(동복) + 음성(신) + 경기북부(외)
  { sum: 'team1', label: '1팀 합계', of: ['eumDB', 'eumSS', 'gn'], team: true },
];

const pick = (w: ShipWeek | undefined, key: string): TeamNums =>
  !w ? BLANK : key === 'gn' ? { raw: w.raw, req: w.request, conf: w.confirmed } : (w.teams?.[key] ?? BLANK);
const ZERO: TeamNums = { raw: 0, req: 0, conf: 0 };
/** 새 양식: 그 달(ym)의 주(sun) 외부 숫자. 그 달 주차가 아닌(다른 달 이름의) 걸친 주는 영업일 0이면 0, 아니면 split[ym] */
const owns = (ym: string, sun: string) => weekName(sun).ym === ym;
const daysOf = (ym: string, sun: string) => planWeeks(ym).find((w) => w.sun === sun)?.days ?? 0;
const pickIn = (w: ShipWeek | undefined, ym: string, sun: string, key: string): TeamNums =>
  !isNew(ym) || owns(ym, sun) ? pick(w, key) : daysOf(ym, sun) === 0 ? ZERO : (w?.split?.[ym] ?? BLANK);
/** 보고하는 달의 주 목록: 새 양식은 1일이 든 주부터(그 주 이 달 영업일이 0이면 다음 주부터), 예전 양식은 그 달 이름의 주 */
const reportWeeks = (ym: string) => (isNew(ym) ? planWeeks(ym).map((w) => w.sun) : monthWeeks(ym));
const weekNo = (ym: string, sun: string) => reportWeeks(ym).indexOf(sun) + 1;
/** 누계에는 요청·확정이 둘 다 들어간 주만 넣음 */
const entered = (v: TeamNums) => v.req != null && v.conf != null;
/** 주 제목: 새 양식은 「2주」, 영업일이 5일이 아니면 「1주(0)」 */
const wkTitle = (ym: string, sun: string) => {
  const n = weekNo(ym, sun);
  if (!isNew(ym)) return `${Number(ym.slice(5))}월${n}주`;
  const d = daysOf(ym, sun);
  const m = Number(ym.slice(5));
  return d === 5 ? `${m}월 ${n}주` : `${m}월 ${n}주(${d})`;
};
/** 누계 표: list 주들 중 요청·확정이 들어간 주만 더함. 새 양식은 제목에 그 달 영업일 합계 */
function cumBlock(weeks: Record<string, ShipWeek>, ym: string, list: string[]): Block {
  const month = Number(ym.slice(5));
  const used = new Set<string>();
  const ls = lines((k) => list.map((s) => { const v = pickIn(weeks[s], ym, s, k); if (entered(v)) used.add(s); return entered(v) ? v : BLANK; }).reduce(addT, BLANK), ym);
  // 괄호 = 그 달 전체 영업일 합계 (1월 = 20)
  const days = reportWeeks(ym).reduce((t, s) => t + daysOf(ym, s), 0);
  return { title: isNew(ym) ? `${month}월 누계(${days})` : `${month}월누계`, lines: ls };
}

const addN = (a: number | null, b: number | null) => (a == null && b == null ? null : (a ?? 0) + (b ?? 0));
const addT = (a: TeamNums, b: TeamNums): TeamNums => ({ raw: addN(a.raw, b.raw), req: addN(a.req, b.req), conf: addN(a.conf, b.conf) });

/** 2027년 1월부터 새 양식: 외부(경기북부 외) 한 줄만 보고 */
const NEW_FROM = '2027-01';
const isNew = (ym: string) => ym >= NEW_FROM;
const NEW_LAYOUT: typeof LAYOUT = [{ base: 'gn' }];

type Line = { key: string; label: string; v: TeamNums; kind: 'base' | 'sum' | 'team' };
type Block = { title: string; lines: Line[] };

function lines(get: (key: string) => TeamNums, ym: string): Line[] {
  return (isNew(ym) ? NEW_LAYOUT : LAYOUT).map((l) =>
    'base' in l
      ? { key: l.base, label: isNew(ym) && l.base === 'gn' ? '외부' : BASE.find((b) => b.key === l.base)!.label, v: get(l.base), kind: 'base' as const }
      : { key: l.sum, label: l.label, v: l.of.map(get).reduce(addT, BLANK), kind: l.team ? ('team' as const) : ('sum' as const) },
  );
}

function useReport(weeks: Record<string, ShipWeek>, ym: string, sun: string) {
  return useMemo(() => {
    const month = Number(ym.slice(5));
    const n = weekNo(ym, sun);
    const upto = reportWeeks(ym).filter((s) => s <= sun);
    const week: Block = { title: wkTitle(ym, sun), lines: lines((k) => pickIn(weeks[sun], ym, sun, k), ym) };
    const cum = cumBlock(weeks, ym, upto);
    return { month, n, week, cum };
  }, [weeks, ym, sun]);
}
type Report = ReturnType<typeof useReport>;

const dReq = (v: TeamNums) => (v.conf != null && v.req != null ? v.conf - v.req : null);
const dRaw = (v: TeamNums) => (v.conf != null && v.raw != null ? v.conf - v.raw : null);
/** 마이너스는 주·누계 모두 -240 */
const fmtDiff = (x: number | null) => (x == null ? '' : x < 0 ? `-${n0(-x)}` : n0(x));
const fmt = (x: number | null) => (x == null ? '' : n0(x));
const HEADS = ['원료돈', '요청', '확정', '요청대비', '원료돈대비'];

function cells(l: Line) {
  return [fmt(l.v.raw), fmt(l.v.req), fmt(l.v.conf), fmtDiff(dReq(l.v)), fmtDiff(dRaw(l.v))];
}

/** 원료돈 주간 보고: 1팀 구분별 이번 주 · 월 누계 */
export function RawReport({ sun: pageSun }: { sun: string }) {
  const { weeks, patchWeek } = useStore();
  // 보고 주차: 기본은 위에서 고른 주, 이 달 다른 주(1주·2주…)도 눌러서 볼 수 있음
  const [sel, setSel] = useState({ ym: weekName(pageSun).ym, sun: pageSun });
  useEffect(() => setSel({ ym: weekName(pageSun).ym, sun: pageSun }), [pageSun]);
  const { ym, sun } = sel;
  const setSun = (s: string) => setSel({ ym, sun: s });
  const r = useReport(weeks, ym, sun);
  const mw = reportWeeks(ym);
  // 새 양식에서 다른 달 이름의 걸친 주: 영업일 0이면 0 고정, 아니면 이 달 몫(split)에 따로 입력
  const splitWk = isNew(ym) && !owns(ym, sun);
  const zeroWk = splitWk && daysOf(ym, sun) === 0;
  const [img, setImg] = useState(false);
  const [plan, setPlan] = useState(false);
  const wk = weeks[sun];

  const save = (key: string, k: keyof TeamNums, v: string) => {
    const val = num(v);
    patchWeek(sun, (c) =>
      splitWk
        ? { split: { ...(c.split ?? {}), [ym]: { ...(c.split?.[ym] ?? BLANK), [k]: val } } }
        : key === 'gn'
        ? { [k === 'raw' ? 'raw' : k === 'req' ? 'request' : 'confirmed']: val }
        : { teams: { ...(c.teams ?? {}), [key]: { ...(c.teams?.[key] ?? BLANK), [k]: val } } },
    ).catch(() => {});
  };

  return (
    <Card
      title={`원료돈 주간 보고 · 1팀`}
      right={
        <span className="flex flex-wrap gap-2">
          <button className="btn btn-line btn-sm" onClick={() => setPlan(true)}>{r.month}월 원료돈 계획</button>
          <button className="btn btn-dark btn-sm" onClick={() => setImg(true)}>보고용 표 만들기</button>
        </span>
      }
    >
      <div className="rr-weeks" role="tablist" aria-label="보고 주차">
        {mw.map((s) => (
          <button key={s} role="tab" aria-selected={s === sun} className={`btn btn-sm ${s === sun ? 'btn-dark' : 'btn-line'}`} onClick={() => setSun(s)}>
            {isNew(ym) ? <Small t={wkTitle(ym, s)} /> : `${weekNo(ym, s)}주`}
          </button>
        ))}
      </div>
      <div className={`rawrep-grid${isNew(ym) ? ' rawrep-col' : ''}`}>
        <ReportTable block={r.week} tone="wk" center={isNew(ym)}
          edit={(l, k) => {
            if (l.kind !== 'base' || zeroWk) return null;
            const ph = !splitWk && l.key === 'gn' && k === 'conf' && shipSum(wk) ? String(shipSum(wk)) : '';
            return <CommitInput type="number" value={l.v[k] ?? ''} placeholder={ph} onCommit={(x) => save(l.key, k, x)} aria-label={`${l.label} ${k}`} />;
          }} />
        <ReportTable block={r.cum} tone="cum" center={isNew(ym)} />
      </div>
      <p className="mt-2 text-[12px] text-[var(--muted)]">
        왼쪽 주 표의 원료돈·요청·확정에 바로 입력합니다. 경기북부(외)는 위 출하계획과 같은 칸이고, 확정이 비어 있으면 출하계획 합계가 흐리게 보입니다.
        대비 = 확정 − 요청/원료돈. 누계는 이 달 1주부터 {r.n}주까지 중 요청·확정이 모두 들어간 주만 더합니다. {isNew(ym) ? '2027년 1월부터는 새 양식으로 외부(경기북부 외) 한 줄만 보고합니다. 1주는 1일이 든 주이고, 그 주에 이 달 영업일이 없으면 다음 주가 1주입니다.' : '1팀 합계 = 음성(동복) + 음성(신) + 경기북부(외).'}
        {zeroWk && <b> 이 주는 {r.month}월 영업일이 0이라 0으로 고정됩니다.</b>}
        {splitWk && !zeroWk && <b> 이 주는 앞뒤 달에 걸친 주라, 여기 넣는 숫자는 {r.month}월 몫으로 따로 저장됩니다.</b>}
      </p>
      {img && <ReportImage title={`원료돈 보고용 표 · ${r.week.title}`} file={`원료돈_${r.week.title}.png`} make={() => drawReport(r, isNew(ym))} tsv={asTsv(r)} onClose={() => setImg(false)} />}
      {plan && <MonthPlan ym={ym} cur={sun} onPick={(s) => { setSun(s); setPlan(false); }} onClose={() => setPlan(false)} />}
    </Card>
  );
}

/** 「1월 1주(0)」의 괄호(영업일)만 작게 */
const splitParen = (t: string) => { const m = t.match(/^(.*?)(\(\d+\))$/); return m ? [m[1], m[2]] : [t, '']; };
function Small({ t }: { t: string }) {
  const [a, b] = splitParen(t);
  return <span className="rr-t">{a}{b && <span className="rr-days">{b}</span>}</span>;
}

function ReportTable({ block, tone, edit, center }: { block: Block; tone: 'wk' | 'cum'; edit?: (l: Line, k: keyof TeamNums) => React.ReactNode; center?: boolean }) {
  return (
    <table className={`tbl fit rawrep${center ? ' rr-center' : ''}`}>
      {center && <colgroup>{Array.from({ length: 6 }, (_, i) => <col key={i} style={{ width: `${100 / 6}%` }} />)}</colgroup>}
      <thead>
        <tr><th className={`rr-title ${tone}`}><Small t={block.title} /></th>{HEADS.map((h) => <th key={h}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {block.lines.map((l) => {
          const text = cells(l);
          const diffs = [dReq(l.v), dRaw(l.v)];
          return (
            <tr key={l.key} className={`rr-${l.kind}`}>
              <td className="rr-label">{l.label}</td>
              {(['raw', 'req', 'conf'] as const).map((k, i) => {
                const e = edit?.(l, k);
                return e ? <td key={k} className="cell">{e}</td> : <td key={k} className="num">{text[i]}</td>;
              })}
              {diffs.map((d, i) => <td key={i} className={`num ${d != null && d < 0 ? 'neg' : ''}`}>{text[3 + i]}</td>)}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** 금요일 보고용: 엑셀에 붙여넣는 표(탭 구분), 주 · 누계 나란히 */
function blocksTsv(bs: Block[]) {
  const head = bs.map((b) => [b.title, ...HEADS].join('\t')).join('\t\t');
  const body = bs[0].lines.map((_, i) => bs.map((b) => [b.lines[i].label, ...cells(b.lines[i])].join('\t')).join('\t\t'));
  return [head, ...body].join('\n');
}
const asTsv = (r: Report) => blocksTsv([r.week, r.cum]);

const FILL = { sum: '#ffff00', team: '#fce4d6', base: '#ffffff' };

const WK_FILL = '#a9d08e';
const CUM_FILL = '#f4b084';

/** 보고 표 여러 개를 한 줄에 perRow 개씩 그림 */
function drawBlocks(items: { b: Block; fill: string }[], perRow: number, center = false) {
  const S = 2;
  // 새 양식(center): 6칸 같은 너비
  const LBL = center ? 110 : 150;
  const CW = center ? 110 : 96;
  const TW = LBL + CW * 5;
  const GAP = 16;
  const ROW = 40;
  const TH = ROW * (items[0].b.lines.length + 1);
  const cols = Math.min(perRow, items.length);
  const rows = Math.ceil(items.length / perRow);
  const W0 = TW * cols + GAP * (cols - 1);
  const H0 = TH * rows + GAP * (rows - 1);
  const c = document.createElement('canvas');
  c.width = W0 * S;
  c.height = H0 * S;
  const g = c.getContext('2d')!;
  g.scale(S, S);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W0, H0);
  const text = (t: string, x: number, y: number, w: number, color = '#111', align: 'center' | 'right' = 'center', weight = 600, size = 21) => {
    g.font = `${weight} ${size}px ${FONT}`;
    g.fillStyle = color;
    g.textBaseline = 'middle';
    g.textAlign = align;
    g.fillText(t, align === 'center' ? x + w / 2 : x + w - 9, y + ROW / 2 + 1, w - 6);
  };
  const table = (x0: number, y0: number, b: Block, title: string) => {
    g.fillStyle = title;
    g.fillRect(x0, y0, LBL, ROW);
    {
      // 괄호(영업일)는 작은 글씨로
      const [a, p] = splitParen(b.title);
      g.textBaseline = 'middle';
      g.font = `800 21px ${FONT}`;
      const wa = g.measureText(a).width;
      g.font = `700 15px ${FONT}`;
      const wp = p ? g.measureText(p).width : 0;
      const x = x0 + (LBL - wa - wp) / 2;
      g.fillStyle = '#111';
      g.textAlign = 'left';
      g.font = `800 21px ${FONT}`;
      g.fillText(a, x, y0 + ROW / 2 + 1);
      if (p) { g.font = `700 15px ${FONT}`; g.fillText(p, x + wa, y0 + ROW / 2 + 2); }
    }
    HEADS.forEach((h, i) => text(h, x0 + LBL + i * CW, y0, CW, '#111', 'center', 700, 18));
    b.lines.forEach((l, j) => {
      const y = y0 + ROW * (j + 1);
      g.fillStyle = FILL[l.kind];
      g.fillRect(x0, y, TW, ROW);
      text(l.label, x0, y, LBL, '#111', 'center', l.kind === 'base' ? 600 : 800);
      const t = cells(l);
      const neg = [false, false, false, (dReq(l.v) ?? 0) < 0, (dRaw(l.v) ?? 0) < 0];
      t.forEach((s, i) => text(s, x0 + LBL + i * CW, y, CW, neg[i] ? '#e00000' : '#111', center ? 'center' : 'right', l.kind === 'base' ? 600 : 800));
    });
    g.strokeStyle = '#7f7f7f';
    g.lineWidth = 0.8;
    for (let j = 0; j <= b.lines.length + 1; j++) { g.beginPath(); g.moveTo(x0, y0 + j * ROW + 0.5); g.lineTo(x0 + TW, y0 + j * ROW + 0.5); g.stroke(); }
    for (let i = 0; i <= 6; i++) { const x = i === 0 ? x0 : x0 + LBL + (i - 1) * CW; g.beginPath(); g.moveTo(x + 0.5, y0); g.lineTo(x + 0.5, y0 + TH); g.stroke(); }
    g.strokeStyle = '#111';
    g.lineWidth = 1.2;
    g.strokeRect(x0 + 0.6, y0 + 0.6, TW - 1.2, TH - 1.2);
  };
  items.forEach((it, i) => table((i % perRow) * (TW + GAP), Math.floor(i / perRow) * (TH + GAP), it.b, it.fill));
  return c;
}

const drawReport = (r: Report, center = false) => drawBlocks([{ b: r.week, fill: WK_FILL }, { b: r.cum, fill: CUM_FILL }], center ? 1 : 2, center);

function ReportImage({ title, file, make, tsv, onClose }: { title: string; file: string; make: () => HTMLCanvasElement; tsv: string; onClose: () => void }) {
  const { notify } = useStore();
  const [url, setUrl] = useState('');
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try { await Promise.race([document.fonts.load(`500 14px ${FONT}`, '원료돈'), new Promise((ok) => setTimeout(ok, 1500))]); } catch { /* 기본 글꼴 */ }
      if (!live) return;
      const c = make();
      setCanvas(c);
      setUrl(c.toDataURL('image/png'));
    })();
    return () => { live = false; };
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  const copyTsv = async () => {
    try { await navigator.clipboard.writeText(tsv); notify('표를 복사했습니다. 엑셀·메일에 붙여넣기 하세요.'); } catch { notify('이 화면에서는 복사가 막혀 있습니다. 이미지를 저장해서 보내세요.', 'err'); }
  };
  const save = async () => {
    const res = await saveImage(canvas!, file);
    if (res === 'no') {
      // claude.ai 밖(개발 화면 등): 브라우저 내려받기
      const a = document.createElement('a');
      a.href = url;
      a.download = file;
      a.click();
      return;
    }
    if (SEND_MSG[res]) notify(SEND_MSG[res], res === 'saved' ? 'ok' : 'err');
  };
  const [big, setBig] = useState(false);
  const copyImage = async () => {
    try {
      const blob = await new Promise<Blob>((ok, no) => canvas!.toBlob((b) => (b ? ok(b) : no()), 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      notify('이미지를 복사했습니다.');
    } catch {
      notify('이 화면에서는 이미지 복사가 막혀 있습니다. 이미지를 길게 누르거나 오른쪽 클릭해서 저장·복사하세요.', 'err');
    }
  };
  return (
    <div className="sheet-back" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-bar">
          <b className="mr-auto">{title}</b>
          <button className="btn btn-dark btn-sm" onClick={save} disabled={!canvas}>이미지 저장</button>
          <button className="btn btn-line btn-sm" onClick={copyImage} disabled={!canvas}>이미지 복사</button>
          <button className="btn btn-line btn-sm" onClick={copyTsv}>표 복사(엑셀)</button>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>닫기</button>
        </div>
        <p className="px-4 pb-2 text-[12px] text-[var(--muted)]">「이미지 저장」 후 카카오톡 대화방에서 ＋ → 앨범으로 보내세요. 저장이 안 되면 그림을 눌러 크게 띄운 뒤 화면 캡처하세요.</p>
        <div className="sheet-img">{url ? <img src={url} onClick={() => setBig(true)} title="눌러서 크게 보기" alt={tsv} /> : <p className="p-10 text-center">만드는 중…</p>}</div>
      </div>
      {big && url && (
        <div className="bigimg" onClick={(e) => { e.stopPropagation(); setBig(false); }} role="button" aria-label="닫기">
          <img src={url} alt="" />
          <span>화면 캡처 후 카톡으로 보내세요 · 누르면 닫힘</span>
        </div>
      )}
    </div>
  );
}

/** 월간 원료돈 계획: 이 달 주차별 1팀 보고 표를 나란히 (보고하시던 엑셀처럼) + 월 누계 */
function MonthPlan({ ym, cur, onPick, onClose }: { ym: string; cur: string; onPick: (sun: string) => void; onClose: () => void }) {
  const { weeks } = useStore();
  const [img, setImg] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !img && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose, img]);
  const month = Number(ym.slice(5));
  const ws = reportWeeks(ym);
  const nw = isNew(ym);
  const blocks = ws.map((s) => ({ s, b: { title: wkTitle(ym, s), lines: lines((k) => pickIn(weeks[s], ym, s, k), ym) } as Block }));
  // 누계는 지금 보는 주까지 (앞으로의 주 원료돈이 대비에 섞이지 않게)
  const cum = cumBlock(weeks, ym, ws.filter((s) => s <= cur));
  return (
    <div className="sheet-back" onClick={onClose} role="dialog" aria-modal="true" aria-label={`${month}월 원료돈 계획`}>
      <div className="sheet sheet-wide" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-bar">
          <b className="mr-auto">{month}월 원료돈 계획 · 1팀</b>
          <button className="btn btn-dark btn-sm" onClick={() => setImg(true)}>이미지 저장</button>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>닫기</button>
        </div>
        <div className={`monthgrid${nw ? ' monthgrid-col' : ''}`}>
          {blocks.map(({ s, b }) => (
            <div key={s} className={`monthcell ${s === cur ? 'cur' : ''}`} onClick={() => onPick(s)} title="눌러서 이 주 보고 보기">
              <ReportTable block={b} tone="wk" center={nw} />
            </div>
          ))}
          <div className="monthcell"><ReportTable block={cum} tone="cum" center={nw} /></div>
        </div>
        {img && (
          <ReportImage
            title={`${month}월 원료돈 계획 · 1팀`}
            file={`원료돈_${month}월_계획.png`}
            make={() => drawBlocks([...blocks.map(({ b }) => ({ b, fill: WK_FILL })), { b: cum, fill: CUM_FILL }], nw ? 1 : 3, nw)}
            tsv={blocksTsv([...blocks.map(({ b }) => b), cum])}
            onClose={() => setImg(false)}
          />
        )}
        <p className="px-4 pb-4 text-[12px] text-[var(--muted)]">숫자는 주간 보고 표에서 넣은 값입니다. 주 표를 누르면 그 주 보고로 넘어가 고칠 수 있습니다.</p>
      </div>
    </div>
  );
}
