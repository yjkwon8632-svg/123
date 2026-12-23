import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { derive, n0, newId } from '../lib/calc';
import type { LotRec, Params } from '../types';
import { addDays, md, today, weekStart } from '../lib/date';
import { DAYS, isHoliday, weekName, weekRange } from '../lib/week';
import { SHIP_VENDORS, VENDOR_DEST } from '../types';
import type { MoveRow, ShipRow, ShipWeek } from '../types';
import { Card, CommitInput, ConfirmButton } from './ui';
import { DriverSheet } from './DriverSheet';
import { RawReport } from './RawReport';
import { saveFile } from '../lib/share';

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^\d.-]/g, '')) || 0);
const sumOf = (xs: { plan: number | null }[]) => xs.reduce((s, x) => s + (x.plan || 0), 0);

/** 출하계획 업무: 경기북부 주간 물류계획 (출하계획 + 분양) */
export function ConfirmPage() {
  const { weeks, patchWeek, lots, params, loaded, user } = useStore();
  const [sun, setSun] = useState(() => addDays(weekStart(today()), 7)); // 기본: 차주
  const [driver, setDriver] = useState(false);
  const w = weeks[sun];
  const wk = useMemo(() => w ?? ({ week: sun, rows: [], moves: [], raw: null, request: null, confirmed: null, done: false, doneBy: '', doneAt: '', memo: '', updatedAt: '', updatedBy: '' } as ShipWeek), [w, sun]);
  const name = weekName(sun);
  const days = Array.from({ length: 7 }, (_, i) => addDays(sun, i));
  const thisSun = weekStart(today());

  const locked = wk.done; // 주간 확정 완료된 주는 고칠 수 없음 (확정 풀기로 다시 열기)
  const save = (fn: (w: ShipWeek) => Partial<ShipWeek>, msg?: string) => {
    if (locked) return;
    patchWeek(sun, fn, msg).catch(() => {});
  };
  const setRow = (id: string, p: Partial<ShipRow>) => save((c) => ({ rows: c.rows.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const addRow = (date: string) => save((c) => ({ rows: [...c.rows, { id: newId('r'), date, farm: '', plan: null, conf: null, dest: '인천', vendor: '농가축산', note: '' }] }));
  const delRow = (id: string) => save((c) => ({ rows: c.rows.filter((r) => r.id !== id) }), '줄을 지웠습니다.');
  const setMove = (id: string, p: Partial<MoveRow>) => save((c) => ({ moves: c.moves.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const addMove = (date: string) => save((c) => ({ moves: [...c.moves, { id: newId('m'), date, source: '', plan: null, conf: null, farm: '', barn: '', note: '' }] }));
  const delMove = (id: string) => save((c) => ({ moves: c.moves.filter((r) => r.id !== id) }), '줄을 지웠습니다.');

  const toggleDone = () =>
    // 확정하면 출하 두수 합계를 원료돈 주간 보고의 경기북부(외) 확정 칸에 바로 넣음
    patchWeek(sun, (c) => (c.done ? { done: false, doneBy: '', doneAt: '' } : { done: true, doneBy: user || '미입력', doneAt: new Date().toISOString(), confirmed: c.rows.reduce((t, r) => t + (Number(r.conf ?? r.plan) || 0), 0) }),
      wk.done ? '확정을 풀었습니다. 다시 고칠 수 있습니다.' : `${name.label} 출하계획을 확정했습니다. 원료돈 주간 보고 확정 칸에도 넣었습니다. 확정을 풀기 전에는 고칠 수 없습니다.`).catch(() => {});

  const farms = useMemo(() => [...new Set([...lots.map((l) => l.farm), ...Object.values(weeks).flatMap((x) => x.rows.map((r) => r.farm))].filter(Boolean))].sort(), [lots, weeks]);
  const sources = useMemo(() => [...new Set(Object.values(weeks).flatMap((x) => x.moves.map((r) => r.source)).filter(Boolean))].sort(), [weeks]);

  if (!loaded) return <p className="py-20 text-center text-[var(--muted)]">데이터를 불러오는 중…</p>;

  const planT = sumOf(wk.rows);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">주간 물류계획 · 경기북부</h1>
          <p className="text-sm text-[var(--muted)]">출하(인천: 농가축산·비앤피·에이스푸드림, 포천: 이레팜)와 분양을 요일별로 적습니다. 칸에 입력하면 바로 저장되고 모두에게 공유됩니다.</p>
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
        <span className="font-bold">{wk.done ? '🔒 확정 완료 · 수정 잠김' : '계획 중'}</span>
        {wk.done && <span className="text-[13px]">{new Date(wk.doneAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>}
        <span className="text-[13px] opacity-80">출하 {n0(planT)}두 · {wk.rows.filter((r) => r.plan).length}차{wk.moves.length ? ` · 분양 ${n0(sumOf(wk.moves))}두` : ''}</span>
        <span className="ml-auto flex flex-wrap gap-2">
          <button className="btn btn-dark btn-sm" onClick={() => setDriver(true)} disabled={!wk.rows.length && !wk.moves.length}>기사님용 보기</button>
          {wk.done && <UploadExcelButton wk={wk} />}
          <button className={`btn btn-sm ${wk.done ? 'btn-line' : 'btn-dark'}`} onClick={toggleDone}>{wk.done ? '🔒 확정 풀기' : '주간 확정 완료'}</button>
        </span>
      </div>

      <div className="confirm-grid">
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={`${name.label} 출하계획 — 출하계 ${n0(planT)}두`} right={
            <span className="flex items-center gap-2">
              <span className="text-[13px] text-[var(--muted)]">막탕은 참고 칸에 적으면 빨갛게 보입니다</span>
              {!locked && wk.rows.length > 0 && <ConfirmButton className="btn-sm btn-line" armedLabel="출하 전부 지울까요? 한 번 더" onConfirm={() => save(() => ({ rows: [] }), '출하 계획을 초기화했습니다.')}>출하 초기화</ConfirmButton>}
            </span>
          }>
            <table className="tbl fit wplan">
              <thead>
                <tr>
                  <th className="w-day">일자</th><th>농가</th><th className="w-n">두수</th><th className="w-dest">출하처</th><th className="w-ven">업체</th><th>참고</th><th className="w-x" />
                </tr>
              </thead>
              {days.map((d, i) => {
                const rs = wk.rows.filter((r) => r.date === d);
                return (
                  <tbody key={d} className={i === 0 || i === 6 || isHoliday(d) ? 'weekend' : ''}>
                    {rs.map((r, j) => (
                      <tr key={r.id}>
                        {j === 0 && <DayCell d={d} i={i} span={rs.length + 1} />}
                        <td className="cell"><CommitInput value={r.farm} list="farm-list" onCommit={(v) => setRow(r.id, { farm: v.trim() })} aria-label="농가" disabled={locked} /></td>
                        <td className="cell"><CommitInput type="number" value={r.plan ?? ''} onCommit={(v) => setRow(r.id, { plan: num(v) })} aria-label="두수" disabled={locked} /></td>
                        <td className="cell"><CommitInput value={r.dest} onCommit={(v) => setRow(r.id, { dest: v.trim() })} aria-label="출하처" disabled={locked} /></td>
                        <td className="cell">
                          <select className="inp" value={r.vendor} onChange={(e) => { const v = e.target.value; setRow(r.id, VENDOR_DEST[v] && (!r.dest || r.dest === '인천') ? { vendor: v, dest: VENDOR_DEST[v] } : { vendor: v }); }} aria-label="업체" disabled={locked}>
                            {[...new Set([...SHIP_VENDORS, r.vendor])].filter(Boolean).map((v) => <option key={v}>{v}</option>)}
                          </select>
                        </td>
                        <td className="cell"><CommitInput value={r.note} onCommit={(v) => setRow(r.id, { note: v })} className={r.note.includes('막탕') ? 'note-hot' : ''} aria-label="참고" disabled={locked} /></td>
                        <td>{!locked && <ConfirmButton className="btn-xs" armedLabel="삭제?" onConfirm={() => delRow(r.id)}>×</ConfirmButton>}</td>
                      </tr>
                    ))}
                    <tr className="addline">
                      {!rs.length && <DayCell d={d} i={i} span={1} />}
                      <td colSpan={6} className="text-left">
                        {!locked && <button className="link text-[13px]" onClick={() => addRow(d)}>+ 줄 추가</button>}
                        {rs.length > 0 && <span className="daysum">합계 {n0(sumOf(rs))}두</span>}
                      </td>
                    </tr>
                  </tbody>
                );
              })}
              <tfoot>
                <tr><td colSpan={2}>출하계</td><td className="num">{n0(planT)}</td><td colSpan={4} /></tr>
              </tfoot>
            </table>
            <datalist id="farm-list">{farms.map((f) => <option key={f} value={f} />)}</datalist>
          </Card>

          <Card title={`분양 — ${n0(sumOf(wk.moves))}두`} right={
            <span className="flex items-center gap-2">
              <span className="text-[13px] text-[var(--muted)]">자돈농장 → 비육농장</span>
              {!locked && wk.moves.length > 0 && <ConfirmButton className="btn-sm btn-line" armedLabel="분양 전부 지울까요? 한 번 더" onConfirm={() => save(() => ({ moves: [] }), '분양 계획을 초기화했습니다.')}>분양 초기화</ConfirmButton>}
            </span>
          }>
            <table className="tbl fit wplan">
              <thead>
                <tr><th className="w-day">일자</th><th>자돈농장</th><th className="w-n">두수</th><th>비육농장</th><th className="w-ven">동(기타)</th><th>참고</th><th className="w-x" /></tr>
              </thead>
              {days.map((d, i) => {
                const rs = wk.moves.filter((r) => r.date === d);
                return (
                  <tbody key={d} className={i === 0 || i === 6 || isHoliday(d) ? 'weekend' : ''}>
                    {rs.map((r, j) => (
                      <tr key={r.id}>
                        {j === 0 && <DayCell d={d} i={i} span={rs.length + 1} />}
                        <td className="cell"><CommitInput value={r.source} list="source-list" onCommit={(v) => setMove(r.id, { source: v.trim() })} aria-label="자돈농장" disabled={locked} /></td>
                        <td className="cell"><CommitInput type="number" value={r.plan ?? ''} onCommit={(v) => setMove(r.id, { plan: num(v) })} aria-label="두수" disabled={locked} /></td>
                        <td className="cell"><CommitInput value={r.farm} list="farm-list" onCommit={(v) => setMove(r.id, { farm: v.trim() })} aria-label="비육농장" disabled={locked} /></td>
                        <td className="cell"><CommitInput value={r.barn} onCommit={(v) => setMove(r.id, { barn: v.trim() })} aria-label="동" disabled={locked} /></td>
                        <td className={`cell${r.note.includes('취소') ? ' note-cancel' : ''}`}><CommitInput value={r.note} onCommit={(v) => setMove(r.id, { note: v })} aria-label="참고" disabled={locked} /></td>
                        <td>{!locked && <ConfirmButton className="btn-xs" armedLabel="삭제?" onConfirm={() => delMove(r.id)}>×</ConfirmButton>}</td>
                      </tr>
                    ))}
                    <tr className="addline">
                      {!rs.length && <DayCell d={d} i={i} span={1} />}
                      <td colSpan={6} className="text-left">
                        {!locked && <button className="link text-[13px]" onClick={() => addMove(d)}>+ 줄 추가</button>}
                        {rs.length > 0 && <span className="daysum">합계 {n0(sumOf(rs))}두</span>}
                      </td>
                    </tr>
                  </tbody>
                );
              })}
              {wk.moves.some((r) => !days.includes(r.date)) && (
                <tbody className="undated">
                  {wk.moves.filter((r) => !days.includes(r.date)).map((r, j, rs) => (
                    <tr key={r.id}>
                      {j === 0 && <td rowSpan={rs.length} className="w-day undated-day">날짜 미정</td>}
                      <td className="cell"><CommitInput value={r.source} list="source-list" onCommit={(v) => setMove(r.id, { source: v.trim() })} aria-label="자돈농장" disabled={locked} /></td>
                      <td className="cell"><CommitInput type="number" value={r.plan ?? ''} onCommit={(v) => setMove(r.id, { plan: num(v) })} aria-label="두수" disabled={locked} /></td>
                      <td className="cell"><CommitInput value={r.farm} list="farm-list" onCommit={(v) => setMove(r.id, { farm: v.trim() })} aria-label="비육농장" disabled={locked} /></td>
                      <td className="cell"><CommitInput value={r.barn} onCommit={(v) => setMove(r.id, { barn: v.trim() })} aria-label="동" disabled={locked} /></td>
                      <td className={`cell${r.note.includes('취소') ? ' note-cancel' : ''}`}><CommitInput value={r.note} onCommit={(v) => setMove(r.id, { note: v })} aria-label="참고" disabled={locked} /></td>
                      <td>
                        {!locked && (
                          <select className="undated-pick" aria-label="날짜 정하기" value="" onChange={(e) => e.target.value && setMove(r.id, { date: e.target.value })}>
                            <option value="">날짜</option>
                            {days.map((d, i) => <option key={d} value={d}>{DAYS[i]} {md(d)}</option>)}
                          </select>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            <datalist id="source-list">{sources.map((f) => <option key={f} value={f} />)}</datalist>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <FarmSummary rows={wk.rows} truck={params.truckSize || 60} />
          <ExpectedShips lots={lots} params={params} sun={sun} label={name.label} />
        </div>
      </div>
      <RawReport sun={sun} />
      {driver && <DriverSheet wk={wk} label={name.label} onClose={() => setDriver(false)} />}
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

/** 사육현황 자동 출하 예정 중 이 주 몫: 농가 · 동별 두수 */
function ExpectedShips({ lots, params, sun, label }: { lots: LotRec[]; params: Params; sun: string; label: string }) {
  const groups = useMemo(() => {
    const end = addDays(sun, 6);
    const now = today();
    const by = new Map<string, { barn: string; n: number; last: boolean }[]>();
    for (const l of lots) {
      const x = derive(l, params, now);
      const auto = x.plans.filter((p) => p.auto);
      const lastSlot = auto.reduce((m, p) => Math.max(m, p.slot || 0), 0);
      const inWeek = auto.filter((p) => p.date >= sun && p.date <= end);
      const n = inWeek.reduce((s, p) => s + p.count, 0);
      if (!n) continue;
      const list = by.get(l.farm) ?? [];
      list.push({ barn: l.barn || '-', n, last: inWeek.some((p) => p.slot === lastSlot) });
      by.set(l.farm, list);
    }
    return [...by.entries()]
      .map(([farm, bs]) => ({ farm, barns: bs.sort((a, b) => a.barn.localeCompare(b.barn, 'ko', { numeric: true })), n: bs.reduce((s, b) => s + b.n, 0) }))
      .sort((a, b) => b.n - a.n || a.farm.localeCompare(b.farm, 'ko'));
  }, [lots, params, sun]);
  const total = groups.reduce((s, g) => s + g.n, 0);
  return (
    <Card title={`${label} 출하 예정`} right={<span className="text-[12px] text-[var(--muted)]">사육현황 자동 계산</span>}>
      {groups.length ? (
        <table className="tbl fit teamsum expship">
          <thead><tr><th>농가</th><th>동</th><th>두수</th></tr></thead>
          {groups.map((g) => (
            <tbody key={g.farm}>
              {g.barns.map((b, i) => (
                <tr key={b.barn + i}>
                  {i === 0 && <td rowSpan={g.barns.length + (g.barns.length > 1 ? 1 : 0)} className="font-medium">{g.farm}</td>}
                  <td>{b.barn}{b.last && <span className="note-hot ml-1 text-[11px]">막탕</span>}</td>
                  <td className="num">{n0(b.n)}</td>
                </tr>
              ))}
              {g.barns.length > 1 && <tr className="farmsub"><td>소계</td><td className="num">{n0(g.n)}</td></tr>}
            </tbody>
          ))}
          <tfoot>
            <tr><td colSpan={2}>합계</td><td className="num">{n0(total)}</td></tr>
          </tfoot>
        </table>
      ) : <p className="text-sm text-[var(--muted)]">이 주에 출하 예정인 동이 없습니다.</p>}
    </Card>
  );
}

/** 확정한 주: 업로드용 엑셀(사용자 양식 Upload 시트)로 저장 */
function UploadExcelButton({ wk }: { wk: ShipWeek }) {
  const { notify } = useStore();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const { buildUploadXlsx, hasUploadTemplate } = await import('../lib/uploadXlsx');
      if (!(await hasUploadTemplate())) { notify('업로드 엑셀 양식이 없습니다.', 'err'); return; }
      const { blob, problems, fileName, count } = await buildUploadXlsx(wk);
      const res = await saveFile(blob, fileName);
      if (res === 'host') notify('이 화면에서는 파일 저장이 막혀 있습니다. 브라우저로 열어 다시 해보세요.', 'err');
      else if (res === 'saved') notify(problems.length ? `${count}차를 저장했습니다. 확인할 점: ${problems.join(' / ')}` : `${count}차를 업로드 엑셀로 저장했습니다.`, problems.length ? 'err' : 'ok');
    } catch { notify('엑셀 파일을 만들지 못했습니다.', 'err'); }
    finally { setBusy(false); }
  };
  return <button className="btn btn-dark btn-sm" onClick={save} disabled={busy || !wk.rows.length} title="확정한 출하계획을 업로드 양식(Upload 시트)으로 저장">{busy ? '만드는 중…' : '업로드 엑셀 저장'}</button>;
}
