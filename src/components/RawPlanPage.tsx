import { Fragment, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { n0 } from '../lib/calc';
import { md, today } from '../lib/date';
import { addMonths, planWeeks } from '../lib/week';
import { calcRaw, planMonths } from '../lib/rawplan';
import { Card, CommitInput, ConfirmButton } from './ui';

type Mode = 'cmp' | 'mine' | 'calc';
const MODES: { id: Mode; label: string }[] = [
  { id: 'cmp', label: '비교' },
  { id: 'calc', label: '클로드 계산' },
  { id: 'mine', label: '내 계획 입력' },
];
const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^\d.-]/g, '')) || 0);
const blank = (n: number) => (n ? n0(n) : '');

/** 원료돈계획 업무: 경기북부 농가별 주간 원료돈 수급계획 (이번 달 + 두 달) */
export function RawPlanPage() {
  const { lots, params, loaded, raws, setRawCell, fillRaw, submitRaw } = useStore();
  const now = today();
  const [start, setStart] = useState(now.slice(0, 7));
  const [mode, setMode] = useState<Mode>('cmp');
  const months = useMemo(() => planMonths(start, 3), [start]);
  const calc = useMemo(() => calcRaw(lots, params, now), [lots, params, now]);

  const mine = (farm: string, ym: string, sun: string) => raws[ym]?.cells[farm]?.[sun] ?? null;
  const cv = (farm: string, key: string) => calc.cells.get(farm)?.get(key) ?? 0;

  // 농가: 사육현황 순서 + 내 계획에만 있는 농가
  const farms = useMemo(() => {
    const list = [...calc.order];
    for (const m of months) for (const f of Object.keys(raws[m.ym]?.cells ?? {})) if (!list.includes(f)) list.push(f);
    // 석 달 동안 숫자가 하나도 없는 농가는 뺌
    return list.filter((f) => months.some((m) => m.cols.some((c) => cv(f, c.key) || mine(f, m.ym, c.sun))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calc, raws, months]);

  if (!loaded) return <p className="py-20 text-center text-[var(--muted)]">데이터를 불러오는 중…</p>;

  const sumCalc = (f: (farm: string) => number) => farms.reduce((s, x) => s + f(x), 0);
  /** 그 달 클로드 계산: farm → sun → 두수 */
  const calcOf = (m: (typeof months)[number]) => {
    const out: Record<string, Record<string, number>> = {};
    for (const f of calc.order) for (const c of m.cols) { const v = cv(f, c.key); if (v) (out[f] ??= {})[c.sun] = v; }
    return out;
  };
  const thisSun = (() => { const d = new Date(now + 'T00:00:00'); d.setDate(d.getDate() - d.getDay()); return d.toISOString().slice(0, 10); })();

  const Cell = ({ c, m }: { c: number; m: number | null }) => {
    if (mode === 'calc') return <>{blank(c)}</>;
    if (mode === 'mine') return <>{m == null ? '' : n0(m)}</>;
    const d = c - (m ?? 0);
    return (
      <div className="rp-cmp">
        <span className="rp-c">{blank(c)}</span>
        <span className={`rp-m ${d ? (d > 0 ? 'up' : 'down') : ''}`}>{m == null ? (c ? '·' : '') : n0(m)}</span>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">원료돈 수급계획 · 경기북부</h1>
          <p className="text-sm text-[var(--muted)]">사육현황(출하 실적 + 자동 출하 예정)으로 농가별 주간 원료돈을 계산하고, 직접 세운 계획과 비교합니다.</p>
        </div>
        <div className="weeknav">
          <button className="btn btn-line btn-sm" onClick={() => setStart(addMonths(start, -1))} aria-label="이전 달">◀</button>
          <div className="text-center text-[17px] font-bold">{months.map((m) => `${m.month}월`).join(' · ')}</div>
          <button className="btn btn-line btn-sm" onClick={() => setStart(addMonths(start, 1))} aria-label="다음 달">▶</button>
        </div>
      </div>

      <DueBanner now={now} thisSun={thisSun} submitted={(ym) => !!raws[ym]?.submitted} />
      <Card
        title="농가별 주간 원료돈"
        right={
          <span className="flex flex-wrap gap-1" role="tablist">
            {MODES.map((x) => (
              <button key={x.id} role="tab" aria-selected={mode === x.id} className={`btn btn-sm ${mode === x.id ? 'btn-dark' : 'btn-line'}`} onClick={() => setMode(x.id)}>{x.label}</button>
            ))}
          </span>
        }
      >
        <div className="rp-months">
          {months.map((m) => {
            const r = raws[m.ym];
            return (
              <div key={m.ym} className={`rp-mbox ${r?.submitted ? 'done' : ''}`}>
                <b>{m.month}월</b>
                {r?.submitted ? (
                  <span className="text-[13px]">🔒 제출 완료 · {new Date(r.submittedAt!).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })} {r.submittedBy}</span>
                ) : (
                  <>
                    <span className="text-[13px] text-[var(--muted)]">제출 전</span>
                    <button className="btn btn-line btn-xs" onClick={() => fillRaw(m.ym, calcOf(m)).catch(() => {})} title="내 계획이 비어 있는 칸만 클로드 계산으로 채웁니다">빈 칸 채우기</button>
                    <ConfirmButton className="btn-xs btn-line" armedLabel="제출하면 못 고칩니다. 한 번 더" onConfirm={() => submitRaw(m.ym, calcOf(m)).catch(() => {})}>제출(확정)</ConfirmButton>
                  </>
                )}
              </div>
            );
          })}
        </div>
        {mode === 'cmp' && (
          <p className="mb-2 text-[12.5px] text-[var(--muted)]">
            칸마다 <b className="text-[var(--ink)]">위 = 클로드 계산</b>, <b>아래 = 내 계획</b>. 아래 숫자가 <span className="rp-legend up">빨강</span>이면 클로드가 더 많고, <span className="rp-legend down">파랑</span>이면 내 계획이 더 많습니다.
          </p>
        )}
        <div className="rp-wrap">
          <table className={`tbl rawplan mode-${mode}`}>
            <thead>
              <tr>
                <th rowSpan={2} className="rp-farm">농가</th>
                <th rowSpan={2} className="rp-stock">현재고</th>
                {months.map((m) => <th key={m.ym} colSpan={m.cols.length + 1} className="rp-month">{m.month}월</th>)}
              </tr>
              <tr>
                {months.map((m) => (
                  <Fragment key={m.ym}>
                    {m.cols.map((c) => (
                      <th key={c.key} className={c.sun === thisSun ? 'rp-now' : c.sun < thisSun ? 'rp-past' : ''}>
                        {c.n}주{c.days !== 5 ? `(${c.days}일)` : ''}
                        <div className="rp-date">{md(c.sun < `${m.ym}-01` ? `${m.ym}-01` : c.sun)}</div>
                      </th>
                    ))}
                    <th className="rp-tot">합계</th>
                  </Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {farms.map((f) => (
                <tr key={f}>
                  <td className="rp-farm">{f}</td>
                  <td className="num rp-stock">{blank(calc.stock.get(f) || 0)}</td>
                  {months.map((m) => {
                    const ct = m.cols.reduce((s, c) => s + cv(f, c.key), 0);
                    const ms = m.cols.map((c) => mine(f, m.ym, c.sun));
                    const mt = ms.some((x) => x != null) ? ms.reduce<number>((s, x) => s + (x ?? 0), 0) : null;
                    return (
                      <Fragment key={m.ym}>
                        {m.cols.map((c, i) => (
                          <td key={c.key} className={`num ${c.sun < thisSun ? 'rp-past' : ''} ${mode === 'mine' ? 'cell' : ''}`}>
                            {mode === 'mine'
                              ? <CommitInput disabled={!!raws[m.ym]?.submitted} type="number" value={ms[i] ?? ''} placeholder={cv(f, c.key) ? String(cv(f, c.key)) : ''} onCommit={(v) => setRawCell(m.ym, f, c.sun, num(v)).catch(() => {})} aria-label={`${f} ${m.month}월 ${c.n}주`} />
                              : <Cell c={cv(f, c.key)} m={ms[i]} />}
                          </td>
                        ))}
                        <td className="num rp-tot"><Cell c={ct} m={mt} /></td>
                      </Fragment>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="rp-farm">합계</td>
                <td className="num rp-stock">{blank(sumCalc((f) => calc.stock.get(f) || 0))}</td>
                {months.map((m) => {
                  const col = (c: (typeof m.cols)[number]) => ({
                    c: sumCalc((f) => cv(f, c.key)),
                    m: farms.some((f) => mine(f, m.ym, c.sun) != null) ? sumCalc((f) => mine(f, m.ym, c.sun) ?? 0) : null,
                  });
                  const all = m.cols.map(col);
                  const tm = all.some((x) => x.m != null) ? all.reduce((s, x) => s + (x.m ?? 0), 0) : null;
                  return (
                    <Fragment key={m.ym}>
                      {all.map((x, i) => <td key={m.cols[i].key} className="num"><Cell c={x.c} m={x.m} /></td>)}
                      <td className="num rp-tot"><Cell c={all.reduce((s, x) => s + x.c, 0)} m={tm} /></td>
                    </Fragment>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
        <ul className="mt-3 list-disc pl-5 text-[12.5px] leading-relaxed text-[var(--muted)]">
          <li>클로드 계산: 오늘까지는 사육현황에 기록된 출하 실적, 내일부터는 사육현황 → 출하 예정(자동)입니다. 기준값(목표체중·일당증체·출하 비율)을 바꾸면 같이 바뀝니다.</li>
          <li>주는 일~토. 달이 걸친 주는 두 달에 모두 나오고, 날짜가 속한 달로 나눕니다. (n일) = 그 달 출하일 수(공휴일 제외).</li>
          <li>「내 계획 입력」에서 칸을 고치면 바로 저장됩니다. 흐린 숫자는 클로드 계산값입니다.</li>
          <li>매달 마지막 주에 다음 달 계획을 「제출(확정)」합니다. 제출한 달은 잠겨서 고칠 수 없고, 그때의 클로드 계산도 함께 남겨 나중에 실적과 비교합니다.</li>
        </ul>
      </Card>
    </div>
  );
}

/** 매달 마지막 주 = 다음 달 원료돈 계획 제출 주간 */
function DueBanner({ now, thisSun, submitted }: { now: string; thisSun: string; submitted: (ym: string) => boolean }) {
  const ym = now.slice(0, 7);
  const ws = planWeeks(ym);
  const last = ws[ws.length - 1].sun;
  const next = addMonths(ym, 1);
  const nm = Number(next.slice(5));
  if (submitted(next)) return <div className="rp-due ok">✓ {nm}월 원료돈 계획 제출 완료</div>;
  if (thisSun >= last) return <div className="rp-due hot">이번 주는 {nm}월 원료돈 계획 제출 주간입니다. 확인 후 「제출(확정)」을 눌러 주세요.</div>;
  return <div className="rp-due">다음 제출: {md(last)} 주({Number(ym.slice(5))}월 마지막 주)에 {nm}월 계획</div>;
}
