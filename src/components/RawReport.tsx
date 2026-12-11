import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { n0 } from '../lib/calc';
import { monthWeeks, weekName, workDays } from '../lib/week';
import type { ShipWeek } from '../types';
import { Card, CommitInput } from './ui';

const FONT = "'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif";
const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^\d.-]/g, '')) || 0);
const shipSum = (w?: ShipWeek) => (w ? w.rows.reduce((s, r) => s + (r.plan || 0), 0) : 0);
/** 모자라면 (괄호) */
const signed = (v: number | null) => (v == null ? '' : v < 0 ? `(${n0(-v)})` : n0(v));

type Col = { key: string; head: string; sub: string; raw: number | null; req: number | null; conf: number | null; dReq: number | null; dRaw: number | null; cur?: boolean; later?: boolean; total?: boolean };

function useReport(weeks: Record<string, ShipWeek>, sun: string) {
  return useMemo(() => {
    const { ym, month, n: curN } = weekName(sun);
    const suns = monthWeeks(ym);
    const cols: Col[] = suns.map((s) => {
      const w = weeks[s];
      const raw = w?.raw ?? null;
      const req = w?.request ?? null;
      const conf = w?.confirmed ?? null;
      return {
        key: s, head: `${weekName(s).n}주`, sub: `${workDays(s)}일`, raw, req, conf,
        dReq: conf != null && req != null ? conf - req : null,
        dRaw: conf != null && raw != null ? conf - raw : null,
        cur: s === sun, later: s > sun,
      };
    });
    const add = (xs: Col[], key: string, head: string, sub: string): Col => {
      const s = (f: (c: Col) => number | null) => (xs.some((c) => f(c) != null) ? xs.reduce((a, c) => a + (f(c) ?? 0), 0) : null);
      return { key, head, sub, raw: s((c) => c.raw), req: s((c) => c.req), conf: s((c) => c.conf), dReq: s((c) => c.dReq), dRaw: s((c) => c.dRaw), total: true };
    };
    const upto = cols.filter((c) => c.key <= sun);
    const days = (xs: string[]) => xs.reduce((a, s) => a + workDays(s), 0);
    const cum = add(upto, 'cum', `누계`, `~${curN}주 ${days(suns.filter((s) => s <= sun))}일`);
    const all = add(cols, 'all', `${month}월 합계`, `${days(suns)}일`);
    return { ym, month, curN, cols, cum, all };
  }, [weeks, sun]);
}

const ROWS: { k: 'raw' | 'req' | 'conf' | 'dReq' | 'dRaw'; label: string }[] = [
  { k: 'raw', label: '원료돈' },
  { k: 'req', label: '요청' },
  { k: 'conf', label: '확정' },
  { k: 'dReq', label: '요청대비' },
  { k: 'dRaw', label: '원료돈대비' },
];
const FIELD = { raw: 'raw', req: 'request', conf: 'confirmed' } as const;

/** 원료돈 주간 보고: 경기북부 외부판매 주차별 원료돈 · 요청 · 확정 · 요청대비 · 원료돈대비 + 누계 */
export function RawReport({ sun }: { sun: string }) {
  const { weeks, patchWeek } = useStore();
  const r = useReport(weeks, sun);
  const [img, setImg] = useState(false);
  const cols = [...r.cols, r.cum, r.all];
  const save = (s: string, k: 'raw' | 'req' | 'conf', v: string) =>
    patchWeek(s, () => ({ [FIELD[k]]: num(v) }), undefined).catch(() => {});

  return (
    <Card
      title={`원료돈 주간 보고 · ${r.month}월 (경기북부 외부판매)`}
      right={<button className="btn btn-dark btn-sm" onClick={() => setImg(true)}>보고용 표 만들기</button>}
    >
      <div className="overflow-x-auto">
        <table className="tbl fit rawrep">
          <thead>
            <tr>
              <th className="rr-label">구분</th>
              {cols.map((c) => (
                <th key={c.key} className={`${c.cur ? 'cur' : ''} ${c.total ? 'tot' : ''}`}>
                  {c.head}<span className="rr-sub">({c.sub})</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(({ k, label }) => (
              <tr key={k} className={k === 'dReq' || k === 'dRaw' ? 'rr-diff' : ''}>
                <td className="rr-label">{label}</td>
                {cols.map((c) => {
                  const v = c[k];
                  const cls = `${c.cur ? 'cur' : ''} ${c.total ? 'tot' : ''} ${c.later ? 'later' : ''} ${v != null && v < 0 ? 'neg' : ''}`;
                  if (!c.total && (k === 'raw' || k === 'req' || k === 'conf')) {
                    const ph = k === 'conf' && weeks[c.key] ? String(shipSum(weeks[c.key]) || '') : '';
                    return (
                      <td key={c.key} className={`cell ${cls}`}>
                        <CommitInput type="number" value={v ?? ''} placeholder={ph} onCommit={(x) => save(c.key, k, x)} aria-label={`${c.head} ${label}`} />
                      </td>
                    );
                  }
                  return <td key={c.key} className={`num ${cls}`}>{k === 'dReq' || k === 'dRaw' ? signed(v) : v == null ? '' : n0(v)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12px] text-[var(--muted)]">
        칸에 바로 입력합니다. 확정이 비어 있으면 그 주 인천 출하 합계가 흐리게 보입니다. 대비 = 확정 − 요청/원료돈, 괄호는 모자람.
        누계는 지금 보고 있는 주({r.curN}주)까지 합계입니다. 출하일 수는 월~금에서 공휴일과 다른 달 날짜를 뺀 값입니다.
      </p>
      {img && <ReportImage r={r} onClose={() => setImg(false)} />}
    </Card>
  );
}

type Report = ReturnType<typeof useReport>;

function cellText(c: Col, k: (typeof ROWS)[number]['k']) {
  const v = c[k];
  return k === 'dReq' || k === 'dRaw' ? signed(v) : v == null ? '' : n0(v);
}

/** 금요일 보고용: 엑셀에 붙여넣는 표(탭 구분) */
function asTsv(r: Report) {
  const cols = [...r.cols, r.cum, r.all];
  const lines = [['구분', ...cols.map((c) => `${c.head}(${c.sub})`)].join('\t')];
  for (const { k, label } of ROWS) lines.push([label, ...cols.map((c) => cellText(c, k))].join('\t'));
  return `■ 원료돈 출하계획 — ${r.month}월 ${r.curN}주 기준 (경기북부 외부판매)\n${lines.join('\n')}`;
}

function drawReport(r: Report) {
  const S = 2;
  const cols = [...r.cols, r.cum, r.all];
  const LBL = 110;
  const CW = 86;
  const W0 = LBL + cols.length * CW + 2;
  const TITLE = 44;
  const HEAD = 46;
  const ROW = 30;
  const H0 = TITLE + HEAD + ROWS.length * ROW + 2;
  const c = document.createElement('canvas');
  c.width = W0 * S;
  c.height = H0 * S;
  const g = c.getContext('2d')!;
  g.scale(S, S);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W0, H0);
  const text = (t: string, x: number, y: number, w: number, h: number, size = 13, color = '#111', align: 'center' | 'right' | 'left' = 'center', weight = 700) => {
    g.font = `${weight} ${size}px ${FONT}`;
    g.fillStyle = color;
    g.textBaseline = 'middle';
    g.textAlign = align;
    g.fillText(t, align === 'center' ? x + w / 2 : align === 'right' ? x + w - 10 : x + 4, y + h / 2 + 0.5, w - 6);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, wd = 1) => {
    g.strokeStyle = '#111';
    g.lineWidth = wd;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  };
  text(`■ 원료돈 출하계획표 — ${r.month}월 ${r.curN}주 기준`, 0, 0, W0, TITLE, 18, '#111', 'left', 800);
  const y0 = TITLE;
  // 머리 (노란 칸)
  g.fillStyle = '#ffff00';
  g.fillRect(0, y0, W0, HEAD);
  text('구 분', 0, y0, LBL, HEAD, 14);
  cols.forEach((col, i) => {
    const x = LBL + i * CW;
    if (col.total) { g.fillStyle = '#ffe699'; g.fillRect(x, y0, CW, HEAD); }
    if (col.cur) { g.fillStyle = '#c6efce'; g.fillRect(x, y0, CW, HEAD); }
    text(col.head, x, y0 + 4, CW, HEAD / 2 - 2, 13.5);
    text(`(${col.sub})`, x, y0 + HEAD / 2, CW, HEAD / 2 - 4, 11.5, '#d00000');
  });
  ROWS.forEach(({ k, label }, j) => {
    const y = y0 + HEAD + j * ROW;
    if (k === 'dReq' || k === 'dRaw') { g.fillStyle = '#f2f2f2'; g.fillRect(0, y, W0, ROW); }
    text(label, 0, y, LBL, ROW, 13);
    cols.forEach((col, i) => {
      const x = LBL + i * CW;
      if (col.total) { g.fillStyle = 'rgba(255,230,153,.35)'; g.fillRect(x, y, CW, ROW); }
      const v = col[k];
      text(cellText(col, k), x, y, CW, ROW, 13.5, v != null && v < 0 ? '#d00000' : '#111', 'right');
    });
    line(0, y, W0, y, j === 0 ? 1.5 : 0.6);
  });
  for (let i = 0; i <= cols.length; i++) line(LBL + i * CW, y0, LBL + i * CW, H0 - 1, i === r.cols.length ? 1.5 : 0.6);
  g.strokeStyle = '#111';
  g.lineWidth = 1.5;
  g.strokeRect(0.75, y0 + 0.75, W0 - 1.5, H0 - y0 - 1.5);
  return c;
}

function ReportImage({ r, onClose }: { r: Report; onClose: () => void }) {
  const { notify } = useStore();
  const [url, setUrl] = useState('');
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try { await Promise.race([document.fonts.load(`700 14px ${FONT}`, '원료돈'), new Promise((ok) => setTimeout(ok, 1500))]); } catch { /* 기본 글꼴 */ }
      if (!live) return;
      const c = drawReport(r);
      setCanvas(c);
      setUrl(c.toDataURL('image/png'));
    })();
    return () => { live = false; };
  }, [r]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  const copyTsv = async () => {
    try { await navigator.clipboard.writeText(asTsv(r)); notify('표를 복사했습니다. 엑셀·메일·카톡에 붙여넣기 하세요.'); } catch { notify('이 화면에서는 복사가 막혀 있습니다. 이미지를 저장해서 보내세요.', 'err'); }
  };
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
    <div className="sheet-back" onClick={onClose} role="dialog" aria-modal="true" aria-label="원료돈 보고용 표">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-bar">
          <b className="mr-auto">원료돈 보고용 표 · {r.month}월 {r.curN}주 기준</b>
          <a className={`btn btn-dark btn-sm ${url ? '' : 'pointer-events-none opacity-50'}`} href={url || undefined} download={`원료돈_${r.month}월${r.curN}주.png`}>이미지 저장</a>
          <button className="btn btn-line btn-sm" onClick={copyImage} disabled={!canvas}>이미지 복사</button>
          <button className="btn btn-line btn-sm" onClick={copyTsv}>표 복사(엑셀)</button>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>닫기</button>
        </div>
        <div className="sheet-img">{url ? <img src={url} alt={asTsv(r)} /> : <p className="p-10 text-center">만드는 중…</p>}</div>
      </div>
    </div>
  );
}
