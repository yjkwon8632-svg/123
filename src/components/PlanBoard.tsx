import { useMemo } from 'react';
import { useStore } from '../lib/store';
import { derive, lotLabel, n0, pct } from '../lib/calc';
import { addDays, md, today, weekStart, weekday, ymd } from '../lib/date';
import type { PlanEntry } from '../types';

const WEEKS = 10;

/** 출하계획: 입력 없이 자동 계산된 계획을 보여줌. 오늘부터 7일은 일별, 이후는 주별(일~토) */
export function PlanBoard({ openLot }: { openLot: (id: string) => void }) {
  const { lots, params } = useStore();
  const now = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(now, i));
  const dayEnd = addDays(now, 7); // 일별 구간 끝(미포함)
  const firstWeek = weekStart(dayEnd);
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(firstWeek, i * 7));
  const later = addDays(weeks[weeks.length - 1], 7);
  const truck = params.truckSize || 60;

  const rows = useMemo(
    () => lots.map((l) => ({ l, x: derive(l, params, now) })).filter(({ x }) => x.active)
      .sort((a, b) => a.x.firstShip.localeCompare(b.x.firstShip)),
    [lots, params, now],
  );

  const inWeek = (date: string, ws: string) => date >= ws && date < addDays(ws, 7) && date >= dayEnd;
  const pick = (plans: PlanEntry[], f: (d: string) => boolean) => plans.filter((p) => p.auto && f(p.date));
  const sumWhere = (plans: PlanEntry[], f: (d: string) => boolean) => pick(plans, f).reduce((s, p) => s + p.count, 0);
  const colTotal = (f: (d: string) => boolean) => rows.reduce((s, { x }) => s + sumWhere(x.plans, f), 0);

  const cell = (key: string, plans: PlanEntry[], f: (d: string) => boolean, cls = '') => {
    const ps = pick(plans, f);
    const v = ps.reduce((s, p) => s + p.count, 0);
    return (
      <td key={key} className={`pcell ${cls} ${v ? 'has' : ''}`}
        title={ps.map((p) => `출하 ${p.slot}주차 · ${md(p.date)}(${weekday(p.date)}) ${p.count}두 · 약 ${p.loads}차`).join('\n') || undefined}>
        {v ? <><b>{n0(v)}</b><span>{ps.map((p) => `${p.slot}주`).join('·')} · {Math.max(1, Math.round(v / truck))}차</span></> : ''}
      </td>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">출하 계획</h1>
        <p className="text-sm text-[var(--muted)]">
          입력하지 않아도 <b>자동으로 계산</b>됩니다. 첫출하({params.targetWeight}kg) 주부터 {1 + params.curve.length}주 동안 출하합니다.
          1주차는 재고의 {Math.round(params.firstRate * 100)}%({truck / 2}두 미만이면 한 주 미룸), 그다음 주부터 남은 두수를 {params.curve.join(':')}로 나누고,
          막탕은 {params.lastLoads}차({params.lastLoads * truck}두) 이내로 맞추며 두수는 10두 단위로 반올림합니다. 폐사·출하 실적을 넣으면 바로 다시 계산됩니다.
          칸 아래 작은 글씨는 출하 몇 주차인지와 상차 차수입니다.
        </p>
      </div>
      <div className="card p-0">
        <div className="scroll">
          <table className="tbl plan">
            <thead>
              <tr>
                <th className="sticky-col">농가 · 동</th>
                <th>첫출하</th>
                <th>출하 실적</th>
                <th>육성율</th>
                <th>출하예상</th>
                {days.map((d) => <th key={d} className={d === now ? 'today' : ''}>{md(d)}<br /><span className="font-normal">{weekday(d)}</span></th>)}
                {weeks.map((w) => <th key={w} className="wkcol">{md(w < dayEnd ? dayEnd : w)}~<br /><span className="font-normal">주</span></th>)}
                <th>이후</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ l, x }) => (
                <tr key={l.id}>
                  <td className="sticky-col">
                    <button className="link font-medium" onClick={() => openLot(l.id)}>{lotLabel(l)}</button>
                    <div className="text-[12px] text-[var(--muted)]">재고 {n0(x.stock)} · {ymd(l.inDate)}</div>
                  </td>
                  <td>{md(x.firstShip)}</td>
                  <td className="num">{x.ship ? n0(x.ship) : ''}</td>
                  <td className="num">{pct(x.survival)}</td>
                  <td className="num font-semibold">{n0(x.expected)}</td>
                  {days.map((d) => cell(d, x.plans, (p) => p === d, d === now ? 'today' : ''))}
                  {weeks.map((w) => cell(w, x.plans, (p) => inWeek(p, w), 'wkcol'))}
                  {cell('later', x.plans, (p) => p >= later)}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="sticky-col">합계 ({rows.length}개 로트)</td>
                <td />
                <td className="num">{n0(rows.reduce((s, r) => s + r.x.ship, 0))}</td>
                <td />
                <td className="num">{n0(rows.reduce((s, r) => s + r.x.expected, 0))}</td>
                {days.map((d) => <td key={d} className="num">{n0(colTotal((p) => p === d))}</td>)}
                {weeks.map((w) => <td key={w} className="num wkcol">{n0(colTotal((p) => inWeek(p, w)))}</td>)}
                <td className="num">{n0(colTotal((d) => d >= later))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
