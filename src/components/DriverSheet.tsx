import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { SEND_MSG, saveImage } from '../lib/share';
import { addDays, md } from '../lib/date';
import { DAYS, isHoliday, weekLabelDay } from '../lib/week';
import type { MoveRow, ShipRow, ShipWeek } from '../types';

export type SheetView = 'all' | 'ship' | 'move';

const FONT = "'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif";

type Day = { d: string; i: number; rows: ShipRow[]; sum: number };

const isLast = (r: ShipRow) => r.note.includes('막탕');
/** 참고 칸에서 막탕을 뺀 나머지 + 인천 외 출하처 */
const extra = (r: ShipRow) => {
  const note = r.note.replace(/막탕/g, '').replace(/^[\s,·/]+|[\s,·/]+$/g, '');
  return [r.vendor, r.dest && r.dest !== '인천' ? r.dest : '', note].filter(Boolean).join(' · ');
};

function useDays(wk: ShipWeek) {
  return useMemo<Day[]>(
    () =>
      Array.from({ length: 7 }, (_, i) => addDays(wk.week, i))
        .map((d, i) => {
          const rows = wk.rows.filter((r) => r.date === d && (r.farm || r.plan));
          return { d, i, rows, sum: rows.reduce((s, r) => s + (r.plan || 0), 0) };
        })
        .filter((x) => x.rows.length),
    [wk],
  );
}

const VEN_BG: Record<string, string> = { 농가축산: '#e2efda', 비앤피: '#fce4c4', 에이스푸드림: '#ddebf7', 이레팜: '#f8d7cf' };

/** 엑셀 「주간물류계획표」 모양 이미지: 왼쪽 출하 · 오른쪽 분양, 요일마다 줄 + 합계 줄 (글씨 크게) */
function draw(wk: ShipWeek, truck: number, view: SheetView = 'all', ven = ''): HTMLCanvasElement {
  const S = 2; // 선명하게 2배로 그림
  const LW = 462; // 출하 표 폭
  const GAP = 8;
  const RX = view === 'move' ? 0 : LW + GAP; // 분양 표 시작
  const W0 = view === 'ship' ? LW : RX + 460;
  const TITLE = 54;
  const SUB = 32;
  const H1 = 28;
  const H2 = 28;
  const LINE = 32;
  const SUM = 28;
  const FOOT = 32;
  const days = Array.from({ length: 7 }, (_, i) => addDays(wk.week, i));
  const ships = (d: string) => wk.rows.filter((r) => r.date === d && (r.farm || r.plan));
  const moves = (d: string) => wk.moves.filter((r) => r.date === d && (r.source || r.plan));
  const lines = days.map((d) => Math.max(4, view === 'move' ? 0 : ships(d).length, view === 'ship' ? 0 : moves(d).length));
  const top = TITLE + SUB + H1 + H2;
  const H0 = top + lines.reduce((s, n) => s + n * LINE + SUM, 0) + FOOT + 2;

  const c = document.createElement('canvas');
  c.width = W0 * S;
  c.height = H0 * S;
  const g = c.getContext('2d')!;
  g.scale(S, S);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W0, H0);

  const text = (t: string, x: number, y: number, w: number, h: number, o: { size?: number; weight?: number; color?: string; align?: 'center' | 'right' | 'left' } = {}) => {
    const { size = 19, weight = 700, color = '#111111', align = 'center' } = o;
    g.font = `${weight} ${size}px ${FONT}`;
    g.fillStyle = color;
    g.textBaseline = 'middle';
    g.textAlign = align;
    const tx = align === 'center' ? x + w / 2 : align === 'right' ? x + w - 7 : x + 6;
    g.fillText(t, tx, y + h / 2 + 0.5, w - 4);
  };
  const fill = (x: number, y: number, w: number, h: number, color: string) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  const hline = (x1: number, x2: number, y: number, dash = false, width = 1) => {
    g.strokeStyle = dash ? '#bdbdbd' : '#111111';
    g.lineWidth = width;
    g.setLineDash(dash ? [2, 2] : []);
    g.beginPath(); g.moveTo(x1, y + 0.5); g.lineTo(x2, y + 0.5); g.stroke();
  };
  const vline = (x: number, y1: number, y2: number, dash = false, width = 1) => {
    g.strokeStyle = dash ? '#bdbdbd' : '#111111';
    g.lineWidth = width;
    g.setLineDash(dash ? [2, 2] : []);
    g.beginPath(); g.moveTo(x + 0.5, y1); g.lineTo(x + 0.5, y2); g.stroke();
  };
  const box = (x: number, y: number, w: number, h: number, width = 1.5) => {
    g.strokeStyle = '#111111'; g.lineWidth = width; g.setLineDash([]);
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  };

  // 제목
  box(0, 0, W0, TITLE, 1.5);
  text(ven ? `※  출 하 계 획 표 (${ven})  ※` : view === 'move' ? '※  분 양 계 획 표  ※' : view === 'ship' ? '※  출 하 계 획 표  ※' : '※  주 간 물 류 계 획 표  ※', 0, 0, W0, TITLE, { size: ven ? 28 : 32, weight: 800 });
  // 날짜 · 업체 색 안내
  const sat = addDays(wk.week, 6);
  if (view !== 'move') text(`${wk.week} ~ ${sat}`, 0, TITLE, 230, SUB, { size: 14, weight: 700, color: '#333', align: 'left' });
  if (view !== 'ship') text(`${wk.week} ~ ${sat}`, RX, TITLE, 230, SUB, { size: 14, weight: 700, color: '#333', align: 'left' });
  // 이번 주에 쓰인 업체만 색 안내 (기본 3곳 + 이레팜 등)
  const vens = ven ? (VEN_BG[ven] ? [ven] : []) : [...new Set(['농가축산', '비앤피', '에이스푸드림', ...wk.rows.map((r) => r.vendor)])].filter((v) => VEN_BG[v]);
  const lw = vens.length > 3 ? 62 : 92;
  if (view !== 'move') vens.forEach((v, k) => {
    const lx = LW - vens.length * lw + k * lw;
    fill(lx + 2, TITLE + 4, lw - 4, SUB - 8, VEN_BG[v]);
    text(v, lx + 2, TITLE + 4, lw - 4, SUB - 8, { size: vens.length > 3 ? 11 : 13.5, weight: 700 });
  });

  type Col = { w: number; h: string };
  const shipCols: Col[] = [{ w: 58, h: '일자' }, { w: 96, h: '농 가' }, { w: 52, h: '두수' }, { w: 52, h: '출하처' }, { w: 112, h: '업체' }, { w: 92, h: '참고' }];
  const moveCols: Col[] = [{ w: 58, h: '일자' }, { w: 90, h: '자돈농장' }, { w: 60, h: '두수' }, { w: 90, h: '비육농장' }, { w: 62, h: '기타' }, { w: 100, h: '참고' }];

  const table = (x0: number, cols: Col[], title: string, foot: string, cells: (d: string) => { v: string[]; bg?: string; red?: boolean[] }[]) => {
    const xs = cols.reduce<number[]>((a, c) => [...a, a[a.length - 1] + c.w], [x0]);
    const tw = xs[xs.length - 1] - x0;
    const y0 = TITLE + SUB;
    // 머리
    text('일자', xs[0], y0, cols[0].w, H1 + H2, { size: 17 });
    text(title, xs[1], y0, tw - cols[0].w, H1, { size: 19, weight: 800 });
    hline(xs[1], x0 + tw, y0 + H1, true);
    cols.slice(1).forEach((c, k) => text(c.h, xs[k + 1], y0 + H1, c.w, H2, { size: 16 }));
    for (let k = 2; k < cols.length; k++) vline(xs[k], y0 + H1, y0 + H1 + H2);
    hline(x0, x0 + tw, top, false, 1.5);

    let y = top;
    days.forEach((d, di) => {
      const n = lines[di];
      const rs = cells(d);
      for (let j = 0; j < n; j++) {
        const r = rs[j];
        const ly = y + j * LINE;
        if (r?.bg) fill(xs[1], ly, tw - cols[0].w, LINE, r.bg);
        if (r) r.v.forEach((t, k) => t && text(t, xs[k + 1], ly, cols[k + 1].w, LINE, { size: 19, color: r.red?.[k] ? '#e00000' : '#111111' }));
        if (j > 0) hline(xs[1], x0 + tw, ly, true);
      }
      // 일자 칸
      const dn = DAYS[new Date(`${d}T00:00:00`).getDay()];
      const weekend = di === 0 || di === 6 || isHoliday(d);
      text(dn, xs[0], y + (n * LINE) / 2 - 24, cols[0].w, 24, { size: 19, color: weekend ? '#d62d20' : '#111111' });
      text(`${Number(d.slice(8, 10))}일`, xs[0], y + (n * LINE) / 2, cols[0].w, 24, { size: 18 });
      for (let k = 2; k < cols.length; k++) vline(xs[k], y, y + n * LINE, true);
      y += n * LINE;
      // 합계 줄
      const total = rs.reduce((s, r) => s + (Number(r.v[1]) || 0), 0);
      fill(x0, y, tw, SUM, '#d9d9d9');
      fill(xs[2], y, cols[2].w, SUM, '#ffffff');
      text('합계', xs[0], y, cols[0].w, SUM, { size: 16 });
      text(total ? total.toLocaleString() : '-', xs[2], y, cols[2].w, SUM, { size: 18, align: total ? 'right' : 'center' });
      hline(x0, x0 + tw, y, false, 1);
      y += SUM;
      hline(x0, x0 + tw, y, false, 1.5);
    });
    // 출하계
    const all = days.reduce((s, d) => s + cells(d).reduce((a, r) => a + (Number(r.v[1]) || 0), 0), 0);
    fill(x0, y, tw, FOOT, '#d9d9d9');
    fill(xs[2], y, cols[2].w, FOOT, '#ffffff');
    text(foot, xs[1], y, cols[1].w, FOOT, { size: 19, weight: 800 });
    text(all ? all.toLocaleString() : '-', xs[2], y, cols[2].w, FOOT, { size: 20, weight: 800, align: 'right' });
    vline(xs[1], top, y, false, 1);
    box(x0, y0, tw, y + FOOT - y0 + 1, 1.5);
  };

  if (view !== 'move') table(0, shipCols, '출          하', '출하계', (d) =>
    ships(d).map((r) => ({
      v: [r.farm, r.plan != null ? String(r.plan) : '', r.dest, r.vendor, r.note],
      bg: VEN_BG[r.vendor],
      red: [false, r.plan != null && r.plan !== truck, false, false, r.note.includes('막탕')],
    })),
  );
  if (view !== 'ship') table(RX, moveCols, '분          양', '분양계', (d) =>
    moves(d).map((r) => ({ v: [r.source, r.plan != null ? String(r.plan) : '', r.farm, r.barn, r.note], red: [false, false, false, false, r.note.includes('취소')] })),
  );
  return c;
}

function asText(days: Day[], label: string, ven = '') {
  const total = days.reduce((s, d) => s + d.sum, 0);
  const lines = [ven ? `[경기북부 출하] ${label} · ${ven}` : `[경기북부 출하] ${label} (출하처 인천)`, ''];
  for (const day of days) {
    lines.push(`■ ${DAYS[day.i]} ${md(day.d)} — ${day.sum}두`);
    for (const r of day.rows) {
      const sub = extra(r);
      lines.push(`  ${r.farm || '농가 미정'} ${r.plan ?? '-'}두${isLast(r) ? ' 막탕' : ''}${sub ? ` (${sub})` : ''}`);
    }
  }
  lines.push('', `합계 ${total}두 · ${days.reduce((s, d) => s + d.rows.length, 0)}차`);
  return lines.join('\n');
}

function movesText(wk: ShipWeek, label: string) {
  const ms = wk.moves.filter((m) => m.source || m.farm || m.plan).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const lines = [`[경기북부 분양] ${label}`, ''];
  const by = new Map<string, MoveRow[]>();
  for (const m of ms) by.set(m.date, [...(by.get(m.date) ?? []), m]);
  for (const [d, rs] of by) {
    const sum = rs.reduce((s, m) => s + (m.plan || 0), 0);
    lines.push(d ? `■ ${DAYS[new Date(`${d}T00:00:00`).getDay()]} ${md(d)} — ${sum}두` : `■ 날짜 미정 — ${sum}두`);
    for (const m of rs) {
      const sub = [m.barn, m.note].filter(Boolean).join(' · ');
      lines.push(`  ${m.source || '자돈 미정'} → ${m.farm || '비육 미정'} ${m.plan ?? '-'}두${sub ? ` (${sub})` : ''}`);
    }
  }
  lines.push('', `합계 ${ms.reduce((s, m) => s + (m.plan || 0), 0)}두 · ${ms.length}건`);
  return lines.join('\n');
}

async function copyText(t: string) {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = t;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** 기사님용: 운전 중에도 한눈에 보이는 큰 글씨 출하표 (이미지 · 글) */
export function DriverSheet({ wk, label, onClose }: { wk: ShipWeek; label: string; onClose: () => void }) {
  const { notify, params } = useStore();
  // 업체별: 그 업체 출하만 (분양 없음)
  const vendors = useMemo(() => [...new Set(wk.rows.filter((r) => r.farm || r.plan).map((r) => r.vendor).filter(Boolean))], [wk]);
  const [ven, setVen] = useState('');
  const wkV = useMemo(() => (ven ? { ...wk, rows: wk.rows.filter((r) => r.vendor === ven), moves: [] } : wk), [wk, ven]);
  const days = useDays(wkV);
  const hasMoves = wkV.moves.some((m) => m.source || m.farm || m.plan);
  const [view0, setView] = useState<SheetView>(() => (wk.rows.some((r) => r.farm || r.plan) ? 'all' : 'move'));
  const view: SheetView = ven ? 'ship' : view0;
  const empty = view === 'move' ? !hasMoves : view === 'ship' ? !days.length : !days.length && !hasMoves;
  const [url, setUrl] = useState('');
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      // 글꼴이 늦게 오면 기본 글꼴로 그려지므로 잠깐 기다림
      try { await Promise.race([document.fonts.load(`700 60px ${FONT}`, '경기북부두'), new Promise((r) => setTimeout(r, 1500))]); } catch { /* 기본 글꼴 */ }
      if (!live) return;
      if (empty) { setCanvas(null); setUrl(''); return; }
      const c = draw(wkV, params.truckSize || 60, view, ven);
      setCanvas(c);
      setUrl(c.toDataURL('image/png'));
    })();
    return () => { live = false; };
  }, [days, wkV, params.truckSize, view, empty, ven]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);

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
      notify('이미지를 복사했습니다. 카톡 대화창에 붙여넣기 하세요.');
    } catch {
      notify('이 화면에서는 이미지 복사가 막혀 있습니다. 이미지를 길게 누르거나 오른쪽 클릭해서 저장·복사하세요.', 'err');
    }
  };
  const txt = () => view === 'move' ? movesText(wkV, label) : view === 'ship' || !hasMoves ? asText(days, label, ven) : `${days.length ? asText(days, label) : ''}${days.length ? '\n\n' : ''}${movesText(wkV, label)}`;
  const copy = async () => notify((await copyText(txt())) ? '글을 복사했습니다. 카톡에 붙여넣기 하세요.' : '복사하지 못했습니다.');
  const file = `경기북부${view === 'move' ? '분양' : view === 'ship' ? '출하' : '물류'}${ven ? `_${ven}` : ''}_${md(weekLabelDay(wk.week)).replace('/', '-')}주.png`;

  return (
    <div className="sheet-back" onClick={onClose} role="dialog" aria-modal="true" aria-label="기사님용 출하표">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-bar">
          <b>기사님용 출하표</b>
          <div className="seg mr-auto" role="group" aria-label="보낼 내용">
            {([['all', '출하+분양'], ['ship', '출하만'], ['move', '분양만']] as const).map(([k, t]) => (
              <button key={k} type="button" className={!ven && view === k ? 'on' : ''} onClick={() => { setVen(''); setView(k); }}>{t}</button>
            ))}
          </div>
          {vendors.length > 1 && (
            <div className="seg" role="group" aria-label="업체별">
              {vendors.map((v) => (
                <button key={v} type="button" className={ven === v ? 'on' : ''} onClick={() => setVen(ven === v ? '' : v)}>{v}</button>
              ))}
            </div>
          )}
          <button className="btn btn-dark btn-sm" onClick={save} disabled={!canvas}>이미지 저장</button>
          <button className="btn btn-line btn-sm" onClick={copyImage} disabled={!canvas}>이미지 복사</button>
          <button className="btn btn-line btn-sm" onClick={copy} disabled={empty}>글로 복사</button>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="닫기">닫기</button>
        </div>
        <p className="px-4 pb-2 text-[12px] text-[var(--muted)]">「이미지 저장」 후 카카오톡 대화방에서 ＋ → 앨범으로 보내세요. 저장이 안 되면 그림을 눌러 크게 띄운 뒤 화면 캡처하세요. 60두가 아닌 두수와 &lsquo;막탕&rsquo;은 빨간 글씨로 나옵니다.</p>
        <div className="sheet-img">
          {!empty ? (url ? <img src={url} onClick={() => setBig(true)} title="눌러서 크게 보기" alt={txt()} /> : <p className="p-10 text-center">만드는 중…</p>) : <p className="p-10 text-center">{view === 'move' ? '이 주에 분양 계획이 없습니다.' : '이 주에 출하가 없습니다.'}</p>}
        </div>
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

/** 기사님용 표 미리보기 (개요 화면): 출하계획 화면의 「기사님용」 이미지와 같은 그림. 누르면 저장·복사 창 */
export function SheetPreview({ wk, label }: { wk: ShipWeek; label: string }) {
  const { params } = useStore();
  const days = useDays(wk);
  const hasMoves = wk.moves.some((m) => m.source || m.farm || m.plan);
  const view: SheetView = days.length ? 'all' : 'move';
  const empty = !days.length && !hasMoves;
  const [url, setUrl] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    (async () => {
      try { await Promise.race([document.fonts.load(`700 60px ${FONT}`, '경기북부두'), new Promise((r) => setTimeout(r, 1500))]); } catch { /* 기본 글꼴 */ }
      if (!live) return;
      setUrl(empty ? '' : draw(wk, params.truckSize || 60, view).toDataURL('image/png'));
    })();
    return () => { live = false; };
  }, [wk, params.truckSize, view, empty]);
  if (empty) return <p className="text-sm text-[var(--muted)]">이 주에 출하·분양 계획이 없습니다.</p>;
  return (
    <>
      {url ? <img src={url} alt={`${label} 기사님용 출하계획표`} className="sheet-preview" onClick={() => setOpen(true)} title="눌러서 크게 보기 · 저장 · 복사" /> : <p className="text-sm text-[var(--muted)]">만드는 중…</p>}
      {open && <DriverSheet wk={wk} label={label} onClose={() => setOpen(false)} />}
    </>
  );
}
