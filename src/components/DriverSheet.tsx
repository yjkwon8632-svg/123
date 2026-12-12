import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { SEND_MSG, saveImage } from '../lib/share';
import { addDays, md } from '../lib/date';
import { DAYS } from '../lib/week';
import type { ShipRow, ShipWeek } from '../types';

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

const VEN_BG: Record<string, string> = { 농가축산: '#e2efda', 비앤피: '#fce4c4', 에이스푸드림: '#ddebf7' };

/** 엑셀 「주간물류계획표」 모양 이미지: 출하 표 위 · 분양 표 아래 (태블릿·휴대폰에서 크게 보이게 세로로 쌓음) */
function draw(wk: ShipWeek, truck: number): HTMLCanvasElement {
  const S = 2; // 선명하게 2배로 그림
  const W0 = 900;
  const FS = 24; // 본문 글씨
  const TITLE = 66;
  const SUB = 40;
  const H1 = 34;
  const H2 = 36;
  const LINE = 46;
  const SUM = 40;
  const FOOT = 44;
  const GAP = 26;
  const days = Array.from({ length: 7 }, (_, i) => addDays(wk.week, i));
  const ships = (d: string) => wk.rows.filter((r) => r.date === d && (r.farm || r.plan));
  const moves = (d: string) => wk.moves.filter((r) => r.date === d && (r.source || r.plan));
  const hasMoves = wk.moves.some((r) => r.source || r.plan);
  // 줄 수: 적힌 줄만 (없는 날은 빈 줄 1)
  const shipLines = days.map((d) => Math.max(1, ships(d).length));
  const moveLines = days.map((d) => Math.max(1, moves(d).length));
  const tableH = (ls: number[]) => H1 + H2 + ls.reduce((s, n) => s + n * LINE + SUM, 0) + FOOT;
  const H0 = TITLE + SUB + tableH(shipLines) + (hasMoves ? GAP + tableH(moveLines) : 0) + 4;

  const c = document.createElement('canvas');
  c.width = W0 * S;
  c.height = H0 * S;
  const g = c.getContext('2d')!;
  g.scale(S, S);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W0, H0);

  const text = (t: string, x: number, y: number, w: number, h: number, o: { size?: number; weight?: number; color?: string; align?: 'center' | 'right' | 'left' } = {}) => {
    const { size = FS, weight = 700, color = '#111111', align = 'center' } = o;
    g.font = `${weight} ${size}px ${FONT}`;
    g.fillStyle = color;
    g.textBaseline = 'middle';
    g.textAlign = align;
    const tx = align === 'center' ? x + w / 2 : align === 'right' ? x + w - 10 : x + 8;
    g.fillText(t, tx, y + h / 2 + 1, w - 6);
  };
  const fill = (x: number, y: number, w: number, h: number, color: string) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  const hline = (x1: number, x2: number, y: number, dash = false, width = 1) => {
    g.strokeStyle = dash ? '#bdbdbd' : '#111111';
    g.lineWidth = width;
    g.setLineDash(dash ? [3, 3] : []);
    g.beginPath(); g.moveTo(x1, y + 0.5); g.lineTo(x2, y + 0.5); g.stroke();
  };
  const vline = (x: number, y1: number, y2: number, dash = false, width = 1) => {
    g.strokeStyle = dash ? '#bdbdbd' : '#111111';
    g.lineWidth = width;
    g.setLineDash(dash ? [3, 3] : []);
    g.beginPath(); g.moveTo(x + 0.5, y1); g.lineTo(x + 0.5, y2); g.stroke();
  };
  const box = (x: number, y: number, w: number, h: number, width = 2) => {
    g.strokeStyle = '#111111'; g.lineWidth = width; g.setLineDash([]);
    g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  };

  // 제목 · 날짜 · 업체 색 안내
  box(0, 0, W0, TITLE, 2);
  text('※  주 간 물 류 계 획 표  ※', 0, 0, W0, TITLE, { size: 38, weight: 800 });
  const sat = addDays(wk.week, 6);
  text(`${wk.week} ~ ${sat}`, 0, TITLE, 330, SUB, { size: 20, color: '#333', align: 'left' });
  ['농가축산', '비앤피', '에이스푸드림'].forEach((v, k) => {
    const lw = 160;
    const lx = W0 - 3 * (lw + 6) + k * (lw + 6);
    fill(lx, TITLE + 6, lw, SUB - 12, VEN_BG[v]);
    text(v, lx, TITLE + 6, lw, SUB - 12, { size: 18 });
  });

  type Col = { w: number; h: string };
  const table = (y0: number, cols: Col[], title: string, ls: number[], cells: (d: string) => { v: string[]; bg?: string; red?: boolean[] }[]) => {
    const xs = cols.reduce<number[]>((a, col) => [...a, a[a.length - 1] + col.w], [0]);
    const tw = xs[xs.length - 1];
    text('일자', xs[0], y0, cols[0].w, H1 + H2, { size: 22 });
    text(title, xs[1], y0, tw - cols[0].w, H1, { size: 24, weight: 800 });
    hline(xs[1], tw, y0 + H1, true);
    cols.slice(1).forEach((col, k) => text(col.h, xs[k + 1], y0 + H1, col.w, H2, { size: 20 }));
    for (let k = 2; k < cols.length; k++) vline(xs[k], y0 + H1, y0 + H1 + H2);
    const top = y0 + H1 + H2;
    hline(0, tw, top, false, 2);

    let y = top;
    let all = 0;
    days.forEach((d, di) => {
      const n = ls[di];
      const rs = cells(d);
      for (let j = 0; j < n; j++) {
        const r = rs[j];
        const ly = y + j * LINE;
        if (r?.bg) fill(xs[1], ly, tw - cols[0].w, LINE, r.bg);
        if (r) r.v.forEach((t, k) => t && text(t, xs[k + 1], ly, cols[k + 1].w, LINE, { color: r.red?.[k] ? '#e00000' : '#111111', align: k === 1 ? 'right' : 'center' }));
        if (j > 0) hline(xs[1], tw, ly, true);
      }
      const weekend = di === 0 || di === 6;
      const dn = DAYS[new Date(`${d}T00:00:00`).getDay()];
      text(`${dn} ${Number(d.slice(8, 10))}일`, xs[0], y, cols[0].w, n * LINE, { size: 22, color: weekend ? '#d62d20' : '#111111' });
      for (let k = 2; k < cols.length; k++) vline(xs[k], y, y + n * LINE, true);
      y += n * LINE;
      const total = rs.reduce((s, r) => s + (Number(r.v[1]) || 0), 0);
      all += total;
      fill(0, y, tw, SUM, '#d9d9d9');
      fill(xs[2], y, cols[2].w, SUM, '#ffffff');
      text('합계', xs[0], y, cols[0].w, SUM, { size: 20 });
      text(total ? total.toLocaleString() : '-', xs[2], y, cols[2].w, SUM, { size: 22, align: total ? 'right' : 'center' });
      hline(0, tw, y, false, 1);
      y += SUM;
      hline(0, tw, y, false, 2);
    });
    fill(0, y, tw, FOOT, '#d9d9d9');
    fill(xs[2], y, cols[2].w, FOOT, '#ffffff');
    text('출하계', xs[1], y, cols[1].w, FOOT, { size: 24, weight: 800 });
    text(all ? all.toLocaleString() : '-', xs[2], y, cols[2].w, FOOT, { size: 26, weight: 800, align: 'right' });
    vline(xs[1], top, y, false, 1);
    box(0, y0, tw, y + FOOT - y0, 2);
    return y + FOOT;
  };

  const shipCols: Col[] = [{ w: 116, h: '일자' }, { w: 180, h: '농 가' }, { w: 96, h: '두수' }, { w: 96, h: '출하처' }, { w: 176, h: '업체' }, { w: 236, h: '참고' }];
  const moveCols: Col[] = [{ w: 116, h: '일자' }, { w: 170, h: '자돈농장' }, { w: 106, h: '두수' }, { w: 170, h: '비육농장' }, { w: 120, h: '기타' }, { w: 218, h: '참고' }];
  const end = table(TITLE + SUB, shipCols, '출      하', shipLines, (d) =>
    ships(d).map((r) => ({
      v: [r.farm, r.plan != null ? String(r.plan) : '', r.dest, r.vendor, r.note],
      bg: VEN_BG[r.vendor],
      red: [false, r.plan != null && r.plan !== truck, false, false, r.note.includes('막탕')],
    })),
  );
  if (hasMoves) {
    table(end + GAP, moveCols, '분      양', moveLines, (d) =>
      moves(d).map((r) => ({ v: [r.source, r.plan != null ? String(r.plan) : '', r.farm, r.barn, r.note] })),
    );
  }
  return c;
}

function asText(days: Day[], label: string) {
  const total = days.reduce((s, d) => s + d.sum, 0);
  const lines = [`[경기북부 출하] ${label} (출하처 인천)`, ''];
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
  const days = useDays(wk);
  const [url, setUrl] = useState('');
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      // 글꼴이 늦게 오면 기본 글꼴로 그려지므로 잠깐 기다림
      try { await Promise.race([document.fonts.load(`700 60px ${FONT}`, '경기북부두'), new Promise((r) => setTimeout(r, 1500))]); } catch { /* 기본 글꼴 */ }
      if (!live || !days.length) return;
      const c = draw(wk, params.truckSize || 60);
      setCanvas(c);
      setUrl(c.toDataURL('image/png'));
    })();
    return () => { live = false; };
  }, [days, wk, params.truckSize]);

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
  const copy = async () => notify((await copyText(asText(days, label))) ? '글을 복사했습니다. 카톡에 붙여넣기 하세요.' : '복사하지 못했습니다.');
  const file = `경기북부출하_${md(wk.week).replace('/', '-')}주.png`;

  return (
    <div className="sheet-back" onClick={onClose} role="dialog" aria-modal="true" aria-label="기사님용 출하표">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-bar">
          <b className="mr-auto">기사님용 출하표</b>
          <button className="btn btn-dark btn-sm" onClick={save} disabled={!canvas}>이미지 저장</button>
          <button className="btn btn-line btn-sm" onClick={copyImage} disabled={!canvas}>이미지 복사</button>
          <button className="btn btn-line btn-sm" onClick={copy}>글로 복사</button>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="닫기">닫기</button>
        </div>
        <p className="px-4 pb-2 text-[12px] text-[var(--muted)]">「이미지 저장」 후 카카오톡 대화방에서 ＋ → 앨범으로 보내세요. 저장이 안 되면 그림을 눌러 크게 띄운 뒤 화면 캡처하세요. 60두가 아닌 두수와 &lsquo;막탕&rsquo;은 빨간 글씨로 나옵니다.</p>
        <div className="sheet-img">
          {days.length ? (url ? <img src={url} onClick={() => setBig(true)} title="눌러서 크게 보기" alt={asText(days, label)} /> : <p className="p-10 text-center">만드는 중…</p>) : <p className="p-10 text-center">이 주에 출하가 없습니다.</p>}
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
