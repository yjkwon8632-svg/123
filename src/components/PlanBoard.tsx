import { useMemo, useState } from 'react';
import { isConfPlan, plansWithConfirmed } from '../lib/confirmPlan';
import { isHoliday } from '../lib/week';
import { useStore } from '../lib/store';
import { derive, lotLabel, n0, n1, pct, survCls } from '../lib/calc';
import { addDays, diffDays, md, today, weekStart, weekday, ymd } from '../lib/date';
import type { LotRec, PlanEntry } from '../types';

/** 출하계획: 입력 없이 자동 계산된 계획을 주별(월~금 출하)로, 이번 주부터 막탕까지 보여줌 */
export function PlanBoard({ openLot }: { openLot: (id: string) => void }) {
  const { lots, params, weeks: shipWeeks } = useStore();
  const now = today();
  const truck = params.truckSize || 60;

  const all = useMemo(() => {
    const ws = weekStart(now);
    // 재고가 남았거나, 이번 주에 출하해서 막 끝난 구간
    const base = lots.map((l) => ({ l, x: derive(l, params, now) })).filter(({ l, x }) => x.active || l.ships.some((s) => s.date >= ws && s.date < addDays(ws, 7)))
      .sort((a, b) => a.x.firstShip.localeCompare(b.x.firstShip));
    // 출하계획이 확정된 주는 확정 두수로 바꿔 넣음
    const plans = plansWithConfirmed(base.map((r) => r.l), new Map(base.map((r) => [r.l.id, r.x.plans])), new Map(base.map((r) => [r.l.id, r.x.stock])), shipWeeks, params, now);
    return base.map(({ l, x }) => ({ l, x: { ...x, plans: plans.get(l.id) ?? x.plans } }));
  }, [lots, params, now, shipWeeks]);
  const confWeeks = new Set(Object.values(shipWeeks).filter((w) => w.done).map((w) => w.week));
  // 엑셀처럼 「농가 · 동」 머리글에서 농장을 골라 봄
  const [farm, setFarm] = useState('');
  const farms = useMemo(() => [...new Set(all.map(({ l }) => l.farm))].sort((a, b) => a.localeCompare(b, 'ko')), [all]);
  const rows = farm ? all.filter(({ l }) => l.farm === farm) : all;

  // 이번 주부터 가장 늦은 막탕 주까지 주별(일~토) 칸
  const thisWeek = weekStart(now);
  const lastDate = all.flatMap(({ x }) => x.plans.filter((p) => p.auto).map((p) => p.date)).reduce((m, d) => (d > m ? d : m), now);
  const weeks = Array.from({ length: diffDays(thisWeek, weekStart(lastDate)) / 7 + 1 }, (_, i) => addDays(thisWeek, i * 7));
  // 칸: 주(일~토). 달에 걸친 주는 달별로 두 칸으로 나눔 (예: 3/28~31 → 3월, 4/1~3 → 4월, 「같은 주」 표시)
  // 출하일(월~금, 공휴일 제외)이 하루도 없는 쪽은 칸을 만들지 않음 (예: 1/31(일)만 1월이면 2/1 칸 하나)
  type Col = { key: string; sun: string; from: string; to: string; ym: string; split: boolean };
  const hasWeekday = (a: string, b: string) => { for (let d = a; d < b; d = addDays(d, 1)) { const k = new Date(`${d}T00:00:00Z`).getUTCDay(); if (k >= 1 && k <= 5 && !isHoliday(d)) return true; } return false; };
  // 영업일: 월~금 중 공휴일 뺀 날 수
  const bizDays = (a: string, b: string) => { let n = 0; for (let d = a; d < b; d = addDays(d, 1)) { const k = new Date(`${d}T00:00:00Z`).getUTCDay(); if (k >= 1 && k <= 5 && !isHoliday(d)) n++; } return n; };
  const hasPlan = (a: string, b: string) => all.some(({ x }) => x.plans.some((p) => p.auto && p.date >= a && p.date < b));
  const cols: Col[] = weeks.flatMap((w) => {
    const end = addDays(w, 7);
    const b = `${addDays(w, 6).slice(0, 7)}-01`;
    const segs = (b > w ? [[w, b], [b, end]] : [[w, end]]).filter(([a, z]) => hasWeekday(a, z) || hasPlan(a, z));
    return segs.map(([a, z]) => ({ key: a, sun: w, from: a, to: z, ym: a.slice(0, 7), split: segs.length > 1 }));
  });
  const inCol = (date: string, c: Col) => date >= c.from && date < c.to;
  const pick = (plans: PlanEntry[], f: (d: string) => boolean) => plans.filter((p) => p.auto && f(p.date));
  const sumWhere = (plans: PlanEntry[], f: (d: string) => boolean) => pick(plans, f).reduce((s, p) => s + p.count, 0);
  // 이번 주에 이미 실은 두수 (출하 실적)
  const doneIn = (l: LotRec, c: Col) => (c.sun === thisWeek ? l.ships.filter((s) => inCol(s.date, c)).reduce((a, s) => a + (Number(s.count) || 0), 0) : 0);
  const colTotal = (f: (d: string) => boolean) => rows.reduce((s, { x }) => s + sumWhere(x.plans, f), 0);

  // 달이 바뀌는 첫 주 왼쪽에 굵은 선 (주는 일~토, 평일이 더 많은 달(수요일 기준)에 넣음)
  const months = cols.reduce<{ m: string; n: number }[]>((a, c) => {
    const m = c.ym;
    if (a.at(-1)?.m === m) a[a.length - 1].n++; else a.push({ m, n: 1 });
    return a;
  }, []);
  const ms = (c: Col, i: number) => (i > 0 && c.ym !== cols[i - 1].ym ? ' mstart' : '');
  const last = (plans: PlanEntry[]) => plans.filter((p) => p.auto && !isConfPlan(p)).reduce((m, p) => Math.max(m, p.slot || 0), 0);
  const cell = (key: string, isThis: boolean, plans: PlanEntry[], f: (d: string) => boolean, cls = '', done = 0) => {
    const ps = pick(plans, f);
    const v = ps.reduce((s, p) => s + p.count, 0);
    // 이번 주: 실은 것은 「완료」, 아직 안 실은 것은 「(예정)」
    if (isThis) return (
      <td key={key} className={`pcell ${cls} ${v || done ? 'has' : ''} ${done && !v ? 'done' : ''}`}
        title={[done ? `이번 주 출하 완료 ${done}두` : '', ...ps.map((p) => `${md(p.date)}(${weekday(p.date)}) ${p.count}두 예정`)].filter(Boolean).join('\n') || undefined}>
        {done ? <><b>{n0(done)}</b><span>완료</span></> : null}
        {v ? <><b>{n0(v)}</b><span>(예정)</span></> : null}
      </td>
    );
    return (
      <td key={key} className={`pcell ${cls} ${v ? 'has' : ''}`}
        title={ps.map((p) => `${isConfPlan(p) ? '출하계획 확정' : `출하 ${p.slot}주차`} · ${md(p.date)}(${weekday(p.date)}) ${p.count}두 · 약 ${p.loads}차`).join('\n') || undefined}>
        {v ? <><b>{n0(v)}</b><span>{[...new Set(ps.map((p) => (isConfPlan(p) ? '확정' : p.slot === last(plans) ? '막탕' : `${p.slot}주`)))].join('·')}</span><span>{Math.max(1, Math.round(v / truck))}차</span></> : ''}
      </td>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">출하 예정 (자동 계산)</h1>
        <p className="text-sm text-[var(--muted)]">
          입력하지 않아도 <b>자동으로 계산</b>됩니다. 첫출하({params.targetWeight}kg) 주부터 {1 + params.curve.length}주 동안 출하합니다.
          1주차는 재고의 {Math.round(params.firstRate * 100)}%({truck / 2}두 미만이면 한 주 미룸), 그다음 주부터 남은 두수를 {params.curve.join(':')}로 나누고,
          막탕은 {params.lastLoads}차({params.lastLoads * truck}두) 이내로 맞추며 두수는 10두 단위로 반올림합니다. 출하는 월~금만 잡고(주말이면 월요일로), 이번 주부터 마지막 막탕 주까지 주별로 한 화면에 보여줍니다(농가 칸에 마우스를 올리면 상세). 폐사·출하 실적을 넣으면 바로 다시 계산됩니다.
          칸 아래 작은 글씨는 출하 몇 주차인지와 상차 차수입니다.
          {' '}<b>출하계획에서 주간 확정한 주</b>(파란 머리글)는 확정 두수를 농장별로 먼저 들어온 구간부터 넣고, 그다음 주부터 남은 재고로 다시 계산합니다.
          {' '}<b>이번 주</b>는 이미 실은 두수를 「완료」로, 출하계획에서 아직 안 실은 두수를 「(예정)」으로 보여줍니다.
          {' '}주는 일~토이고, 달에 걸친 주는 달별로 두 칸으로 나눠 <b>「같은 주」</b>로 표시합니다(예: 3/28~31은 3월, 4/1~3은 4월).
        </p>
      </div>
      <div className="card p-0">
        <div className="scroll">
          <table className="tbl plan">
            <thead>
              <tr className="month-row">
                <th className="lotcol" rowSpan={2}>
                  <select className={`th-filter ${farm ? 'on' : ''}`} value={farm} onChange={(e) => setFarm(e.target.value)} aria-label="농가 필터">
                    <option value="">농가 · 동 ▾</option>
                    {farms.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </th>
                <th className="expcol" rowSpan={2}>출하<br />예상</th>
                {months.map((g, i) => (
                  <th key={g.m} colSpan={g.n} className={`month${i ? ' mstart' : ''}`}>
                    {g.m.slice(0, 4) !== now.slice(0, 4) ? `${g.m.slice(0, 4)}년 ` : ''}{Number(g.m.slice(5))}월
                  </th>
                ))}
              </tr>
              <tr>
                {cols.map((c, i) => (
                  <th key={c.key} className={`${c.sun === thisWeek ? 'today' : ''}${ms(c, i)}${confWeeks.has(c.sun) ? ' confwk' : ''}${c.split ? ` splitwk ${c.from === c.sun ? 'split1' : 'split2'}` : ''}`}
                    title={`${md(c.sun)}(일) ~ ${md(addDays(c.sun, 6))}(토) 주${c.split ? ` 중 ${md(c.from)}~${md(addDays(c.to, -1))} (${Number(c.ym.slice(5))}월분)` : ''}, 출하는 월~금`}>
                    {md(c.from)}<br /><span className="font-normal">{confWeeks.has(c.sun) ? '확정' : c.sun === thisWeek ? '이번주' : '주'}</span>
                    {bizDays(c.from, c.to) !== 5 && <span className="bizd">({bizDays(c.from, c.to)}일)</span>}
                    {c.split ? <span className="samewk">같은 주</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ l, x }) => (
                <tr key={l.id}>
                  <td className="lotcol" title={`전입 ${ymd(l.inDate)} · 첫출하 예상 ${md(x.firstShip)} · 출하 실적 ${n0(x.ship)}두 · 육성율 ${pct(x.survival)}`}>
                    <button className="link font-medium" onClick={() => openLot(l.id)}>{lotLabel(l)}</button>
                    <div className="sub">전입 {ymd(l.inDate)} · 평체 {x.avgW ? `${n1(x.avgW)}kg` : '-'}</div>
                    <div className="sub">재고 {n0(x.stock)} · 육성율 <span className={survCls(x.survival)}>{pct(x.survival)}</span></div>
                    <div className="sub">첫출하 {md(x.firstShip)}{x.ship ? ` · 실적 ${n0(x.ship)}` : ''}</div>
                  </td>
                  <td className="num font-semibold">{n0(x.expected)}</td>
                  {cols.map((c, i) => cell(c.key, c.sun === thisWeek, x.plans, (p) => inCol(p, c), `${c.sun === thisWeek ? 'today' : ''}${ms(c, i)}${c.split ? ` splitwk ${c.from === c.sun ? 'split1' : 'split2'}` : ''}`, doneIn(l, c)))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="lotcol">{farm ? `${farm} 합계` : '합계'} ({rows.length}개 구간)</td>
                <td className="num">{n0(rows.reduce((s, r) => s + r.x.expected, 0))}</td>
                {cols.map((c, i) => <td key={c.key} className={`num${ms(c, i)}${c.split ? ` ${c.from === c.sun ? 'split1' : 'split2'}` : ''}`}>{n0(colTotal((p) => inCol(p, c)) + rows.reduce((s, r) => s + doneIn(r.l, c), 0))}</td>)}
              </tr>
              <tr className="month-total">
                <td className="lotcol">월별 합계</td>
                <td />
                {months.map((g, i) => (
                  <td key={g.m} colSpan={g.n} className={`num${i ? ' mstart' : ''}`}>
                    {Number(g.m.slice(5))}월 {n0(cols.filter((c) => c.ym === g.m).reduce((t, c) => t + colTotal((p) => inCol(p, c)) + rows.reduce((s, r) => s + doneIn(r.l, c), 0), 0))}두
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
