import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { n0, n1, newId } from '../lib/calc';
import { md, today, weekday } from '../lib/date';
import { addMonths } from '../lib/week';
import { saveImage } from '../lib/share';
import { buildResultsXlsx, hasResultsTemplate } from '../lib/resultsXlsx';
import type { LotRec, ResultAlloc, ShipResult } from '../types';
import { derive } from '../lib/calc';
import { askCut, keyOf } from '../lib/link';
import { Card, CommitInput, ConfirmButton } from './ui';

const PLANTS = ['음성', '비앤피', '농가축산', '에이스푸드림', '이레팜', '외판'];
const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^\d.-]/g, '')) || 0);
const avg = (r: { head: number | null; weight: number | null }) => (r.head && r.weight ? r.weight / r.head : 0);
const dupKey = (r: Pick<ShipResult, 'date' | 'farm' | 'head' | 'weight'>) => `${r.date}|${r.farm}|${r.head ?? ''}|${r.weight ?? ''}`;
const byDate = (a: ShipResult, b: ShipResult) => a.date.localeCompare(b.date);
const dayLabel = (d: string) => (d ? `${md(d)}(${weekday(d)})` : '');
/** "12/3", "12.3", "3" (이번 달) → YYYY-MM-DD */
function parseDay(v: string, base: string) {
  const m = v.match(/(\d{1,2})\D+(\d{1,2})/) ?? v.match(/^(\d{1,2})$/);
  if (!m) return null;
  const [mo, d] = m[2] ? [Number(m[1]), Number(m[2])] : [Number(base.slice(5, 7)), Number(m[1])];
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  return `${base.slice(0, 4)}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

type SampleFn = ((input: string, opts?: Record<string, unknown>) => Promise<unknown>) & {
  json: <T>(input: string, opts?: Record<string, unknown>) => Promise<T>;
  limits: () => Promise<{ images?: { maxCount: number; mediaTypes: string[] } }>;
};

/** 출하실적 업무: 계량증명서·출고확인서 사진 → 월별 출하실적 (엑셀 「출하실적」 시트와 같은 칸) */
export function ResultsPage() {
  const { results, editResults, lots, loaded, params } = useStore();
  const [pick, setPick] = useState<string | null>(null);
  const [mode, setMode] = useState<'day' | 'week'>('day');
  const [ym, setYm] = useState(today().slice(0, 7));
  const [photo, setPhoto] = useState(false);
  const [sample, setSample] = useState<SampleFn | null>(null);
  const [maxImgs, setMaxImgs] = useState(0);
  const rows = useMemo(() => [...(results[ym]?.rows ?? [])].sort(byDate), [results, ym]);
  const [farm, setFarm] = useState('');
  // 이 달에 출하한 농장 (두수 많은 순)
  const farmList = useMemo(() => {
    const m = new Map<string, { n: number; head: number }>();
    for (const r of rows) { const f = r.farm.trim(); if (!f) continue; const v = m.get(f) ?? { n: 0, head: 0 }; v.n++; v.head += r.head || 0; m.set(f, v); }
    return [...m.entries()].sort((a, b) => b[1].head - a[1].head);
  }, [rows]);
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const k = q.trim();
    return rows.filter((r) => (!farm || r.farm.trim() === farm) && (!k || r.farm.includes(k)));
  }, [rows, farm, q]);

  useEffect(() => {
    let live = true;
    (async () => {
      const c = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
      const s = (await c?.use('sample').catch(() => null)) as SampleFn | null;
      if (!live || !s) return;
      const lim = await s.limits().catch(() => null);
      if (!live || !lim?.images) return;
      setSample(() => s);
      setMaxImgs(lim.images.maxCount);
    })();
    return () => { live = false; };
  }, []);

  // 아는 농장·기사 이름 (사진을 읽을 때 이름을 맞추는 데 씀)
  const known = useMemo(() => {
    const farms = new Set<string>(lots.map((l) => l.farm).filter(Boolean));
    const drivers = new Set<string>();
    for (const m of Object.values(results)) for (const r of m.rows) { if (r.farm) farms.add(r.farm); if (r.driver) drivers.add(r.driver); }
    return { farms: [...farms].sort(), drivers: [...drivers].sort() };
  }, [lots, results]);

  const setRow = (id: string, p: Partial<ShipResult>) => editResults(ym, (rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r))).catch(() => {});
  const addRow = () => editResults(ym, (rs) => [...rs, { id: newId('s'), date: rows.at(-1)?.date ?? (today().startsWith(ym) ? today() : `${ym}-01`), etc: '', farm: '', head: null, weight: null, driver: '', plant: '', link: 'auto' }]).catch(() => {});
  const delRow = (id: string) => editResults(ym, (rs) => rs.filter((r) => r.id !== id), '줄을 지웠습니다.').catch(() => {});

  if (!loaded) return <p className="py-20 text-center text-[var(--muted)]">데이터를 불러오는 중…</p>;

  const stot = shown.reduce((a, r) => ({ head: a.head + (r.head || 0), weight: a.weight + (r.weight || 0) }), { head: 0, weight: 0 });
  const tot = rows.reduce((a, r) => ({ head: a.head + (r.head || 0), weight: a.weight + (r.weight || 0) }), { head: 0, weight: 0 });
  const month = Number(ym.slice(5));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">출하실적 · {ym.slice(0, 4)}년 {month}월</h1>
          <p className="text-sm text-[var(--muted)]">카톡으로 받은 계량증명서·출고확인서 사진을 올리면 Claude 가 읽어 한 줄씩 넣습니다. 칸을 눌러 바로 고칠 수 있습니다.<br />새로 넣은 출하는 사육현황 출하 기록에 먼저 들어온 구간부터(선입선출) 자동으로 들어갑니다. 가장 오래된 구간의 재고가 {askCut(params)}두(약 1차) 이하로 남으면 어느 구간에 몇 두를 넣을지 여쭤봅니다.</p>
        </div>
        <div className="weeknav">
          <button className="btn btn-line btn-sm" onClick={() => { setYm(addMonths(ym, -1)); setFarm(''); }} aria-label="이전 달">◀</button>
          <div className="text-center text-[17px] font-bold">{month}월</div>
          <button className="btn btn-line btn-sm" onClick={() => { setYm(addMonths(ym, 1)); setFarm(''); }} aria-label="다음 달">▶</button>
        </div>
      </div>

      <div className="confirmbar">
        <span className="font-bold">{rows.length}차 · {n0(tot.head)}두 · {n0(tot.weight)}kg · 평체 {tot.head ? n1(tot.weight / tot.head) : '-'}kg</span>
        <span className="ml-auto flex flex-wrap gap-2">
          {sample && <button className="btn btn-dark btn-sm" onClick={() => setPhoto(true)}>📷 사진으로 추가</button>}
          <button className="btn btn-line btn-sm" onClick={addRow}>+ 한 줄 추가</button>
          <ExportButtons ym={ym} rows={rows} />
        </span>
      </div>

      <LinkPanel ym={ym} rows={rows} lots={lots} pick={pick} onClose={() => setPick(null)} />

      <div className="confirm-grid">
        <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="seg" role="tablist" aria-label="보기">
            <button role="tab" aria-selected={mode === 'day'} className={mode === 'day' ? 'on' : ''} onClick={() => setMode('day')}>일자별</button>
            <button role="tab" aria-selected={mode === 'week'} className={mode === 'week' ? 'on' : ''} onClick={() => setMode('week')}>주차별</button>
          </div>
          <label className="farm-search">
            <span aria-hidden>🔍</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="농장 검색" aria-label="농장 검색" list="res-farms" />
          </label>
        </div>
        {mode === 'week' ? <WeekTable ym={ym} rows={shown} /> : (
        <Card title={`${month}월 일자별${farm ? ` · ${farm}` : q.trim() ? ` · '${q.trim()}' 검색` : ''}`}>
          <table className="tbl fit wplan results">
            <thead>
              <tr><th className="w-day">날짜</th><th>
                  <select className={`th-filter ${farm ? 'on' : ''}`} value={farm} onChange={(e) => setFarm(e.target.value)} aria-label="농장 필터">
                    <option value="">농장 ▾</option>
                    {farmList.map(([f, v]) => <option key={f} value={f}>{f} ({v.n}차)</option>)}
                  </select>
                </th><th className="w-n">두수</th><th>중량</th><th className="w-n">평체</th><th>출하기사</th><th>도축장</th><th>사육현황 구간</th><th className="w-x" /></tr>
            </thead>
            <tbody>
              {shown.map((r, i) => {
                const first = i === 0 || shown[i - 1].date !== r.date;
                return (
                  <tr key={r.id} className={first && i ? 'day-first' : ''}>
                    <td className="cell"><CommitInput value={dayLabel(r.date)} onCommit={(v) => { const d = parseDay(v, r.date); if (d) setRow(r.id, { date: d }); }} aria-label="날짜" title="12/3 처럼 입력" /></td>
                    <td className="cell"><CommitInput value={r.farm} list="res-farms" onCommit={(v) => setRow(r.id, { farm: v.trim() })} aria-label="농장" /></td>
                    <td className="cell"><CommitInput type="number" value={r.head ?? ''} onCommit={(v) => setRow(r.id, { head: num(v) })} aria-label="두수" /></td>
                    <td className="cell"><CommitInput type="number" value={r.weight ?? ''} onCommit={(v) => setRow(r.id, { weight: num(v) })} aria-label="중량" /></td>
                    <td className="num">{avg(r) ? n1(avg(r)) : ''}</td>
                    <td className="cell"><CommitInput value={r.driver} list="res-drivers" onCommit={(v) => setRow(r.id, { driver: v.trim() })} aria-label="출하기사" /></td>
                    <td className="cell"><CommitInput value={r.plant} list="res-plants" onCommit={(v) => setRow(r.id, { plant: v.trim() })} aria-label="도축장" /></td>
                    <td className="text-left text-[12.5px]"><LinkCell r={r} lots={lots} onPick={() => setPick(r.id)} /></td>
                    <td><ConfirmButton className="btn-xs" armedLabel="삭제?" onConfirm={() => delRow(r.id)}>×</ConfirmButton></td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={9} className="py-10 text-center text-[var(--muted)]">아직 출하실적이 없습니다.</td></tr>}
            </tbody>
            {shown.length > 0 && (
              <tfoot>
                <tr><td colSpan={2}>{farm ? `${farm} 합계` : q.trim() ? '검색 합계' : '합계'} ({shown.length}차)</td><td className="num">{n0(stot.head)}</td><td className="num">{n0(stot.weight)}</td><td className="num">{stot.head ? n1(stot.weight / stot.head) : ''}</td><td colSpan={4} /></tr>
              </tfoot>
            )}
          </table>
          <datalist id="res-farms">{known.farms.map((f) => <option key={f} value={f} />)}</datalist>
          <datalist id="res-drivers">{known.drivers.map((f) => <option key={f} value={f} />)}</datalist>
          <datalist id="res-plants">{PLANTS.map((f) => <option key={f} value={f} />)}</datalist>
        </Card>
        )}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Summary title="농장별" rows={rows} keyOf={(r) => r.farm || '(미입력)'} />
          <Summary title="도축장별" rows={rows} keyOf={(r) => r.plant || '(미입력)'} />
        </div>
      </div>

      {photo && sample && (
        <PhotoImport
          sample={sample}
          maxImgs={maxImgs}
          known={known}
          existing={Object.values(results).flatMap((m) => m.rows)}
          onAdd={async (add) => {
            const byYm = new Map<string, ShipResult[]>();
            for (const r of add) byYm.set(r.date.slice(0, 7), [...(byYm.get(r.date.slice(0, 7)) ?? []), r]);
            for (const [m, rs] of byYm) await editResults(m, (cur) => [...cur, ...rs]);
            if (byYm.size === 1) setYm([...byYm.keys()][0]);
          }}
          onClose={() => setPhoto(false)}
        />
      )}
    </div>
  );
}

/** 그 달의 주: 일~토, 달 안으로 자름. 「12월 1주 (1~5)」 (사육현황 엑셀 출하실적 칸과 같은 이름) */
function monthCalWeeks(ym: string) {
  const out: { n: number; from: string; to: string; label: string }[] = [];
  const last = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate();
  const month = Number(ym.slice(5));
  let d = 1;
  while (d <= last) {
    const dow = new Date(Number(ym.slice(0, 4)), month - 1, d).getDay();
    const end = Math.min(last, d + (6 - dow));
    const n = out.length + 1;
    out.push({ n, from: `${ym}-${String(d).padStart(2, '0')}`, to: `${ym}-${String(end).padStart(2, '0')}`, label: `${month}월 ${n}주 (${d}~${end})` });
    d = end + 1;
  }
  return out;
}

/** 주차별: 주마다 합계 줄 + 농장별 줄, 도축장별 두수 */
function WeekTable({ ym, rows }: { ym: string; rows: ShipResult[] }) {
  const weeks = monthCalWeeks(ym);
  const plants = [...PLANTS, ...[...new Set(rows.map((r) => r.plant || '(미입력)'))].filter((p) => !PLANTS.includes(p))].filter((p) => rows.some((r) => (r.plant || '(미입력)') === p));
  type Agg = { n: number; head: number; weight: number; by: Record<string, number> };
  const agg = (rs: ShipResult[]): Agg => {
    const a: Agg = { n: 0, head: 0, weight: 0, by: {} };
    for (const r of rs) { a.n++; a.head += r.head || 0; a.weight += r.weight || 0; const k = r.plant || '(미입력)'; a.by[k] = (a.by[k] || 0) + (r.head || 0); }
    return a;
  };
  const cells = (a: Agg) => (
    <>
      <td className="num">{a.n}</td><td className="num">{n0(a.head)}</td><td className="num">{n0(a.weight)}</td><td className="num">{a.head && a.weight ? n1(a.weight / a.head) : ''}</td>
      {plants.map((p) => <td key={p} className="num">{a.by[p] ? n0(a.by[p]) : ''}</td>)}
    </>
  );
  const all = agg(rows);
  return (
    <Card title={`${Number(ym.slice(5))}월 주차별`}>
      <table className="tbl fit wk-res">
        <thead><tr><th className="text-left">주차 · 농장</th><th className="w-n">차수</th><th className="w-n">두수</th><th>중량</th><th className="w-n">평체</th>{plants.map((p) => <th key={p} className="w-n">{p}</th>)}</tr></thead>
        <tbody>
          {weeks.map((w) => {
            const rs = rows.filter((r) => r.date >= w.from && r.date <= w.to);
            const farms = [...new Set(rs.map((r) => r.farm || '(미입력)'))].map((f) => [f, agg(rs.filter((r) => (r.farm || '(미입력)') === f))] as const).sort((a, b) => b[1].head - a[1].head);
            return [
              <tr key={w.n} className="wk-head"><td className="text-left">{w.label}</td>{cells(agg(rs))}</tr>,
              ...farms.map(([f, a]) => <tr key={`${w.n}-${f}`} className="wk-farm"><td className="text-left">{f}</td>{cells(a)}</tr>),
              ...(rs.length ? [] : [<tr key={`${w.n}-none`} className="wk-farm"><td className="text-left text-[var(--muted)]" colSpan={5 + plants.length}>출하 없음</td></tr>]),
            ];
          })}
        </tbody>
        {rows.length > 0 && <tfoot><tr><td className="text-left">{Number(ym.slice(5))}월 합계</td>{cells(all)}</tr></tfoot>}
      </table>
    </Card>
  );
}

function Summary({ title, rows, keyOf }: { title: string; rows: ShipResult[]; keyOf: (r: ShipResult) => string }) {
  const by = new Map<string, { n: number; head: number; weight: number }>();
  for (const r of rows) {
    const k = keyOf(r);
    const a = by.get(k) ?? { n: 0, head: 0, weight: 0 };
    a.n++; a.head += r.head || 0; a.weight += r.weight || 0;
    by.set(k, a);
  }
  const list = [...by.entries()].sort((a, b) => b[1].head - a[1].head);
  if (!list.length) return null;
  return (
    <Card title={title}>
      <table className="tbl fit teamsum">
        <thead><tr><th>{title.replace('별', '')}</th><th>차수</th><th>두수</th><th>평체</th></tr></thead>
        <tbody>
          {list.map(([k, a]) => <tr key={k}><td className="font-medium">{k}</td><td className="num">{a.n}</td><td className="num">{n0(a.head)}</td><td className="num">{a.head ? n1(a.weight / a.head) : ''}</td></tr>)}
        </tbody>
      </table>
    </Card>
  );
}

/* ---------- 사육현황 연결 (선입선출) ---------- */
const lotName = (l: LotRec) => `${l.farm}${l.barn ? ` ${l.barn}${/동$/.test(l.barn) ? '' : '동'}` : ''}`;

function LinkCell({ r, lots, onPick }: { r: ShipResult; lots: LotRec[]; onPick: () => void }) {
  if (!r.link) return <span className="text-[var(--muted)]" title="이 기능 전 기록 (사육현황에는 엑셀 이관분으로 들어 있음)">기존</span>;
  if (r.link === 'ask') return <button className="btn btn-xs btn-warn" onClick={onPick}>구간 확인</button>;
  if (r.link === 'none') return <button className="link-txt text-[var(--muted)]" onClick={onPick}>연결 안 함</button>;
  const al = (r.alloc ?? []).filter((a) => a.count > 0);
  if (!al.length) return <span className="text-[var(--muted)]" title="사육현황(경기북부)에 재고가 있는 이 농장 구간이 없습니다">—</span>;
  const byId = new Map(lots.map((l) => [l.id, l]));
  return (
    <button className="link-txt" onClick={onPick} title="눌러서 구간 바꾸기">
      {al.map((a) => { const l = byId.get(a.lot); return l ? `${lotName(l)}${al.length > 1 || a.count !== r.head ? ` ${a.count}` : ''}` : '?'; }).join(', ')}
      {r.link === 'set' ? ' ✎' : ''}
    </button>
  );
}

/** 구간 확인: 남은 재고가 2차 정도일 때(또는 직접 바꿀 때) 어느 구간에 몇 두 넣을지 */
function LinkPanel({ ym, rows, lots, pick, onClose }: { ym: string; rows: ShipResult[]; lots: LotRec[]; pick: string | null; onClose: () => void }) {
  const asks = rows.filter((r) => r.link === 'ask' || r.id === pick);
  if (!asks.length) return null;
  return (
    <Card title={`구간 확인 · ${asks.filter((r) => r.link === 'ask').length}건`}>
      <p className="mb-2 text-[13px] text-[var(--muted)]">가장 먼저 들어온 구간의 재고가 2차 정도 남아 자동으로 넣지 않았습니다. 구간별 두수를 확인하고 「확정」을 누르세요. (칸에는 선입선출 제안값이 들어 있습니다)</p>
      <div className="flex flex-col gap-3">
        {asks.map((r) => <LinkEditor key={r.id + (r.allocKey ?? '')} ym={ym} r={r} lots={lots} onDone={onClose} />)}
      </div>
    </Card>
  );
}

function LinkEditor({ ym, r, lots, onDone }: { ym: string; r: ShipResult; lots: LotRec[]; onDone: () => void }) {
  const { editResults, params } = useStore();
  const now = today();
  const own = new Map((r.link === 'auto' || r.link === 'set' ? r.alloc ?? [] : []).map((a) => [a.lot, a.count]));
  const cands = lots
    .filter((l) => l.region === '경기북부' && l.farm === r.farm.trim())
    .map((l) => ({ l, stock: derive(l, params, now).stock + (own.get(l.id) ?? 0) }))
    .filter((x) => x.stock > 0 || own.has(x.l.id))
    .sort((a, b) => a.l.inDate.localeCompare(b.l.inDate));
  const init = new Map((r.alloc ?? []).map((a) => [a.lot, a.count]));
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(cands.map((c) => [c.l.id, String(init.get(c.l.id) ?? '')])));
  const total = Object.values(vals).reduce((s, v) => s + (Number(v) || 0), 0);
  const save = (alloc: ResultAlloc[] | null) =>
    editResults(ym, (rs) => rs.map((x) => (x.id === r.id ? (alloc ? { ...x, link: 'set' as const, alloc, allocKey: keyOf(x) } : { ...x, link: 'none' as const, alloc: [] }) : x)), alloc ? '사육현황 출하 기록에 넣었습니다.' : '사육현황에 넣지 않기로 했습니다.').then(onDone).catch(() => {});
  return (
    <div className="linkbox">
      <div className="font-bold">{dayLabel(r.date)} {r.farm} {n0(r.head || 0)}두 <span className="font-normal text-[var(--muted)]">{r.plant}</span></div>
      {!cands.length && <p className="text-[13px] text-[var(--muted)]">사육현황(경기북부)에 재고가 있는 {r.farm || '이 농장'} 구간이 없습니다.</p>}
      <div className="flex flex-wrap gap-2">
        {cands.map(({ l, stock }) => (
          <label key={l.id} className="linkopt">
            <span><b>{lotName(l)}</b> <span className="text-[var(--muted)]">{md(l.inDate)} 전입 · 재고 {n0(stock)}두</span></span>
            <input className="inp" inputMode="numeric" value={vals[l.id] ?? ''} onChange={(e) => setVals({ ...vals, [l.id]: e.target.value.replace(/[^\d]/g, '') })} aria-label={`${lotName(l)} 두수`} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-dark btn-sm" disabled={!cands.length || total <= 0} onClick={() => save(cands.map(({ l }) => ({ lot: l.id, count: Number(vals[l.id]) || 0 })).filter((a) => a.count > 0))}>확정</button>
        <span className={`text-[13px] ${total !== (r.head || 0) ? 'font-bold text-[#d64541]' : 'text-[var(--muted)]'}`}>합계 {n0(total)}두 / 출하 {n0(r.head || 0)}두</span>
        <button className="btn btn-line btn-sm ml-auto" onClick={() => save(null)}>사육현황에 넣지 않음</button>
        {r.link !== 'ask' && <button className="btn btn-ghost btn-sm" onClick={onDone}>닫기</button>}
      </div>
    </div>
  );
}

/* ---------- 엑셀로 보내기 ---------- */
const HEAD = ['날짜', '전산 기타', '농장', '두수', '중량', '평체', '출하기사', '도축장'];
const cellsOf = (r: ShipResult) => [r.date, r.etc, r.farm, r.head ?? '', r.weight ?? '', avg(r) ? Math.round(avg(r) * 10) / 10 : '', r.driver, r.plant];

function ExportButtons({ ym, rows }: { ym: string; rows: ShipResult[] }) {
  const { notify, results } = useStore();
  const copy = async () => {
    const tsv = rows.map((r) => cellsOf(r).join('\t')).join('\n');
    try { await navigator.clipboard.writeText(tsv); notify(`${rows.length}줄을 복사했습니다. 엑셀 12월 시트 빈 줄 첫 칸(날짜)에 붙여넣으세요.`); } catch { notify('이 화면에서는 복사가 막혀 있습니다. 엑셀 파일 저장을 쓰세요.', 'err'); }
  };
  const save = async () => {
    if (await hasResultsTemplate()) {
      // 사용자 엑셀 파일 그대로 (그 해 모든 달 시트를 대시보드 내용으로 채움)
      const year = ym.slice(0, 4);
      const byYm = Object.fromEntries(Object.entries(results).filter(([k]) => k.startsWith(year)).map(([k, v]) => [k, v.rows]));
      try {
        const { blob, problems } = await buildResultsXlsx(year, byYm);
        await deliver(blob, `0.${year}년 출하실적_중부계열팀 권영제.xlsx`);
        if (problems.length) notify(problems.join(' / '), 'err');
      } catch { notify('엑셀 파일을 만들지 못했습니다.', 'err'); }
      return;
    }
    const XLSX = await import('xlsx');
    const month = Number(ym.slice(5));
    const aoa: (string | number | Date)[][] = [[`${ym.slice(0, 4)}년 ${month}월 출하실적`], [], HEAD, ...rows.map((r) => {
      const c = cellsOf(r);
      return [new Date(r.date + 'T00:00:00'), ...c.slice(1)] as (string | number | Date)[];
    })];
    const t = rows.reduce((a, r) => ({ h: a.h + (r.head || 0), w: a.w + (r.weight || 0) }), { h: 0, w: 0 });
    aoa.push(['합계', '', `${rows.length}차`, t.h, t.w, t.h ? Math.round((t.w / t.h) * 10) / 10 : '', '', '']);
    const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true, dateNF: 'yyyy-mm-dd' });
    ws['!cols'] = [{ wch: 12 }, { wch: 10 }, { wch: 12 }, { wch: 7 }, { wch: 9 }, { wch: 7 }, { wch: 10 }, { wch: 13 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `${month}월`);
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    await deliver(blob, `출하실적_${ym}.xlsx`);
  };
  const deliver = async (blob: Blob, name: string) => {
    const res = await saveImage(blob, name);
    if (res === 'no') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } else if (res === 'saved') notify('엑셀 파일을 저장했습니다.');
    else if (res === 'host') notify('이 화면에서는 파일 저장이 막혀 있습니다. 표 복사를 쓰세요.', 'err');
  };
  return (
    <>
      <button className="btn btn-line btn-sm" onClick={copy} disabled={!rows.length}>표 복사(엑셀)</button>
      <button className="btn btn-line btn-sm" onClick={save} disabled={!rows.length} title="바탕화면 출하실적 파일과 같은 모양(1~12월 시트)으로 저장">엑셀 파일 저장</button>
    </>
  );
}

/* ---------- 사진 → 출하실적 ---------- */
type Draft = Omit<ShipResult, 'id'> & { dup: boolean; pick: boolean };

function prompt(known: { farms: string[]; drivers: string[] }, year: string) {
  return `아래 사진들은 양돈 비육 농장의 돼지 출하 서류를 카카오톡으로 받은 것입니다.
- 계량증명서(계근표): 날짜, 차량번호, 총중량·공차중량·실중량(kg) 등이 적혀 있습니다.
- 출고확인서(출하전표): 날짜, 농장명, 두수, 출하기사(운전자), 도축장 또는 구매처 등이 적혀 있습니다.
같은 차(같은 날짜, 같은 기사 또는 차량번호)의 계량증명서와 출고확인서를 서로 맞춰서 "출하 1차 = 1줄"로 정리하세요.
같은 차가 두 장에 나뉘어 있으면 한 줄로 합치고, 같은 서류가 중복으로 찍혀 있으면 한 번만 쓰세요.

각 줄 필드:
- date: 출하일 "YYYY-MM-DD" (연도가 없으면 ${year}년)
- farm: 농장명. 아는 농장 이름 중 맞는 것이 있으면 그 이름 그대로: ${known.farms.join(', ') || '(없음)'}
- head: 두수(정수)
- weight: 실중량 kg(정수, 돼지 무게 = 총중량 − 공차중량). 없으면 null
- driver: 출하기사 이름. 아는 이름: ${known.drivers.join(', ') || '(없음)'}
- plant: 도축장/구매처. 다음 중 하나로: 음성, 비앤피, 농가축산, 에이스푸드림 (그 외면 적힌 그대로)
- note: 읽기 어려웠거나 확실하지 않은 점(없으면 빈 문자열)

다른 말 없이 JSON 배열만 답하세요. 예:
[{"date":"${year}-12-11","farm":"태양2","head":60,"weight":7210,"driver":"김명범","plant":"에이스푸드림","note":""}]`;
}

function PhotoImport({ sample, maxImgs, known, existing, onAdd, onClose }: {
  sample: SampleFn; maxImgs: number; known: { farms: string[]; drivers: string[] }; existing: ShipResult[];
  onAdd: (rows: ShipResult[]) => Promise<void>; onClose: () => void;
}) {
  const { notify } = useStore();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const ctl = useRef<AbortController | null>(null);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  useEffect(() => () => ctl.current?.abort(), []);

  const pickFiles = (fl: FileList | null) => {
    const list = [...(fl ?? [])];
    if (list.length > maxImgs) notify(`한 번에 ${maxImgs}장까지 읽을 수 있어 앞 ${maxImgs}장만 골랐습니다.`, 'err');
    setFiles(list.slice(0, maxImgs));
    setDrafts(null);
    setErr('');
  };

  const read = async () => {
    setBusy(true); setErr(''); setDrafts(null);
    ctl.current = new AbortController();
    try {
      const out = await sample.json<{ date?: string; farm?: string; head?: number; weight?: number | null; driver?: string; plant?: string; note?: string }[]>(
        prompt(known, today().slice(0, 4)),
        { images: files, signal: ctl.current.signal, modelTier: 'complex', cache: false },
      );
      if (!Array.isArray(out)) throw { code: 'invalid_json' };
      const have = new Set(existing.map(dupKey));
      const seen = new Set<string>();
      const ds: Draft[] = out.map((x) => {
        const r = {
          date: /^\d{4}-\d{2}-\d{2}$/.test(String(x.date ?? '')) ? String(x.date) : today(),
          etc: '', farm: String(x.farm ?? '').trim(), head: Number(x.head) || null, weight: x.weight == null ? null : Number(x.weight) || null,
          driver: String(x.driver ?? '').trim(), plant: String(x.plant ?? '').trim(),
        };
        const k = dupKey(r);
        const dup = have.has(k) || seen.has(k);
        seen.add(k);
        return { ...r, dup, pick: !dup };
      });
      setNotes(out.map((x) => String(x.note ?? '').trim()));
      setDrafts(ds);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code !== 'cancelled') setErr(code === 'not_granted' ? 'Claude 사용을 허용해야 사진을 읽을 수 있습니다.' : code === 'rate_limited' ? '잠시 후 다시 시도하세요.' : code === 'invalid_json' || code === 'empty_completion' ? '사진에서 출하 내용을 찾지 못했습니다. 사진을 확인하고 다시 읽어 보세요.' : '사진을 읽지 못했습니다. 다시 시도하세요.');
    } finally { setBusy(false); }
  };

  const set = (i: number, p: Partial<Draft>) => setDrafts((d) => d!.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const picked = drafts?.filter((d) => d.pick) ?? [];
  const apply = async () => {
    await onAdd(picked.map(({ dup: _d, pick: _p, ...r }) => ({ ...r, id: newId('s'), link: 'auto' as const })));
    notify(`${picked.length}건을 출하실적에 넣었습니다.`);
    onClose();
  };

  return (
    <div className="sheet-back" onClick={busy ? undefined : onClose} role="dialog" aria-modal="true" aria-label="사진으로 출하실적 추가">
      <div className="sheet sheet-wide" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-bar">
          <b className="mr-auto">📷 사진으로 출하실적 추가</b>
          <button className="btn btn-ghost btn-sm" onClick={() => { ctl.current?.abort(); onClose(); }}>닫기</button>
        </div>
        <div className="flex flex-col gap-3 px-4 pb-4">
          <label className="photo-drop">
            <input type="file" accept="image/*" multiple onChange={(e) => pickFiles(e.target.files)} />
            <span>{files.length ? `${files.length}장 골랐습니다 (다시 고르려면 누르세요)` : `계량증명서·출고확인서 사진을 고르세요 (한 번에 ${maxImgs}장까지)`}</span>
          </label>
          {files.length > 0 && <div className="photo-thumbs">{urls.map((u, i) => <img key={u} src={u} alt={`사진 ${i + 1}`} />)}</div>}
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn btn-dark btn-sm" onClick={read} disabled={!files.length || busy}>{busy ? 'Claude 가 읽는 중… (30초~2분)' : '사진 읽기'}</button>
            {busy && <button className="btn btn-line btn-sm" onClick={() => ctl.current?.abort()}>멈추기</button>}
            {err && <span className="text-[13px] font-semibold text-[#d64541]">{err}</span>}
          </div>
          {drafts && (
            <>
              <p className="text-[13px] text-[var(--muted)]">읽은 내용을 확인하고 고칠 칸은 고친 뒤 「반영」을 누르세요. 이미 있는 줄(같은 날짜·농장·두수·중량)은 「중복」으로 표시되고 빠집니다.</p>
              <table className="tbl fit wplan results">
                <thead><tr><th className="w-x">넣기</th><th className="w-day">날짜</th><th>농장</th><th className="w-n">두수</th><th>중량</th><th className="w-n">평체</th><th>출하기사</th><th>도축장</th><th>확인할 점</th></tr></thead>
                <tbody>
                  {drafts.map((d, i) => (
                    <tr key={i} className={d.dup ? 'dup' : ''}>
                      <td><input type="checkbox" checked={d.pick} onChange={(e) => set(i, { pick: e.target.checked })} aria-label="넣기" /></td>
                      <td className="cell"><CommitInput value={dayLabel(d.date)} onCommit={(v) => { const x = parseDay(v, d.date); if (x) set(i, { date: x }); }} aria-label="날짜" /></td>
                      <td className="cell"><input className="inp" list="res-farms" value={d.farm} onChange={(e) => set(i, { farm: e.target.value })} aria-label="농장" /></td>
                      <td className="cell"><input className="inp" inputMode="numeric" value={d.head ?? ''} onChange={(e) => set(i, { head: num(e.target.value) })} aria-label="두수" /></td>
                      <td className="cell"><input className="inp" inputMode="numeric" value={d.weight ?? ''} onChange={(e) => set(i, { weight: num(e.target.value) })} aria-label="중량" /></td>
                      <td className="num">{avg(d) ? n1(avg(d)) : ''}</td>
                      <td className="cell"><input className="inp" list="res-drivers" value={d.driver} onChange={(e) => set(i, { driver: e.target.value })} aria-label="출하기사" /></td>
                      <td className="cell"><input className="inp" list="res-plants" value={d.plant} onChange={(e) => set(i, { plant: e.target.value })} aria-label="도축장" /></td>
                      <td className="text-left text-[12px]">{d.dup ? <b className="text-[#d64541]">중복 </b> : null}{notes[i]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex items-center gap-2">
                <button className="btn btn-dark btn-sm" onClick={apply} disabled={!picked.length}>{picked.length}건 반영</button>
                <span className="text-[13px] text-[var(--muted)]">{picked.reduce((s, d) => s + (d.head || 0), 0)}두</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
