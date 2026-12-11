import { useMemo } from 'react';
import { useStore } from '../lib/store';
import { autoPlansPatch, derive, lotLabel, manualPlans, n0, newId } from '../lib/calc';
import { addDays, md, today, weekStart, weekday, ymd } from '../lib/date';
import type { LotRec, PlanEntry } from '../types';
import { CommitInput, ConfirmButton } from './ui';

const WEEKS = 10;

/** 엑셀 ‘차주계획(일별)’ + ‘주차별 출하계획’을 한 표로. 칸에 숫자를 넣으면 바로 저장됩니다. */
export function PlanBoard({ openLot }: { openLot: (id: string) => void }) {
  const { lots, params, patchLot } = useStore();
  const now = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(now, i));
  const dayEnd = addDays(now, 7); // 일별 구간 끝(미포함)
  const firstWeek = weekStart(dayEnd);
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(firstWeek, i * 7));

  const rows = useMemo(
    () => lots.map((l) => ({ l, x: derive(l, params, now) })).filter(({ x }) => x.active || x.planTotal > 0)
      .sort((a, b) => a.x.firstShip.localeCompare(b.x.firstShip)),
    [lots, params, now],
  );

  const inWeek = (date: string, ws: string) => date >= ws && date < addDays(ws, 7) && date >= dayEnd;
  const pick = (plans: PlanEntry[], f: (d: string) => boolean) => plans.filter((p) => f(p.date));
  const sumWhere = (plans: PlanEntry[], f: (d: string) => boolean) => pick(plans, f).reduce((s, p) => s + p.count, 0);
  const tip = (plans: PlanEntry[], f: (d: string) => boolean) =>
    pick(plans, f).filter((p) => p.auto).map((p) => `출하 ${p.slot}주차 · ${md(p.date)}(${weekday(p.date)}) ${p.count}두 · 약 ${p.loads}차`).join('\n') || undefined;
  const later = addDays(weeks[weeks.length - 1], 7);

  // 칸을 고치면 그 로트는 ‘직접 입력’으로 바뀜 (그때까지의 자동 계획을 저장하고 고친 칸만 바꿈)
  const edit = (l: LotRec, drop: (d: string) => boolean, date: string, count: number, msg: string) =>
    patchLot(l.id, (cur) => ({
      planMode: 'manual' as const,
      plans: [...manualPlans(cur, params, now).filter((p) => !drop(p.date)), ...(count ? [{ id: newId('p'), date, count }] : [])],
    }), msg).catch(() => {});
  const setDay = (l: LotRec, day: string, count: number) => edit(l, (d) => d === day, day, count, `${l.farm} ${md(day)} ${count}두`);
  const setWeekCell = (l: LotRec, ws: string, count: number) => {
    // 자동 계획이 있던 요일을 유지
    const keep = derive(l, params, now).plans.find((p) => inWeek(p.date, ws))?.date;
    edit(l, (d) => inWeek(d, ws), keep ?? (ws < dayEnd ? dayEnd : ws), count, `${l.farm} ${md(ws)}주 ${count}두`);
  };
  const toAuto = (l: LotRec) => patchLot(l.id, (cur) => autoPlansPatch(cur, now), `${lotLabel(l)} 자동 계획으로`).catch(() => {});
  const manualRows = rows.filter(({ x }) => !x.planAuto);

  const colTotal = (f: (d: string) => boolean) => rows.reduce((s, { x }) => s + sumWhere(x.plans, f), 0);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">출하 계획</h1>
        <p className="text-sm text-[var(--muted)]">
          출하계획은 <b>자동</b>으로 잡힙니다. 첫출하(114kg) 주부터 6주 동안, 1주차는 재고의 10%(30두 미만이면 한 주 미룸), 2~6주차는 남은 두수를 2:3:4:4:2로 나누고 막탕은 2차(120두) 이내로 맞춥니다.
          칸을 직접 고치면 그 로트는 ‘직접’으로 바뀌고, ‘자동으로’를 누르면 다시 자동 계산됩니다. 잔여 = 출하예상 − 오늘 이후 계획.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="chip-auto">자동</span><span className="text-[var(--muted)]">자동 계산된 칸 (마우스를 올리면 차수 표시)</span>
        <span className="chip-manual">직접</span><span className="text-[var(--muted)]">직접 고친 로트 {manualRows.length}개</span>
        {manualRows.length > 0 && (
          <ConfirmButton className="btn-sm" onConfirm={() => manualRows.forEach(({ l }) => toAuto(l))}>모두 자동으로</ConfirmButton>
        )}
      </div>
      <div className="card p-0">
        <div className="scroll">
          <table className="tbl plan">
            <thead>
              <tr>
                <th className="sticky-col">농가 · 동</th>
                <th>계획</th>
                <th className="r">첫출하</th>
                <th className="r">출하예상</th>
                <th className="r">지난 계획</th>
                {days.map((d) => <th key={d} className={`r ${d === now ? 'today' : ''}`}>{md(d)}<br /><span className="font-normal">{weekday(d)}</span></th>)}
                {weeks.map((w) => <th key={w} className="r wkcol">{md(w < dayEnd ? dayEnd : w)}~<br /><span className="font-normal">주</span></th>)}
                <th className="r">이후</th>
                <th className="r">잔여</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ l, x }) => {
                const past = sumWhere(x.plans, (d) => d < now);
                const after = sumWhere(x.plans, (d) => d >= later);
                const auto = (f: (d: string) => boolean) => (x.planAuto && sumWhere(x.plans, f) ? 'auto' : '');
                return (
                  <tr key={l.id}>
                    <td className="sticky-col"><button className="link text-left font-medium" onClick={() => openLot(l.id)}>{lotLabel(l)}</button><div className="text-[12px] text-[var(--muted)]">재고 {n0(x.stock)} · {ymd(l.inDate)}</div></td>
                    <td>
                      {x.planAuto ? <span className="chip-auto">자동</span> : (
                        <span className="inline-flex items-center gap-1"><span className="chip-manual">직접</span><ConfirmButton className="btn-sm" onConfirm={() => toAuto(l)}>자동으로</ConfirmButton></span>
                      )}
                    </td>
                    <td className="r">{md(x.firstShip)}</td>
                    <td className="r num">{n0(x.expected)}</td>
                    <td className={`r num ${past ? 'warn' : 'text-[var(--muted)]'}`}>{past ? n0(past) : ''}</td>
                    {days.map((d) => (
                      <td key={d} className={`cell ${d === now ? 'today' : ''} ${auto((p) => p === d)}`} title={tip(x.plans, (p) => p === d)}>
                        <CommitInput type="number" value={sumWhere(x.plans, (p) => p === d) || ''} onCommit={(v) => setDay(l, d, Number(v) || 0)} aria-label={`${lotLabel(l)} ${md(d)}`} />
                      </td>
                    ))}
                    {weeks.map((w) => (
                      <td key={w} className={`cell wkcol ${auto((p) => inWeek(p, w))}`} title={tip(x.plans, (p) => inWeek(p, w))}>
                        <CommitInput type="number" value={sumWhere(x.plans, (p) => inWeek(p, w)) || ''} onCommit={(v) => setWeekCell(l, w, Number(v) || 0)} aria-label={`${lotLabel(l)} ${md(w)}주`} />
                      </td>
                    ))}
                    <td className="r num text-[var(--muted)]">{after ? n0(after) : ''}</td>
                    <td className={`r num font-semibold ${Math.round(x.remain) < 0 ? 'warn' : ''}`}>{n0(x.remain)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td className="sticky-col">합계</td><td /><td />
                <td className="r num">{n0(rows.reduce((s, r) => s + r.x.expected, 0))}</td>
                <td className="r num">{n0(colTotal((d) => d < now))}</td>
                {days.map((d) => <td key={d} className="r num">{n0(colTotal((p) => p === d))}</td>)}
                {weeks.map((w) => <td key={w} className="r num wkcol">{n0(colTotal((p) => inWeek(p, w)))}</td>)}
                <td className="r num">{n0(colTotal((d) => d >= later))}</td>
                <td className="r num">{n0(rows.reduce((s, r) => s + r.x.remain, 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
