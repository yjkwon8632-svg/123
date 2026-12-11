import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { derive, n0, newId } from '../lib/calc';
import { addDays, today, weekStart } from '../lib/date';
import { weekName, weekRange } from '../lib/week';
import type { MoveRow, ShipRow, ShipWeek } from '../types';
import { Card, CommitInput } from './ui';
import { DriverSheet } from './DriverSheet';
import { WeekSheet } from './WeekSheet';

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^\d.-]/g, '')) || 0);
const sumOf = (xs: { plan: number | null }[]) => xs.reduce((s, x) => s + (x.plan || 0), 0);

/** 출하계획 업무: 경기북부 주간 물류계획 (인천 출하 + 분양) */
export function ConfirmPage() {
  const { weeks, patchWeek, lots, params, loaded, user } = useStore();
  const [sun, setSun] = useState(() => addDays(weekStart(today()), 7)); // 기본: 차주
  const [driver, setDriver] = useState(false);
  const w = weeks[sun];
  const wk = useMemo(() => w ?? ({ week: sun, rows: [], moves: [], raw: null, request: null, confirmed: null, done: false, doneBy: '', doneAt: '', memo: '', updatedAt: '', updatedBy: '' } as ShipWeek), [w, sun]);
  const name = weekName(sun);
  const days = Array.from({ length: 7 }, (_, i) => addDays(sun, i));
  const thisSun = weekStart(today());

  const save = (fn: (w: ShipWeek) => Partial<ShipWeek>, msg?: string) => patchWeek(sun, fn, msg).catch(() => {});
  const setRow = (id: string, p: Partial<ShipRow>) => save((c) => ({ rows: c.rows.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const addRow = (date: string, p: Partial<ShipRow> = {}) => save((c) => ({ rows: [...c.rows, { id: newId('r'), date, farm: '', plan: null, conf: null, dest: '인천', vendor: '농가축산', note: '', ...p }] }));
  const delRow = (id: string) => save((c) => ({ rows: c.rows.filter((r) => r.id !== id) }), '줄을 지웠습니다.');
  const setMove = (id: string, p: Partial<MoveRow>) => save((c) => ({ moves: c.moves.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const addMove = (date: string, p: Partial<MoveRow> = {}) => save((c) => ({ moves: [...c.moves, { id: newId('m'), date, source: '', plan: null, conf: null, farm: '', barn: '', note: '', ...p }] }));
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
  const toggleDone = () =>
    save((c) => (c.done ? { done: false, doneBy: '', doneAt: '' } : { done: true, doneBy: user || '미입력', doneAt: new Date().toISOString() }),
      wk.done ? '확정 완료를 풀었습니다.' : `${name.label} 출하계획을 확정했습니다.`);

  const farms = useMemo(() => [...new Set([...lots.map((l) => l.farm), ...Object.values(weeks).flatMap((x) => x.rows.map((r) => r.farm))].filter(Boolean))].sort(), [lots, weeks]);
  const sources = useMemo(() => [...new Set(Object.values(weeks).flatMap((x) => x.moves.map((r) => r.source)).filter(Boolean))].sort(), [weeks]);

  if (!loaded) return <p className="py-20 text-center text-[var(--muted)]">데이터를 불러오는 중…</p>;

  const planT = sumOf(wk.rows);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">주간 물류계획 · 경기북부</h1>
          <p className="text-sm text-[var(--muted)]">인천 출하(농가축산·비앤피·에이스푸드림)와 분양을 요일별로 적습니다. 칸에 입력하면 바로 저장되고 모두에게 공유됩니다.</p>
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
        <span className="text-[13px] opacity-80">출하 {n0(planT)}두 · {wk.rows.filter((r) => r.plan).length}차{wk.moves.length ? ` · 분양 ${n0(sumOf(wk.moves))}두` : ''}</span>
        <span className="ml-auto flex flex-wrap gap-2">
          <button className="btn btn-line btn-sm" onClick={importAuto} disabled={!suggested.length} title="사육현황 → 출하 예정(자동 계산)에서 이번 주 몫을 1차 단위로 넣습니다. 이미 있는 농가·날짜는 건너뜁니다.">
            출하 예정 불러오기{suggested.length ? ` (${n0(suggested.reduce((s, r) => s + (r.plan || 0), 0))}두)` : ''}
          </button>
          <button className="btn btn-dark btn-sm" onClick={() => setDriver(true)} disabled={!wk.rows.length}>기사님용 보기</button>
          <button className="btn btn-line btn-sm" onClick={toggleDone}>{wk.done ? '확정 풀기' : '주간 확정 완료'}</button>
        </span>
      </div>

      <WeekSheet days={days} rows={wk.rows} moves={wk.moves} truck={params.truckSize || 60}
        setRow={setRow} addRow={addRow} delRow={delRow} setMove={setMove} addMove={addMove} delMove={delMove} />
      <datalist id="farm-list">{farms.map((f) => <option key={f} value={f} />)}</datalist>
      <datalist id="source-list">{sources.map((f) => <option key={f} value={f} />)}</datalist>

      <div className="confirm-side">
          <TeamSummary wk={wk} save={save} label={name.label} confT={planT} />
          <FarmSummary rows={wk.rows} truck={params.truckSize || 60} />
          <MonthSummary weeks={weeks} sun={sun} />
      </div>
      {driver && <DriverSheet wk={wk} label={name.label} onClose={() => setDriver(false)} />}
    </div>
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
      <p className="mt-2 text-[12px] text-[var(--muted)]">원료돈·요청·확정은 직접 입력합니다. 확정 칸이 비어 있으면 인천 출하 합계({n0(confT)}두)가 흐리게 보입니다. 괄호는 모자람.</p>
    </Card>
  );
}

/** 농가별 두수 · 차수 */
function FarmSummary({ rows, truck }: { rows: ShipRow[]; truck: number }) {
  const by = new Map<string, { n: number; loads: number }>();
  for (const r of rows) {
    if (!r.farm || !r.plan) continue;
    const a = by.get(r.farm) ?? { n: 0, loads: 0 };
    a.n += r.plan;
    a.loads += Math.max(1, Math.round(r.plan / truck));
    by.set(r.farm, a);
  }
  const list = [...by.entries()].sort((a, b) => b[1].n - a[1].n);
  return (
    <Card title="농가별 두수">
      {list.length ? (
        <table className="tbl fit teamsum">
          <thead><tr><th>농가</th><th>두수</th><th>차수</th></tr></thead>
          <tbody>
            {list.map(([f, a]) => (
              <tr key={f}><td className="font-medium">{f}</td><td className="num">{n0(a.n)}</td><td className="num">{a.loads}</td></tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td>합계</td><td className="num">{n0(list.reduce((s, [, a]) => s + a.n, 0))}</td><td className="num">{list.reduce((s, [, a]) => s + a.loads, 0)}</td></tr>
          </tfoot>
        </table>
      ) : <p className="text-sm text-[var(--muted)]">아직 출하가 없습니다.</p>}
    </Card>
  );
}

/** 월 종합: 같은 달(일요일 기준) 주차별 원료돈 · 요청 · 확정 + 인천 출하 · 분양 */
function MonthSummary({ weeks, sun }: { weeks: Record<string, ShipWeek>; sun: string }) {
  const { ym, month } = weekName(sun);
  const list = Object.values(weeks).filter((w) => w.week.slice(0, 7) === ym).sort((a, b) => a.week.localeCompare(b.week));
  const t = list.reduce(
    (a, w) => ({ raw: a.raw + (w.raw || 0), req: a.req + (w.request || 0), conf: a.conf + (w.confirmed || 0), ship: a.ship + sumOf(w.rows), move: a.move + sumOf(w.moves) }),
    { raw: 0, req: 0, conf: 0, ship: 0, move: 0 },
  );
  return (
    <Card title={`${month}월 종합`}>
      {list.length ? (
        <table className="tbl fit teamsum">
          <thead><tr><th>주차</th><th>원료돈</th><th>요청</th><th>확정</th><th>원료돈<br />대비</th><th>인천<br />출하</th><th>분양</th></tr></thead>
          <tbody>
            {list.map((w) => (
              <tr key={w.week} className={w.week === sun ? 'cur' : ''}>
                <td>{weekName(w.week).n}주{w.done ? ' ✓' : ''}</td>
                <td className="num">{w.raw != null ? n0(w.raw) : ''}</td>
                <td className="num">{w.request != null ? n0(w.request) : ''}</td>
                <td className="num">{w.confirmed != null ? n0(w.confirmed) : ''}</td>
                <td className="num">{w.raw != null && w.confirmed != null ? n0(w.confirmed - w.raw) : ''}</td>
                <td className="num">{n0(sumOf(w.rows))}</td>
                <td className="num">{n0(sumOf(w.moves))}</td>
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
