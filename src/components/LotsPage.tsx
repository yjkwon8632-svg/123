import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { lossLocked, survCls, derive, lotLabel, monthLabel, n0, n1, pct, shortGroup, weekLossMap, weekLossPatch } from '../lib/calc';
import type { Derived } from '../lib/calc';
import { addDays, isDate, md, today, weekNo, weekSat, weekStart, weekSun, ymd } from '../lib/date';
import type { LotRec, Vaccines } from '../types';
import { VAX, dueLabel, parseDay } from '../lib/vax';
import { Chip, CommitInput, ConfirmButton } from './ui';
import { saveFile } from '../lib/share';
import { NewLotForm } from './EntryPage';
import { plansWithConfirmed } from '../lib/confirmPlan';

type Filter = 'open' | 'settled' | 'all';
type Mode = 'loss' | 'summary';
const MK = 'gb-dashboard.lots-mode';

export function LotsPage({ openLot }: { openLot: (id: string) => void }) {
  const { lots, params } = useStore();
  const [filter, setFilter] = useState<Filter>('open');
  const [adding, setAdding] = useState(false);
  const [month, setMonth] = useState('');
  const [mode, setModeState] = useState<Mode>(() => { try { return (localStorage.getItem(MK) as Mode) || 'loss'; } catch { return 'loss'; } });
  const setMode = (m: Mode) => { setModeState(m); try { localStorage.setItem(MK, m); } catch { /* 무시 */ } };
  const [farm, setFarm] = useState('');
  const [q, setQ] = useState('');
  const now = today();
  const [refDate, setRefDate] = useState(now);
  const ref = isDate(refDate) ? refDate : now;

  const farms = useMemo(() => [...new Set(lots.map((l) => l.farm))], [lots]);
  const months = useMemo(() => [...new Set(lots.map((l) => l.settleMonth).filter((m) => /^\d{4}-\d{2}$/.test(m)))].sort().reverse(), [lots]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = lots
      .map((l) => ({ l, x: derive(l, params, now) }))
      .filter(({ x }) => (filter === 'all' ? true : filter === 'open' ? !x.settled : x.settled))
      .filter(({ l }) => !month || l.settleMonth === month)
      .filter(({ l }) => !farm || l.farm === farm)
      .filter(({ l }) => !s || [l.farm, l.barn, l.groupName, l.source, l.memo, l.settleMonth].join(' ').toLowerCase().includes(s));
    return groupByFarm(list, farms);
  }, [lots, params, now, filter, month, farm, q, farms]);

  const pickMonth = (m: string) => { setMonth(m); if (m && filter === 'open') setFilter('all'); };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <div>
          <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">사육 현황</h1>
          <p className="text-sm text-[var(--muted)]">
            {mode === 'loss'
              ? '주차는 일~토 기준, 전입일이 속한 주가 1주차입니다. 초록 칸이 입력 기준일이 속한 주차입니다. 숫자를 넣고 Enter 또는 다른 칸을 누르면 저장됩니다.'
              : '행을 누르면 손실·출하·계획을 바로 입력할 수 있습니다.'}
            {' '}사육비 정산을 완료로 체크하면 ‘정산 전’ 목록에서 빠집니다.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="seg" role="group" aria-label="보기">
            <button type="button" className={mode === 'summary' ? 'on' : ''} onClick={() => setMode('summary')}>현황 요약</button>
            <button type="button" className={mode === 'loss' ? 'on' : ''} onClick={() => setMode('loss')}>주차별 폐사 입력</button>
          </div>
          <Chip active={filter === 'open'} onClick={() => setFilter('open')}>정산 전</Chip>
          <Chip active={filter === 'settled'} onClick={() => setFilter('settled')}>정산 완료</Chip>
          <Chip active={filter === 'all'} onClick={() => setFilter('all')}>전체</Chip>
          <select className="inp w-auto" value={month} onChange={(e) => pickMonth(e.target.value)} aria-label="정산월">
            <option value="">정산월 전체</option>
            {months.map((m) => <option key={m} value={m}>{monthLabel(m)} 정산</option>)}
          </select>
          <select className="inp w-auto" value={farm} onChange={(e) => setFarm(e.target.value)} aria-label="농가">
            <option value="">모든 농가</option>
            {farms.map((f) => <option key={f}>{f}</option>)}
          </select>
          <input className="inp w-40" placeholder="검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="검색" />
          <button className="btn btn-dark btn-sm" onClick={() => setAdding(true)}>+ 전입 추가</button>
          <FarmExcelButton />
          {mode === 'loss' && (
            <label className="refdate">
              <span>입력 기준일</span>
              <input type="date" className="inp w-auto" value={refDate} max={now} onChange={(e) => setRefDate(e.target.value || now)} />
              {ref !== now && <button type="button" className="link" onClick={() => setRefDate(now)}>오늘로</button>}
            </label>
          )}
          {mode === 'loss' && <LossLockBar refDate={ref} />}
        </div>
      </div>

      {month && <MonthSummary rows={rows} month={month} />}

      {mode === 'loss' ? <LossGrid rows={rows} openLot={openLot} now={now} refDate={ref} /> : <Summary rows={rows} openLot={openLot} />}

      {adding && (
        <div className="sheet-back" onClick={() => setAdding(false)} role="dialog" aria-modal="true" aria-label="신규 전입 등록">
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-bar">
              <b className="mr-auto">신규 전입 등록</b>
              <button className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>닫기</button>
            </div>
            <div className="px-4 pb-4">
              <NewLotForm onCreated={(id) => { setAdding(false); setFilter('open'); openLot(id); }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type Row = { l: LotRec; x: Derived; span: number };

/** 같은 농가끼리 붙여 정렬하고, 농가 칸을 합칠 행 수(span)를 계산. 묶인 행의 첫 줄만 span>0 */
function groupByFarm(list: Omit<Row, 'span'>[], farmOrder: string[]): Row[] {
  const rank = new Map(farmOrder.map((f, i) => [f, i]));
  const sorted = list
    .map((r, i) => ({ ...r, i }))
    .sort((a, b) => (rank.get(a.l.farm) ?? 0) - (rank.get(b.l.farm) ?? 0) || a.i - b.i);
  const out: Row[] = sorted.map(({ l, x }) => ({ l, x, span: 0 }));
  for (let i = 0; i < out.length; ) {
    let j = i;
    while (j < out.length && out[j].l.farm === out[i].l.farm) j++;
    out[i].span = j - i;
    i = j;
  }
  return out;
}

/** 합쳐진 농가 칸: 농가명 + 현재고 합계 + 육성율 */
function FarmCell({ rows, i }: { rows: Row[]; i: number }) {
  const r = rows[i];
  if (!r.span) return null;
  const group = rows.slice(i, i + r.span);
  const stock = group.reduce((s, g) => s + Math.max(0, g.x.stock), 0);
  // 현 재고 기준 육성율 = (출하 + 현재고) / 실정산. 재고가 남은 로트 기준(없으면 묶인 로트 전체)
  const base = stock ? group.filter((g) => g.x.stock > 0) : group;
  const net = base.reduce((s, g) => s + g.x.net, 0);
  const alive = base.reduce((s, g) => s + g.x.ship + Math.max(0, g.x.stock), 0);
  return (
    <td rowSpan={r.span} className="farmcell sticky-col" onClick={(e) => e.stopPropagation()}>
      <div className="font-bold">{r.l.farm}</div>
      {stock > 0 && <div className="text-[12px] text-[var(--muted)]">재고 {n0(stock)}</div>}
      {net > 0 && (
        <div className={`farm-surv ${survCls(alive / net) ? 'bad' : ''}`} title="(출하 + 현재고) ÷ 실정산 · 95% 미만은 붉게">육성율 {pct(alive / net)}</div>
      )}
    </td>
  );
}

/** '26-11', '2026-11', '26.11', '2611' → '2026-11'. 빈 값은 '', 알 수 없으면 null */
function toMonth(v: string): string | null {
  const t = v.trim();
  if (!t) return '';
  const m = t.match(/^(\d{2}|\d{4})\D?(\d{1,2})$/);
  if (!m) return null;
  const y = m[1].length === 2 ? `20${m[1]}` : m[1];
  const mo = Number(m[2]);
  return mo >= 1 && mo <= 12 ? `${y}-${String(mo).padStart(2, '0')}` : null;
}

/** 사육비 정산 체크 + 정산월 */
function SettleCell({ l }: { l: LotRec }) {
  const { patchLot } = useStore();
  const toggle = (on: boolean) =>
    patchLot(l.id, (cur) => ({ settled: on, settleMonth: on && !/^\d{4}-\d{2}$/.test(cur.settleMonth) ? today().slice(0, 7) : cur.settleMonth }),
      on ? `${lotLabel(l)} 정산 완료` : `${lotLabel(l)} 정산 완료 해제`).catch(() => {});
  return (
    <td className="settle" onClick={(e) => e.stopPropagation()}>
      <label className="inline-flex items-center gap-1.5">
        <CommitInput
          value={/^\d{4}-\d{2}$/.test(l.settleMonth) ? l.settleMonth.slice(2) : ''}
          placeholder="연-월"
          title="정산월 (예: 26-11)"
          onCommit={(v) => {
            const m = toMonth(v);
            if (m === null) return;
            patchLot(l.id, () => ({ settleMonth: m }), `${lotLabel(l)} 정산월 ${monthLabel(m) || '삭제'}`).catch(() => {});
          }}
          className="month-inp"
          aria-label={`${lotLabel(l)} 정산월`}
        />
        <input type="checkbox" className="size-5 accent-[#1d8a57]" checked={!!l.settled} onChange={(e) => toggle(e.target.checked)} aria-label={`${lotLabel(l)} 사육비 정산 완료`} />
      </label>
    </td>
  );
}

/** 정산월을 고르면 그 달 정산 실적 요약 */
function MonthSummary({ rows, month }: { rows: Row[]; month: string }) {
  const t = rows.reduce((a, { x }) => ({ net: a.net + x.net, loss: a.loss + x.loss, ship: a.ship + x.ship, stock: a.stock + Math.max(0, x.stock) }), { net: 0, loss: 0, ship: 0, stock: 0 });
  const done = rows.filter((r) => r.x.settled).length;
  const items = [
    ['구간', `${rows.length}개`, `정산 완료 ${done} · 미완료 ${rows.length - done}`],
    ['실정산 두수', n0(t.net), '두'],
    ['출하', n0(t.ship), '두'],
    ['손실', n0(t.loss), `손실율 ${pct(t.net ? t.loss / t.net : 0)}`],
    ['육성율', pct(t.net ? (t.ship + t.stock) / t.net : 0), t.stock ? `남은 재고 ${n0(t.stock)}두` : ''],
  ];
  return (
    <section className="monthsum">
      <h3 className="text-[15px] font-bold">{monthLabel(month)} 사육비 정산 실적</h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {items.map(([k, v, sub]) => (
          <div key={k}>
            <div className="text-[13px] opacity-75">{k}</div>
            <div className={`num text-2xl font-bold ${k === '육성율' && t.net ? survCls((t.ship + t.stock) / t.net) : ''}`}>{v}</div>
            {sub && <div className="text-[12px] opacity-75">{sub}</div>}
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------- 주차별 폐사 입력 표 (엑셀 손실현황과 같은 배치) ---------- */
function LossGrid({ rows, openLot, now, refDate }: { rows: Row[]; openLot: (id: string) => void; now: string; refDate: string }) {
  const { patchLot, params, notify } = useStore();
  const maps = rows.map(({ l }) => weekLossMap(l));
  const weeksN = Math.min(40, Math.max(1, ...rows.map((r) => r.x.endWeek), ...maps.flatMap((m) => [...m.keys()])));
  const weeks = Array.from({ length: weeksN }, (_, i) => i + 1);

  const setWeek = (l: LotRec, w: number, count: number) =>
    lossLocked(params, l.inDate, w) ? notify('마감된 주차라 고칠 수 없습니다.', 'err') :
    patchLot(l.id, (cur) => weekLossPatch(cur, w, count), `${lotLabel(l)} ${w}주차 폐사 ${count}두 저장`).catch(() => {});

  const colSum = (w: number) => maps.reduce((s, m) => s + (m.get(w) || 0), 0);
  const tot = rows.reduce((a, { x }) => ({ net: a.net + x.net, loss: a.loss + x.loss, stock: a.stock + x.stock }), { net: 0, loss: 0, stock: 0 });

  return (
    <div className="card p-0">
      <div className="scroll">
        <table className="tbl lossgrid fit">
          <thead>
            <tr>
              <th className="c-farm">농가</th>
              <th className="c-grp">그룹명</th>
              <th className="c-barn">동</th>
              <th className="c-date">전입일<br />일령</th>
              <th className="c-num">실정산</th>
              <th className="c-num">크레임</th>
              {weeks.map((w) => <th key={w} className="wcol">{w}주</th>)}
              <th className="c-num2">누계<br />손실율</th>
              <th className="c-num">현재고</th>
              <th className="c-settle">사육비<br />정산</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ l, x }, i) => {
              const m = maps[i];
              const live = x.active;
              const nowWeek = weekNo(l.inDate, now);
              const refWeek = weekNo(l.inDate, refDate);
              const showRef = refWeek >= 1 && (live || refWeek <= x.endWeek);
              return (
                <tr key={l.id} className={`${x.settled ? 'dim' : ''} ${x.stock <= 0 ? 'empty' : ''}`}>
                  <FarmCell rows={rows} i={i} />
                  <td><button className="link" onClick={() => openLot(l.id)} title={`상세 열기 · ${l.groupName}`}>{shortGroup(l.groupName) || '그룹명 없음'}</button></td>
                  <td className="font-medium">
                    {l.barn}
                    {showRef && <div className="refwk">{refWeek}주차</div>}
                  </td>
                  <td>{ymd(l.inDate)}<div className="sub">{x.age}일</div></td>
                  <td className="num">{n0(x.net)}</td>
                  <td className="num">{l.claim ? n0(l.claim) : 0}</td>
                  {weeks.map((w) => {
                    const future = live && w > nowWeek;
                    const locked = lossLocked(params, l.inDate, w);
                    const justClosed = locked && weekSat(l.inDate, w) === params.lossLock; // 방금 마감한 주
                    const v = m.get(w) ?? (w <= x.endWeek ? 0 : '');
                    return (
                      <td
                        key={w}
                        className={`cell wcol ${showRef && w === refWeek ? 'now' : ''} ${locked ? 'locked' : ''} ${justClosed ? 'just-closed' : ''}`}
                        title={`${w}주차 ${md(weekSun(l.inDate, w))}(일)~${md(weekSat(l.inDate, w))}(토)${locked ? ' · 마감' : ''}`}
                      >
                        <CommitInput type="number" value={v} disabled={future || locked} onCommit={(s) => setWeek(l, w, Number(s) || 0)} aria-label={`${lotLabel(l)} ${w}주차 폐사`} />
                      </td>
                    );
                  })}
                  <td className="num"><b>{n0(x.loss)}</b><div className="sub"><span className={Math.round(x.lossRate * 1000) > 50 ? 'surv-bad loss-bad' : ''}>{pct(x.lossRate)}</span></div></td>
                  <td className="num">{n0(x.stock)}</td>
                  <SettleCell l={l} />
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={weeksN + 9} className="py-10 text-center text-[var(--muted)]">조건에 맞는 구간이 없습니다.</td></tr>}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td>합계</td><td /><td /><td />
                <td className="num">{n0(tot.net)}</td>
                <td className="num">{n0(rows.reduce((s, r) => s + (r.l.claim || 0), 0))}</td>
                {weeks.map((w) => <td key={w} className="num wcol">{n0(colSum(w))}</td>)}
                <td className="num">{n0(tot.loss)}<div className="sub">{pct(tot.net ? tot.loss / tot.net : 0)}</div></td>
                <td className="num">{n0(tot.stock)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

/* ---------- 현황 요약 표 ---------- */
/** 접종일 칸: 기록한 날짜(초록) 또는 예정일(회색 안내) */
function VaxCell({ l, k, active, now }: { l: LotRec; k: keyof Vaccines; active: boolean; now: string }) {
  const { patchLot } = useStore();
  const v = VAX.find((x) => x.key === k)!;
  const raw = l.vaccines[k] || '';
  const due = v.due(l.inDate);
  const late = active && !raw && !!due && due < now;
  return (
    <td className={`cell vax ${raw ? 'done' : late ? 'late' : ''}`} onClick={(e) => e.stopPropagation()}
      title={`${v.label}${v.rule ? ` · ${v.rule} (예정 ${dueLabel(k, l.inDate)})` : ''}${raw ? ` · 접종 ${raw}` : ''}\n날짜(예: 12/14), o(완료·날짜 없음), x(안 해도 됨) 입력`}>
      <CommitInput
        value={isDate(raw) ? md(raw) : raw === 'x' ? 'X' : raw === 'o' ? 'O' : raw}
        placeholder={active ? dueLabel(k, l.inDate).split('~')[0] : ''}
        onCommit={(s) => {
          const d = /^\s*[xX×]\s*$/.test(s) ? 'x' : /^\s*[oO○ㅇ]\s*$/.test(s) ? 'o' : parseDay(s, l.inDate);
          if (d === null) return;
          patchLot(l.id, (cur) => ({ vaccines: { ...cur.vaccines, [k]: d } }),
            `${lotLabel(l)} ${v.label} ${d === 'x' ? '안 함(완료)' : d === 'o' ? '완료(날짜 없음)' : d ? md(d) : '삭제'}`).catch(() => {});
        }}
        aria-label={`${lotLabel(l)} ${v.label} 접종일`}
      />
    </td>
  );
}

function Summary({ rows, openLot }: { rows: Row[]; openLot: (id: string) => void }) {
  // 다음 주(일~토) 출하: 출하 예정 표와 같은 계산 (출하계획 확정 주 반영)
  const { params, weeks: shipWeeks } = useStore();
  const now = today();
  const nextWeek = useMemo(() => {
    const act = rows.filter(({ x }) => x.active);
    const plans = plansWithConfirmed(act.map((r) => r.l), new Map(act.map((r) => [r.l.id, r.x.plans])), new Map(act.map((r) => [r.l.id, r.x.stock])), shipWeeks, params, now);
    const a = addDays(weekStart(now), 7), b = addDays(a, 7);
    return new Map(act.map(({ l }) => [l.id, (plans.get(l.id) ?? []).filter((p) => p.auto && p.date >= a && p.date < b).reduce((s, p) => s + p.count, 0)]));
  }, [rows, shipWeeks, params, now]);
  const nextSun = addDays(weekStart(now), 7);
  // 월별 출하: 보이는 구간들의 출하가 있는 달 + 이번 달. 4달이 넘으면 앞쪽은 「이전」으로 묶음
  const shipMonths = useMemo(() => {
    const set = new Set<string>([now.slice(0, 7)]);
    for (const { l } of rows) for (const sh of l.ships) if (sh.date) set.add(sh.date.slice(0, 7));
    const all = [...set].sort();
    const keep = all.slice(-4);
    return { keep, before: all.length > keep.length ? keep[0] : '' };
  }, [rows, now]);
  const monthShip = (l: LotRec, m: string) => l.ships.reduce((t, sh) => t + ((m === 'before' ? sh.date && sh.date.slice(0, 7) < shipMonths.before : sh.date?.slice(0, 7) === m) ? Number(sh.count) || 0 : 0), 0);
  const mCols = [...(shipMonths.before ? ['before'] : []), ...shipMonths.keep];
  const mLabel = (m: string) => (m === 'before' ? '이전' : `${Number(m.slice(5))}월`);
  const tot = rows.reduce(
    (a, { x }) => ({ net: a.net + x.net, loss: a.loss + x.loss, ship: a.ship + x.ship, stock: a.stock + x.stock, exp: a.exp + (x.active ? x.expected : 0) }),
    { net: 0, loss: 0, ship: 0, stock: 0, exp: 0 },
  );
  return (
    <div className="card p-0">
      <div className="scroll">
        <table className="tbl summary fit">
          <thead>
            <tr>
              <th className="c-farm">농가</th><th className="c-grp">그룹명</th><th className="c-barn">동</th><th className="c-date">전입일<br />일령</th><th>자돈</th>
              <th>크레임</th><th>실정산</th><th>평체</th><th>손실<br />손실율</th>
              {mCols.map((m) => <th key={m} className="c-mship">{mLabel(m)}<br /><span className="font-normal">출하</span></th>)}
              <th>출하</th>
              <th>현재고</th><th>육성율</th>
              {VAX.map((v) => <th key={v.key} className="vaxh" title={v.rule}>{v.label}{v.rule && <><br /><span className="font-normal">{v.rule.replace('전입 후 ', '').replace('전입 ', '')}</span></>}</th>)}
              <th>첫출하<br />예상</th>
              <th className="r">출하예상</th><th className="c-next" title={`${md(nextSun)}(일)~${md(addDays(nextSun, 6))}(토)`}>다음주 출하<br /><span className="font-normal">{md(nextSun)}~</span></th><th className="c-settle">사육비<br />정산</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ l, x }, i) => (
              <tr key={l.id} onClick={() => openLot(l.id)} className={`cursor-pointer ${x.settled ? 'dim' : ''} ${x.stock <= 0 ? 'empty' : ''}`}>
                <FarmCell rows={rows} i={i} />
                <td>{shortGroup(l.groupName)}</td>
                <td className="font-medium">{l.barn}</td>
                <td>{ymd(l.inDate)}<div className="sub">{x.age}일</div></td>
                <td title={l.source}>{l.source}</td>
                <td className="num">{l.claim ? n0(l.claim) : 0}</td>
                <td className="num">{n0(x.net)}</td>
                <td className="num">{n1(x.avgW)}</td>
                <td className="num">{n0(x.loss)}<div className="sub"><span className={Math.round(x.lossRate * 1000) > 50 ? 'surv-bad loss-bad' : ''}>{pct(x.lossRate)}</span></div></td>
                {mCols.map((m) => { const v = monthShip(l, m); return <td key={m} className={`num c-mship ${v ? '' : 'text-[var(--muted)]'}`}>{v ? n0(v) : '-'}</td>; })}
                <td className="num">{n0(x.ship)}</td>
                <td className="num font-semibold">{n0(x.stock)}</td>
                <td className="num"><span className={survCls(x.survival)}>{pct(x.survival)}</span></td>
                {VAX.map((v) => <VaxCell key={v.key} l={l} k={v.key} active={x.active} now={today()} />)}
                <td>{x.active ? md(x.firstShip) : ''}</td>
                <td className="num">{x.active ? n0(x.expected) : ''}</td>
                <td className={`num font-medium ${nextWeek.get(l.id) ? 'text-[var(--green)]' : 'text-[var(--muted)]'}`}>{n0(nextWeek.get(l.id) ?? 0)}두</td>
                <SettleCell l={l} />
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={21 + mCols.length} className="py-10 text-center text-[var(--muted)]">조건에 맞는 구간이 없습니다.</td></tr>}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td>합계</td><td colSpan={4} />
                <td className="num">{n0(rows.reduce((s, r) => s + (r.l.claim || 0), 0))}</td>
                <td className="num">{n0(tot.net)}</td><td />
                <td className="num">{n0(tot.loss)}<div className="sub">{pct(tot.net ? tot.loss / tot.net : 0)}</div></td>
                {mCols.map((m) => <td key={m} className="num c-mship">{n0(rows.reduce((t, r) => t + monthShip(r.l, m), 0))}</td>)}
                <td className="num">{n0(tot.ship)}</td>
                <td className="num">{n0(tot.stock)}</td>
                <td className="num">{pct(tot.net ? (tot.ship + tot.stock) / tot.net : 0)}</td>
                <td colSpan={4} />
                <td />
                <td className="num">{n0(tot.exp)}</td>
                <td className="num">{n0([...nextWeek.values()].reduce((s, v) => s + v, 0))}두</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

/** 사육현황 엑셀 저장: 사용자 파일(경기북부 시트) 그대로에 대시보드 내용을 채움 */
function FarmExcelButton() {
  const { lots, params, notify } = useStore();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const { buildFarmXlsx, hasFarmTemplate } = await import('../lib/farmXlsx');
      if (!(await hasFarmTemplate())) { notify('사육현황 엑셀 양식이 없습니다.', 'err'); return; }
      const now = today();
      const { blob, problems } = await buildFarmXlsx(lots.filter((l) => l.region === '경기북부'), params, now);
      const res = await saveFile(blob, `0.${now.slice(0, 4)}년 사육현황_권영제.xlsx`);
      if (res === 'host') notify('이 화면에서는 파일 저장이 막혀 있습니다. 브라우저로 열어 다시 해보세요.', 'err');
      else if (res === 'saved') notify(problems.length ? `저장했습니다. 확인할 점: ${problems.join(' / ')}` : '엑셀 파일을 저장했습니다.', problems.length ? 'err' : 'ok');
    } catch { notify('엑셀 파일을 만들지 못했습니다.', 'err'); }
    finally { setBusy(false); }
  };
  return <button type="button" className="btn btn-line btn-sm ml-auto" onClick={save} disabled={busy} title="바탕화면 사육현황 파일과 같은 모양(경기북부 시트)으로 저장">{busy ? '만드는 중…' : '엑셀 파일 저장'}</button>;
}

/* ---------- 주차 마감: 누르면 그 주(일~토)까지 폐사 칸 잠금 ---------- */
function LossLockBar({ refDate }: { refDate: string }) {
  const { params, setLossLock } = useStore();
  const sun = weekStart(refDate);
  const sat = addDays(sun, 6);
  const lock = params.lossLock || '';
  const done = !!lock && lock >= sat;
  // 다음에 걸 마감: 마감이 이번 주보다 뒤처져 있으면 그다음 한 주, 아니면 이번 주
  const nSat = lock && addDays(lock, 7) < sat ? addDays(lock, 7) : sat;
  const nSun = addDays(nSat, -6);
  return (
    <div className="lockbar">
      {lock && (
        <span className="lock-tag" title={params.lossLockAt ? `마감 ${new Date(params.lossLockAt).toLocaleString('ko-KR')}` : undefined}>
          🔒 {md(lock)}(토)까지 마감 <span className="lock-new">노란 칸 = {md(addDays(lock, -6))}~{md(lock)} 마감분</span>
        </span>
      )}
      {!done && (
        // 마감을 풀었다가 다시 걸 때는 한 주씩: 마감된 다음 주부터 차례로
        <ConfirmButton className="btn-sm btn-lock" armedLabel={`${md(nSun)}~${md(nSat)} 마감할까요?`} onConfirm={() => setLossLock(nSat, `${md(nSun)}~${md(nSat)} 주차를 마감했습니다. 이 주까지 폐사는 고칠 수 없습니다.`).catch(() => {})}>
          {nSat === sat ? '이번 주 마감' : '한 주 다시 마감'} ({md(nSun)}~{md(nSat)})
        </ConfirmButton>
      )}
      {lock && (
        <ConfirmButton className="btn-sm" armedLabel="한 주 풀까요?" onConfirm={() => { const prev = addDays(lock, -7); setLossLock(prev < '2000' ? '' : prev, `${md(addDays(lock, -6))}~${md(lock)} 주차 마감을 풀었습니다.`).catch(() => {}); }}>
          마감 풀기
        </ConfirmButton>
      )}
    </div>
  );
}
