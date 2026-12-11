import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { addDays, md } from '../lib/date';
import { DAYS } from '../lib/week';
import type { ShipRow, ShipWeek } from '../types';

const FONT = "'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif";
const W = 1080;
const PAD = 56;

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

/** 기사님께 보낼 세로형 이미지(휴대폰 화면 폭 1080px) */
function draw(days: Day[], label: string): HTMLCanvasElement {
  const HEAD = 230;
  const BAR = 100;
  const ROW = 156;
  const FOOT = 110;
  const h = HEAD + days.reduce((s, d) => s + BAR + d.rows.length * ROW, 0) + FOOT;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = h;
  const g = c.getContext('2d')!;
  const total = days.reduce((s, d) => s + d.sum, 0);
  const loads = days.reduce((s, d) => s + d.rows.length, 0);
  const text = (t: string, x: number, y: number, size: number, color: string, weight = 700, align: CanvasTextAlign = 'left') => {
    g.font = `${weight} ${size}px ${FONT}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.fillText(t, x, y);
    return g.measureText(t).width;
  };

  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, h);

  // 머리: 무엇 · 언제 · 총 몇 두
  g.fillStyle = '#111111';
  g.fillRect(0, 0, W, HEAD);
  text('경기북부 출하', PAD, 104, 68, '#ffffff');
  const first = days[0];
  const last = days[days.length - 1];
  text(`${label} · ${md(first.d)}(${DAYS[first.i]}) ~ ${md(last.d)}(${DAYS[last.i]})`, PAD, 172, 38, '#d6d6d6', 500);
  text(`${total.toLocaleString()}두`, W - PAD, 108, 76, '#ffd400', 700, 'right');
  text(`총 ${loads}차 · 출하처 인천`, W - PAD, 172, 36, '#d6d6d6', 500, 'right');

  let y = HEAD;
  for (const day of days) {
    // 요일 띠
    g.fillStyle = day.i === 0 || day.i === 6 ? '#ffe3e1' : '#ffd400';
    g.fillRect(0, y, W, BAR);
    const wx = text(DAYS[day.i], PAD, y + 70, 56, '#111111');
    text(md(day.d), PAD + wx + 22, y + 68, 44, '#111111', 500);
    text(`${day.sum.toLocaleString()}두 · ${day.rows.length}차`, W - PAD, y + 66, 40, '#111111', 700, 'right');
    y += BAR;

    for (const r of day.rows) {
      // 농가 (크게) + 업체·참고 (작게)
      text(r.farm || '농가 미정', PAD, y + 76, 66, '#111111');
      const sub = extra(r);
      if (sub) text(sub, PAD, y + 128, 36, '#5b5b5b', 500);
      // 두수 (가장 크게)
      g.font = `700 92px ${FONT}`;
      const nTxt = r.plan != null ? String(r.plan) : '-';
      const unitW = text('두', W - PAD, y + 98, 42, '#111111', 700, 'right');
      const nW = text(nTxt, W - PAD - unitW - 8, y + 100, 92, '#111111', 700, 'right');
      if (isLast(r)) {
        const bw = 128;
        const bh = 62;
        const bx = W - PAD - unitW - 8 - nW - 24 - bw;
        const by = y + 44;
        g.fillStyle = '#d62d20';
        g.beginPath();
        g.roundRect(bx, by, bw, bh, 14);
        g.fill();
        text('막탕', bx + bw / 2, by + 45, 40, '#ffffff', 700, 'center');
      }
      y += ROW;
      g.fillStyle = '#dcdcdc';
      g.fillRect(PAD, y - 2, W - PAD * 2, 2);
    }
  }

  const now = new Date();
  text(`${now.getMonth() + 1}/${now.getDate()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} 기준 · 변경되면 다시 보내드립니다`, W / 2, y + 68, 32, '#7a7a7a', 500, 'center');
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
  const { notify } = useStore();
  const days = useDays(wk);
  const [url, setUrl] = useState('');
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      // 글꼴이 늦게 오면 기본 글꼴로 그려지므로 잠깐 기다림
      try { await Promise.race([document.fonts.load(`700 60px ${FONT}`, '경기북부두'), new Promise((r) => setTimeout(r, 1500))]); } catch { /* 기본 글꼴 */ }
      if (!live || !days.length) return;
      const c = draw(days, label);
      setCanvas(c);
      setUrl(c.toDataURL('image/png'));
    })();
    return () => { live = false; };
  }, [days, label]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);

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
          <a className={`btn btn-dark btn-sm ${url ? '' : 'pointer-events-none opacity-50'}`} href={url || undefined} download={file}>이미지 저장</a>
          <button className="btn btn-line btn-sm" onClick={copyImage} disabled={!canvas}>이미지 복사</button>
          <button className="btn btn-line btn-sm" onClick={copy}>글로 복사</button>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="닫기">닫기</button>
        </div>
        <p className="px-4 pb-2 text-[12px] text-[var(--muted)]">휴대폰에서는 아래 그림을 길게 눌러 저장하거나 공유하세요. 참고 칸에 &lsquo;막탕&rsquo;이 있으면 빨간 표시로 나옵니다.</p>
        <div className="sheet-img">
          {days.length ? (url ? <img src={url} alt={asText(days, label)} /> : <p className="p-10 text-center">만드는 중…</p>) : <p className="p-10 text-center">이 주에 출하가 없습니다.</p>}
        </div>
      </div>
    </div>
  );
}
