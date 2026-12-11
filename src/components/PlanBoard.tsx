import { useMemo } from 'react';
import { useStore } from '../lib/store';
import { derive, lotLabel, n0, newId } from '../lib/calc';
import { addDays, md, today, weekStart, weekday, ymd } from '../lib/date';
import type { LotRec } from '../types';
import { CommitInput } from './ui';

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
  const sumWhere = (l: LotRec, f: (d: string) => boolean) => l.plans.filter((p) => f(p.date)).reduce((s, p) => s + p.count, 0);
  const later = addDays(weeks[weeks.length - 1], 7);

  const setDay = (l: LotRec, day: string, count: number) =>
    patchLot(l.id, (cur) => ({ plans: [...cur.plans.filter((p) => p.date !== day), ...(count ? [{ id: newId('p'), date: day, count }] : [])] }),
      `${l.farm} ${md(day)} ${count}두`).catch(() => {});
  const setWeekCell = (l: LotRec, ws: string, count: number) =>
    patchLot(l.id, (cur) => ({
      plans: [...cur.plans.filter((p) => !inWeek(p.date, ws)), ...(count ? [{ id: newId('p'), date: ws < dayEnd ? dayEnd : ws, count }] : [])],
    }), `${l.farm} ${md(ws)}주 ${count}두`).catch(() => {});

  const colTotal = (f: (d: string) => boolean) => rows.reduce((s, { l }) => s + sumWhere(l, f), 0);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">출하 계획</h1>
        <p className="text-sm text-[var(--muted)]">
          오늘부터 7일은 일별, 이후 {WEEKS}주는 주별(일요일 시작)로 입력합니다. 잔여 = 출하예상두수 − 전체 계획. 지난 계획은 로트를 열어 ‘출하 완료’로 처리하세요.
        </p>
      </div>
      <div className="card p-0">
        <div className="scroll">
          <table className="tbl plan">
            <thead>
              <tr>
                <th className="sticky-col">농가 · 동</th>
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
                const past = sumWhere(l, (d) => d < now);
                const after = sumWhere(l, (d) => d >= later);
                return (
                  <tr key={l.id}>
                    <td className="sticky-col"><button className="link text-left font-medium" onClick={() => openLot(l.id)}>{lotLabel(l)}</button><div className="text-[12px] text-[var(--muted)]">재고 {n0(x.stock)} · {ymd(l.inDate)}</div></td>
                    <td className="r">{md(x.firstShip)}</td>
                    <td className="r num">{n0(x.expected)}</td>
                    <td className={`r num ${past ? 'warn' : 'text-[var(--muted)]'}`}>{past ? n0(past) : ''}</td>
                    {days.map((d) => (
                      <td key={d} className={`cell ${d === now ? 'today' : ''}`}>
                        <CommitInput type="number" value={sumWhere(l, (p) => p === d) || ''} onCommit={(v) => setDay(l, d, Number(v) || 0)} aria-label={`${lotLabel(l)} ${md(d)}`} />
                      </td>
                    ))}
                    {weeks.map((w) => (
                      <td key={w} className="cell wkcol">
                        <CommitInput type="number" value={sumWhere(l, (p) => inWeek(p, w)) || ''} onCommit={(v) => setWeekCell(l, w, Number(v) || 0)} aria-label={`${lotLabel(l)} ${md(w)}주`} />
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
                <td className="sticky-col">합계</td><td />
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
