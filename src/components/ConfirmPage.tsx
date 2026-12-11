import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { derive, n0, newId } from '../lib/calc';
import { addDays, md, today, weekStart } from '../lib/date';
import { DAYS, weekName, weekRange } from '../lib/week';
import { SHIP_VENDORS } from '../types';
import type { MoveRow, ShipRow, ShipWeek } from '../types';
import { Card, CommitInput, ConfirmButton } from './ui';

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^\d.-]/g, '')) || 0);
const sumOf = (xs: { plan: number | null; conf: number | null }[], k: 'plan' | 'conf') => xs.reduce((s, x) => s + (x[k] || 0), 0);

/** 출하계획 업무: 경기북부 주간 물류계획 (인천 출하 + 분양) 계획 → 확정 */
export function ConfirmPage() {
  const { weeks, patchWeek, lots, params, loaded, user } = useStore();
  const [sun, setSun] = useState(() => addDays(weekStart(today()), 7)); // 기본: 차주
  const w = weeks[sun];
  const wk = useMemo(() => w ?? ({ week: sun, rows: [], moves: [], raw: null, request: null, confirmed: null, done: false, doneBy: '', doneAt: '', memo: '', updatedAt: '', updatedBy: '' } as ShipWeek), [w, sun]);
  const name = weekName(sun);
  const days = Array.from({ length: 7 }, (_, i) => addDays(sun, i));
  const thisSun = weekStart(today());

  const save = (fn: (w: ShipWeek) => Partial<ShipWeek>, msg?: string) => patchWeek(sun, fn, msg).catch(() => {});
  const setRow = (id: string, p: Partial<ShipRow>) => save((c) => ({ rows: c.rows.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const addRow = (date: string) => save((c) => ({ rows: [...c.rows, { id: newId('r'), date, farm: '', plan: null, conf: null, dest: '인천', vendor: '농가축산', note: '' }] }));
  const delRow = (id: string) => save((c) => ({ rows: c.rows.filter((r) => r.id !== id) }), '줄을 지웠습니다.');
  const setMove = (id: string, p: Partial<MoveRow>) => save((c) => ({ moves: c.moves.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const addMove = (date: string) => save((c) => ({ moves: [...c.moves, { id: newId('m'), date, source: '', plan: null, conf: null, farm: '', barn: '', note: '' }] }));
  const delMove = (id: string) => save((c) => ({ moves: c.moves.filter((r) => r.id !== id) }), '줄을 지웠습니다.');

  // 사육현황의 자동 출하 예정 중 이번 주 것 → 1차(상차 두수) 단위로 나눈 줄
  const suggested = useMemo(() => {
    const truck = params.truckSize || 60;
    const out: Omit<ShipRow, 'id'>[] = [];
    for (const l of lots) {
      const x = derive(l, params, today());
      const auto = x.plans.filter((p) => p.auto);
      const lastSlot = auto.reduce((m, p) => Math.max(m, p.slot || 0), 0);
      for (const p of auto.filter((q) => q.date >= sun && q.date <= addDays(sun, 6))) {
        const loads = Math.max(1, Math.round(p.count / truck));
        let left = p.count;
        for (let i = 0; i < loads; i++) {
          const c = i === loads - 1 ? left : Math.min(truck, left);
          left -= c;
          out.push({ date: p.date, farm: l.farm, plan: c, conf: null, dest: '인천', vendor: '농가축산', note: p.slot === lastSlot ? '막탕' : '' });
        }
      }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.farm.localeCompare(b.farm));
  }, [lots, params, sun]);
  const importAuto = () =>
    save((c) => {
      const has = new Set(c.rows.map((r) => `${r.date}|${r.farm}`));
      const add = suggested.filter((r) => !has.has(`${r.date}|${r.farm}`)).map((r) => ({ ...r, id: newId('r') }));
      return { rows: [...c.rows, ...add] };
    }, '사육현황 출하 예정을 계획에 넣었습니다.');
  const confirmAll = () =>
    save((c) => ({
      rows: c.rows.map((r) => (r.conf == null ? { ...r, conf: r.plan } : r)),
      moves: c.moves.map((r) => (r.conf == null ? { ...r, conf: r.plan } : r)),
    }), '빈 확정 칸에 계획 두수를 넣었습니다.');
  const toggleDone = () =>
    save((c) => (c.done ? { done: false, doneBy: '', doneAt: '' } : { done: true, doneBy: user || '미입력', doneAt: new Date().toISOString() }),
      wk.done ? '확정 완료를 풀었습니다.' : `${name.label} 출하계획을 확정했습니다.`);

  const farms = useMemo(() => [...new Set([...lots.map((l) => l.farm), ...Object.values(weeks).flatMap((x) => x.rows.map((r) => r.farm))].filter(Boolean))].sort(), [lots, weeks]);
  const sources = useMemo(() => [...new Set(Object.values(weeks).flatMap((x) => x.moves.map((r) => r.source)).filter(Boolean))].sort(), [weeks]);

  if (!loaded) return <p className="py-20 text-center text-[var(--muted)]">데이터를 불러오는 중…</p>;

  const planT = sumOf(wk.rows, 'plan');
  const confT = sumOf(wk.rows, 'conf');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">주간 물류계획 · 경기북부</h1>
          <p className="text-sm text-[var(--muted)]">인천 출하(농가축산·비앤피·에이스푸드림)와 분양을 요일별로 계획하고 확정합니다. 칸에 입력하면 바로 저장되고 모두에게 공유됩니다.</p>
        </div>
        <div className="weeknav">
          <button className="btn btn-line btn-sm" onClick={() => setSun(addDays(sun, -7))} aria-label="이전 주">◀</button>
          <div className="text-center">
            <div className="text-[17px] font-bold">{name.label}{sun === thisSun ? ' (이번 주)' : sun === addDays(thisSun, 7) ? ' (차주)' : ''}</div>
            <div className="text-[12px] text-[var(--muted)]">{weekRange(sun)}</div>
          </div>
          <button className="btn btn-line btn-sm" onClick={() => setSun(addDays(sun, 7))} aria-label="다음 주">▶</button>
          {sun !== addDays(thisSun, 7) && <button className="link text-[13px]" onClick={() => setSun(addDays(thisSun, 7))}>차주로</button>}
        </div>
      </div>

      <div className={`confirmbar ${wk.done ? 'done' : ''}`}>
        <span className="font-bold">{wk.done ? '확정 완료' : '계획 중'}</span>
        {wk.done && <span className="text-[13px]">{wk.doneBy} · {new Date(wk.doneAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>}
        <span className="text-[13px] opacity-80">계획 {n0(planT)}두 · 확정 {n0(confT)}두{wk.moves.length ? ` · 분양 ${n0(sumOf(wk.moves, 'conf') || sumOf(wk.moves, 'plan'))}두` : ''}</span>
        <span className="ml-auto flex flex-wrap gap-2">
          <button className="btn btn-line btn-sm" onClick={importAuto} disabled={!suggested.length} title="사육현황 → 출하 예정(자동 계산)에서 이번 주 몫을 1차 단위로 넣습니다. 이미 있는 농가·날짜는 건너뜁니다.">
            출하 예정 불러오기{suggested.length ? ` (${n0(suggested.reduce((s, r) => s + (r.plan || 0), 0))}두)` : ''}
          </button>
          <button className="btn btn-line btn-sm" onClick={confirmAll} disabled={!wk.rows.length && !wk.moves.length}>계획대로 확정</button>
          <button className={`btn btn-sm ${wk.done ? 'btn-line' : 'btn-dark'}`} onClick={toggleDone}>{wk.done ? '확정 풀기' : '주간 확정 완료'}</button>
        </span>
      </div>

      <div className="confirm-grid">
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={`인천 출하 — 출하계 계획 ${n0(planT)} · 확정 ${n0(confT)}`} right={<span className="text-[13px] text-[var(--muted)]">확정이 비어 있으면 아직 미확정</span>}>
            <table className="tbl fit wplan">
              <thead>
                <tr>
                  <th className="w-day">일자</th><th>농가</th><th className="w-n">계획</th><th className="w-n">확정</th><th className="w-dest">출하처</th><th className="w-ven">업체</th><th>참고</th><th className="w-x" />
                </tr>
              </thead>
              {days.map((d, i) => {
                const rs = wk.rows.filter((r) => r.date === d);
                return (
                  <tbody key={d} className={i === 0 || i === 6 ? 'weekend' : ''}>
                    {rs.map((r, j) => (
                      <tr key={r.id} className={r.conf != null && r.plan != null && r.conf !== r.plan ? 'diff' : ''}>
                        {j === 0 && <DayCell d={d} i={i} span={rs.length + 1} />}
                        <td className="cell"><CommitInput value={r.farm} list="farm-list" onCommit={(v) => setRow(r.id, { farm: v.trim() })} aria-label="농가" /></td>
                        <td className="cell"><CommitInput type="number" value={r.plan ?? ''} onCommit={(v) => setRow(r.id, { plan: num(v) })} aria-label="계획 두수" /></td>
                        <td className={`cell conf ${r.conf != null ? 'set' : ''}`}><CommitInput type="number" value={r.conf ?? ''} placeholder={r.plan != null ? String(r.plan) : ''} onCommit={(v) => setRow(r.id, { conf: num(v) })} aria-label="확정 두수" /></td>
                        <td className="cell"><CommitInput value={r.dest} onCommit={(v) => setRow(r.id, { dest: v.trim() })} aria-label="출하처" /></td>
                        <td className="cell">
                          <select className="inp" value={r.vendor} onChange={(e) => setRow(r.id, { vendor: e.target.value })} aria-label="업체">
                            {[...new Set([...SHIP_VENDORS, r.vendor])].filter(Boolean).map((v) => <option key={v}>{v}</option>)}
                          </select>
                        </td>
                        <td className="cell"><CommitInput value={r.note} onCommit={(v) => setRow(r.id, { note: v })} className={r.note.includes('막탕') ? 'note-hot' : ''} aria-label="참고" /></td>
                        <td><ConfirmButton className="btn-xs" armedLabel="삭제?" onConfirm={() => delRow(r.id)}>×</ConfirmButton></td>
                      </tr>
                    ))}
                    <tr className="addline">
                      {!rs.length && <DayCell d={d} i={i} span={1} />}
                      <td colSpan={7} className="text-left">
                        <button className="link text-[13px]" onClick={() => addRow(d)}>+ 줄 추가</button>
                        {rs.length > 0 && <span className="daysum">합계 계획 {n0(sumOf(rs, 'plan'))} · 확정 {n0(sumOf(rs, 'conf'))}</span>}
                      </td>
                    </tr>
                  </tbody>
                );
              })}
              <tfoot>
                <tr><td colSpan={2}>출하계</td><td className="num">{n0(planT)}</td><td className="num">{n0(confT)}</td><td colSpan={4} /></tr>
              </tfoot>
            </table>
            <datalist id="farm-list">{farms.map((f) => <option key={f} value={f} />)}</datalist>
          </Card>

          <Card title={`분양 — 계획 ${n0(sumOf(wk.moves, 'plan'))} · 확정 ${n0(sumOf(wk.moves, 'conf'))}`} right={<span className="text-[13px] text-[var(--muted)]">자돈농장 → 비육농장</span>}>
            <table className="tbl fit wplan">
              <thead>
                <tr><th className="w-day">일자</th><th>자돈농장</th><th className="w-n">계획</th><th className="w-n">확정</th><th>비육농장</th><th className="w-ven">동(기타)</th><th>참고</th><th className="w-x" /></tr>
              </thead>
              {days.map((d, i) => {
                const rs = wk.moves.filter((r) => r.date === d);
                return (
                  <tbody key={d} className={i === 0 || i === 6 ? 'weekend' : ''}>
                    {rs.map((r, j) => (
                      <tr key={r.id} className={r.conf != null && r.plan != null && r.conf !== r.plan ? 'diff' : ''}>
                        {j === 0 && <DayCell d={d} i={i} span={rs.length + 1} />}
                        <td className="cell"><CommitInput value={r.source} list="source-list" onCommit={(v) => setMove(r.id, { source: v.trim() })} aria-label="자돈농장" /></td>
                        <td className="cell"><CommitInput type="number" value={r.plan ?? ''} onCommit={(v) => setMove(r.id, { plan: num(v) })} aria-label="계획 두수" /></td>
                        <td className={`cell conf ${r.conf != null ? 'set' : ''}`}><CommitInput type="number" value={r.conf ?? ''} placeholder={r.plan != null ? String(r.plan) : ''} onCommit={(v) => setMove(r.id, { conf: num(v) })} aria-label="확정 두수" /></td>
                        <td className="cell"><CommitInput value={r.farm} list="farm-list" onCommit={(v) => setMove(r.id, { farm: v.trim() })} aria-label="비육농장" /></td>
                        <td className="cell"><CommitInput value={r.barn} onCommit={(v) => setMove(r.id, { barn: v.trim() })} aria-label="동" /></td>
                        <td className="cell"><CommitInput value={r.note} onCommit={(v) => setMove(r.id, { note: v })} aria-label="참고" /></td>
                        <td><ConfirmButton className="btn-xs" armedLabel="삭제?" onConfirm={() => delMove(r.id)}>×</ConfirmButton></td>
                      </tr>
                    ))}
                    <tr className="addline">
                      {!rs.length && <DayCell d={d} i={i} span={1} />}
                      <td colSpan={7} className="text-left">
                        <button className="link text-[13px]" onClick={() => addMove(d)}>+ 줄 추가</button>
                        {rs.length > 0 && <span className="daysum">합계 계획 {n0(sumOf(rs, 'plan'))} · 확정 {n0(sumOf(rs, 'conf'))}</span>}
                      </td>
                    </tr>
                  </tbody>
                );
              })}
            </table>
            <datalist id="source-list">{sources.map((f) => <option key={f} value={f} />)}</datalist>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <TeamSummary wk={wk} save={save} label={name.label} confT={confT} />
          <FarmSummary rows={wk.rows} truck={params.truckSize || 60} />
          <MonthSummary weeks={weeks} sun={sun} />
        </div>
      </div>
    </div>
  );
}

function DayCell({ d, i, span }: { d: string; i: number; span: number }) {
  return (
    <td rowSpan={span} className="daycell">
      <b>{DAYS[i]}</b>
      <div className="text-[12px] text-[var(--muted)]">{md(d)}</div>
    </td>
  );
}

/** 1팀 경기북부(외): 원료돈 · 요청 · 확정 (엑셀 오른쪽 요약표) */
function TeamSummary({ wk, save, label, confT }: { wk: ShipWeek; save: (fn: (w: ShipWeek) => Partial<ShipWeek>, msg?: string) => void; label: string; confT: number }) {
  const conf = wk.confirmed ?? null;
  const diff = (a: number | null, b: number | null) => (a == null || b == null ? '' : a - b);
  const cell = (k: 'raw' | 'request' | 'confirmed', ph = '') => (
    <td className="cell"><CommitInput type="number" value={wk[k] ?? ''} placeholder={ph} onCommit={(v) => save(() => ({ [k]: num(v) }))} aria-label={k} /></td>
  );
  const show = (v: number | '') => (v === '' ? '' : <span className={v < 0 ? 'neg' : ''}>{v < 0 ? `(${n0(-v)})` : n0(v)}</span>);
  return (
    <Card title={`1팀 경기북부(외) · ${label}`}>
      <table className="tbl fit teamsum">
        <thead><tr><th>원료돈</th><th>요청</th><th>확정</th><th>요청대비</th><th>원료돈대비</th></tr></thead>
        <tbody>
          <tr>
            {cell('raw')}{cell('request')}{cell('confirmed', confT ? String(confT) : '')}
            <td className="num">{show(diff(conf, wk.request))}</td>
            <td className="num">{show(diff(conf, wk.raw))}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-[12px] text-[var(--muted)]">원료돈·요청·확정은 직접 입력합니다. 확정 칸이 비어 있으면 인천 출하 확정 합계({n0(confT)}두)가 흐리게 보입니다. 괄호는 모자람.</p>
    </Card>
  );
}

/** 농가별 계획 · 확정 · 차이 · 차수 */
function FarmSummary({ rows, truck }: { rows: ShipRow[]; truck: number }) {
  const by = new Map<string, { plan: number; conf: number; pl: number; cl: number }>();
  for (const r of rows) {
    if (!r.farm) continue;
    const a = by.get(r.farm) ?? { plan: 0, conf: 0, pl: 0, cl: 0 };
    a.plan += r.plan || 0;
    a.conf += r.conf || 0;
    if (r.plan) a.pl += Math.max(1, Math.round(r.plan / truck));
    if (r.conf) a.cl += Math.max(1, Math.round(r.conf / truck));
    by.set(r.farm, a);
  }
  const list = [...by.entries()].sort((a, b) => b[1].plan - a[1].plan);
  return (
    <Card title="농가별 계획 · 확정">
      {list.length ? (
        <table className="tbl fit teamsum">
          <thead><tr><th>농가</th><th>계획</th><th>확정</th><th>차이</th><th>차수<br />계획/확정</th></tr></thead>
          <tbody>
            {list.map(([f, a]) => (
              <tr key={f}>
                <td className="font-medium">{f}</td>
                <td className="num">{n0(a.plan)}</td>
                <td className="num">{n0(a.conf)}</td>
                <td className={`num ${a.conf - a.plan < 0 ? 'neg' : ''}`}>{a.conf ? n0(a.conf - a.plan) : ''}</td>
                <td className="num">{a.pl} / {a.cl}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>합계</td>
              <td className="num">{n0(list.reduce((s, [, a]) => s + a.plan, 0))}</td>
              <td className="num">{n0(list.reduce((s, [, a]) => s + a.conf, 0))}</td>
              <td className="num">{n0(list.reduce((s, [, a]) => s + (a.conf ? a.conf - a.plan : 0), 0))}</td>
              <td className="num">{list.reduce((s, [, a]) => s + a.pl, 0)} / {list.reduce((s, [, a]) => s + a.cl, 0)}</td>
            </tr>
          </tfoot>
        </table>
      ) : <p className="text-sm text-[var(--muted)]">아직 계획이 없습니다.</p>}
    </Card>
  );
}

/** 월 종합: 같은 달(일요일 기준) 주차별 원료돈 · 요청 · 확정 + 인천 출하 · 분양 */
function MonthSummary({ weeks, sun }: { weeks: Record<string, ShipWeek>; sun: string }) {
  const { ym, month } = weekName(sun);
  const list = Object.values(weeks).filter((w) => w.week.slice(0, 7) === ym).sort((a, b) => a.week.localeCompare(b.week));
  const t = list.reduce(
    (a, w) => ({ raw: a.raw + (w.raw || 0), req: a.req + (w.request || 0), conf: a.conf + (w.confirmed || 0), ship: a.ship + sumOf(w.rows, 'conf'), move: a.move + sumOf(w.moves, 'conf') }),
    { raw: 0, req: 0, conf: 0, ship: 0, move: 0 },
  );
  return (
    <Card title={`${month}월 종합`}>
      {list.length ? (
        <table className="tbl fit teamsum">
          <thead><tr><th>주차</th><th>원료돈</th><th>요청</th><th>확정</th><th>원료돈<br />대비</th><th>인천<br />확정</th><th>분양<br />확정</th></tr></thead>
          <tbody>
            {list.map((w) => (
              <tr key={w.week} className={w.week === sun ? 'cur' : ''}>
                <td>{weekName(w.week).n}주{w.done ? ' ✓' : ''}</td>
                <td className="num">{w.raw != null ? n0(w.raw) : ''}</td>
                <td className="num">{w.request != null ? n0(w.request) : ''}</td>
                <td className="num">{w.confirmed != null ? n0(w.confirmed) : ''}</td>
                <td className="num">{w.raw != null && w.confirmed != null ? n0(w.confirmed - w.raw) : ''}</td>
                <td className="num">{n0(sumOf(w.rows, 'conf'))}</td>
                <td className="num">{n0(sumOf(w.moves, 'conf'))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>누계</td><td className="num">{n0(t.raw)}</td><td className="num">{n0(t.req)}</td><td className="num">{n0(t.conf)}</td>
              <td className="num">{n0(t.conf - t.raw)}</td><td className="num">{n0(t.ship)}</td><td className="num">{n0(t.move)}</td>
            </tr>
          </tfoot>
        </table>
      ) : <p className="text-sm text-[var(--muted)]">이 달에 입력한 주가 없습니다.</p>}
    </Card>
  );
}
