import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useStore } from '../lib/store';
import { autoPlansPatch, derive, insLoss, insLossPatch, lotLabel, manualPlans, monthLabel, n0, n1, newId, pct, shortGroup, weekLossMap, weekLossPatch } from '../lib/calc';
import { addDays, isDate, md, today, weekSat, weekSun, weekday, ymd } from '../lib/date';
import { SHIP_TYPES } from '../types';
import type { Lot, LotRec, PlanEntry, ShipType } from '../types';
import { CommitInput, ConfirmButton, Field } from './ui';

const num = (v: string) => (v.trim() === '' ? 0 : Number(v.replace(/,/g, '')) || 0);

export function LotDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { lots, params, patchLot, removeLot } = useStore();
  const lot = lots.find((l) => l.id === id);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  if (!lot) return null;
  const now = today();
  const x = derive(lot, params, now);
  const set = (patch: Partial<Lot>) => patchLot(lot.id, () => patch).catch(() => {});

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/35" onClick={onClose}>
      <aside
        className="drawer flex h-full w-full max-w-[860px] flex-col overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`${lotLabel(lot)} 상세`}
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[var(--line)] bg-[var(--bg)] px-5 py-4">
          <div>
            <p className="text-[13px] text-[var(--muted)]">{shortGroup(lot.groupName) || '그룹명 없음'} · 전입 {ymd(lot.inDate)}{x.active ? ` · 이번 주 ${x.week}주차` : ''}</p>
            <h2 className="text-2xl font-bold">{lotLabel(lot)} <span className={`tag ${x.settled ? '' : x.active ? 'tag-live' : 'tag-soon'}`}>{x.settled ? `정산 완료${lot.settleMonth ? ` · ${monthLabel(lot.settleMonth)}` : ''}` : x.active ? '사육중' : '출하 완료 · 정산 전'}</span></h2>
          </div>
          <button className="btn btn-ghost" onClick={onClose} aria-label="닫기">닫기 ✕</button>
        </header>

        <div className="flex flex-col gap-6 px-5 py-5">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--line)] sm:grid-cols-4">
            {[
              ['일령', `${x.age}일`],
              ['현재고', `${n0(x.stock)}두`],
              ['육성율', pct(x.survival)],
              ['평체(전입)', `${n1(x.avgW)}kg`],
              ['첫출하 예상', ymd(x.firstShip)],
              ['출하예상', `${n0(x.expected)}두`],
              ['출하계획', `${n0(x.planTotal)}두`],
              ['계획 후 잔여', `${n0(x.remain)}두`],
            ].map(([k, v]) => (
              <div key={k} className="bg-[var(--bg)] px-3 py-2.5">
                <div className="text-[12px] text-[var(--muted)]">{k}</div>
                <div className="num text-lg font-semibold">{v}</div>
              </div>
            ))}
          </div>

          <LossSection lot={lot} week={x.active ? x.week : 0} endWeek={x.endWeek} net={x.net} loss={x.loss} />
          <ShipSection lot={lot} shipBy={x.shipBy} total={x.ship} />
          <PlanSection lot={lot} />

          <section>
            <h3 className="sec">기본 정보</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <Field label="농가명"><CommitInput value={lot.farm} onCommit={(v) => set({ farm: v.trim() })} /></Field>
              <Field label="동"><CommitInput value={lot.barn} onCommit={(v) => set({ barn: v.trim() })} /></Field>
              <Field label="그룹명" wide><CommitInput value={lot.groupName} onCommit={(v) => set({ groupName: v.trim() })} /></Field>
              <Field label="전입일"><CommitInput type="date" value={lot.inDate} onCommit={(v) => isDate(v) && set({ inDate: v })} /></Field>
              <Field label="자돈(출처)"><CommitInput value={lot.source} onCommit={(v) => set({ source: v.trim() })} /></Field>
              <Field label="전입두수"><CommitInput type="number" value={lot.headIn} onCommit={(v) => set({ headIn: num(v) })} /></Field>
              <Field label="크레임"><CommitInput type="number" value={lot.claim} onCommit={(v) => set({ claim: num(v) })} /></Field>
              <Field label="전입체중 합계(kg)"><CommitInput type="number" value={lot.inWeight} onCommit={(v) => set({ inWeight: num(v) })} /></Field>
              <Field label="전입 일령"><CommitInput type="number" value={lot.inAge ?? ''} onCommit={(v) => set({ inAge: v.trim() ? num(v) : null })} /></Field>
              <Field label="첫출하 보정(일)"><CommitInput type="number" value={lot.adjDays} onCommit={(v) => set({ adjDays: num(v) })} /></Field>
              <Field label="하절기 첫출하"><CommitInput value={lot.summerShip} onCommit={(v) => set({ summerShip: v.trim() })} /></Field>
              <Field label="구제역"><CommitInput value={lot.vaccines.fmd} onCommit={(v) => set({ vaccines: { ...lot.vaccines, fmd: v.trim() } })} /></Field>
              <Field label="APX"><CommitInput value={lot.vaccines.apx} onCommit={(v) => set({ vaccines: { ...lot.vaccines, apx: v.trim() } })} /></Field>
              <Field label="PRRS"><CommitInput value={lot.vaccines.prrs} onCommit={(v) => set({ vaccines: { ...lot.vaccines, prrs: v.trim() } })} /></Field>
              <Field label="구충"><CommitInput value={lot.vaccines.deworm} onCommit={(v) => set({ vaccines: { ...lot.vaccines, deworm: v.trim() } })} /></Field>
              <Field label="종료일"><CommitInput value={lot.endDate} onCommit={(v) => set({ endDate: v.trim() })} /></Field>
              <Field label="메모" wide><CommitInput value={lot.memo} onCommit={(v) => set({ memo: v })} /></Field>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--soft)] px-3 py-2">
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input
                    type="checkbox"
                    className="size-5 accent-[#1d8a57]"
                    checked={!!lot.settled}
                    onChange={(e) => set({ settled: e.target.checked, settleMonth: e.target.checked && !/^\d{4}-\d{2}$/.test(lot.settleMonth) ? now.slice(0, 7) : lot.settleMonth })}
                  />
                  사육비 정산 완료
                </label>
                <label className="flex items-center gap-2 text-sm">
                  정산월
                  <CommitInput type="month" className="w-44" value={/^\d{4}-\d{2}$/.test(lot.settleMonth) ? lot.settleMonth : ''} onCommit={(v) => set({ settleMonth: v })} />
                </label>
              </div>
              <ConfirmButton onConfirm={() => { removeLot(lot.id).catch(() => {}); onClose(); }}>이 로트 삭제</ConfirmButton>
            </div>
            <p className="mt-3 text-[12px] text-[var(--muted)]">마지막 수정: {lot.updatedBy || '-'} · {lot.updatedAt ? new Date(lot.updatedAt).toLocaleString('ko-KR') : '-'}</p>
          </section>
        </div>
      </aside>
    </div>
  );
}

/* ---------- 주별 손실 ---------- */
function LossSection({ lot, week, endWeek, net, loss }: { lot: LotRec; week: number; endWeek: number; net: number; loss: number }) {
  const { patchLot } = useStore();
  const byWeek = weekLossMap(lot);
  const ins = insLoss(lot);
  const maxW = Math.max(20, Math.min(endWeek, 40), ...byWeek.keys());

  const setWeek = (w: number, count: number) =>
    patchLot(lot.id, (cur) => weekLossPatch(cur, w, count), `${w}주차 손실 ${count}두 저장`).catch(() => {});
  const setIns = (count: number) =>
    patchLot(lot.id, (cur) => insLossPatch(cur, count, today()), '보험처리 차감 저장').catch(() => {});

  return (
    <section>
      <h3 className="sec">주별 손실두수 <span className="font-normal text-[var(--muted)]">누계 {n0(loss)}두 · 손실율 {pct(net ? loss / net : 0)} {week ? ` · 초록 칸이 이번 주(${week}주차)` : ''}</span></h3>
      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
        {Array.from({ length: maxW }, (_, i) => i + 1).map((w) => (
          <label key={w} className={`wk ${w === week ? 'wk-now' : ''}`}>
            <span title={`${md(weekSun(lot.inDate, w))}~${md(weekSat(lot.inDate, w))}`}>{w}주 <span className="opacity-70">{md(weekSun(lot.inDate, w))}~</span></span>
            <CommitInput type="number" value={byWeek.get(w) ?? (w <= endWeek ? 0 : '')} disabled={!!week && w > week} onCommit={(v) => setWeek(w, num(v))} className="wk-inp" />
          </label>
        ))}
        <label className="wk col-span-2">
          <span>보험처리 차감</span>
          <CommitInput type="number" value={ins} onCommit={(v) => setIns(num(v))} className="wk-inp" />
        </label>
      </div>
    </section>
  );
}

/* ---------- 출하 실적 ---------- */
function ShipSection({ lot, shipBy, total }: { lot: LotRec; shipBy: Record<ShipType, number>; total: number }) {
  const { patchLot } = useStore();
  const [f, setF] = useState({ date: today(), type: '내부' as ShipType, count: '', memo: '' });
  const add = () => {
    const c = num(f.count);
    if (!c || !isDate(f.date)) return;
    patchLot(lot.id, (cur) => ({ ships: [...cur.ships, { id: newId('s'), date: f.date, type: f.type, count: c, memo: f.memo.trim() }] }), `출하 ${c}두 저장`)
      .then(() => setF((p) => ({ ...p, count: '', memo: '' }))).catch(() => {});
  };
  const ships = [...lot.ships].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <section>
      <h3 className="sec">출하 실적 <span className="font-normal text-[var(--muted)]">누계 {n0(total)}두 {SHIP_TYPES.filter((t) => shipBy[t]).map((t) => `· ${t} ${n0(shipBy[t])}`).join(' ')}</span></h3>
      <form className="addrow" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input type="date" className="inp" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} aria-label="출하일" />
        <select className="inp" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as ShipType })} aria-label="구분">
          {SHIP_TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
        <input className="inp" inputMode="numeric" placeholder="두수" value={f.count} onChange={(e) => setF({ ...f, count: e.target.value })} aria-label="두수" />
        <input className="inp" placeholder="메모" value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} aria-label="메모" />
        <button className="btn btn-dark">출하 추가</button>
      </form>
      <EntryList
        rows={ships.map((s) => ({ id: s.id, left: `${ymd(s.date)} · ${s.type}`, count: s.count, memo: s.memo }))}
        onDelete={(sid) => patchLot(lot.id, (cur) => ({ ships: cur.ships.filter((s) => s.id !== sid) }), '출하 기록 삭제').catch(() => {})}
        empty="출하 기록이 없습니다."
      />
    </section>
  );
}

/* ---------- 출하 계획 ---------- */
function PlanSection({ lot }: { lot: LotRec }) {
  const { patchLot, params } = useStore();
  const now = today();
  const x = derive(lot, params, now);
  const [f, setF] = useState({ date: addDays(now, 1), count: '' });
  // 자동 계획 항목은 저장된 id 가 없으므로 날짜·두수로 찾음
  const find = (list: PlanEntry[], pid: string) => {
    const shown = x.plans.find((p) => p.id === pid);
    return list.find((p) => p.id === pid) ?? (shown ? list.find((p) => p.date === shown.date && p.count === shown.count) : undefined);
  };
  const add = () => {
    const c = num(f.count);
    if (!c || !isDate(f.date)) return;
    patchLot(lot.id, (cur) => ({ planMode: 'manual' as const, plans: [...manualPlans(cur, params, now), { id: newId('p'), date: f.date, count: c }] }), `출하계획 ${c}두 추가`)
      .then(() => setF((p) => ({ ...p, count: '' }))).catch(() => {});
  };
  const remove = (pid: string) =>
    patchLot(lot.id, (cur) => {
      const list = manualPlans(cur, params, now);
      const p = find(list, pid);
      return { planMode: 'manual' as const, plans: list.filter((q) => q !== p) };
    }, '계획 삭제').catch(() => {});
  const done = (pid: string) =>
    patchLot(lot.id, (cur) => {
      const list = manualPlans(cur, params, now);
      const p = find(list, pid);
      if (!p) return {};
      return {
        plans: list.filter((q) => q !== p),
        ships: [...cur.ships, { id: newId('s'), date: p.date > now ? now : p.date, type: '내부', count: p.count, memo: '계획에서 출하 처리' }],
        // 자동 계획이던 로트는 실적을 넣은 뒤 남은 재고로 다시 자동 배정
        ...(cur.planMode === 'manual' ? {} : { planMode: 'auto' as const, plans: cur.plans.filter((q) => q.date < now) }),
      };
    }, '출하 실적으로 옮겼습니다').catch(() => {});
  const plans = [...x.plans].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <section>
      <h3 className="sec">
        출하 계획 {x.planAuto ? <span className="chip-auto">자동</span> : <span className="chip-manual">직접</span>}{' '}
        <span className="font-normal text-[var(--muted)]">‘출하 완료’를 누르면 실적(내부)으로 옮겨집니다</span>
      </h3>
      {!x.planAuto && (
        <p className="mt-1 flex items-center gap-2 text-[13px] text-[var(--muted)]">
          직접 고친 계획입니다. <ConfirmButton className="btn-sm" onConfirm={() => patchLot(lot.id, (cur) => autoPlansPatch(cur, now), '자동 계획으로').catch(() => {})}>자동으로 되돌리기</ConfirmButton>
        </p>
      )}
      <form className="addrow" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input type="date" className="inp" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} aria-label="계획일" />
        <input className="inp" inputMode="numeric" placeholder="두수" value={f.count} onChange={(e) => setF({ ...f, count: e.target.value })} aria-label="두수" />
        <button className="btn btn-dark">계획 추가</button>
      </form>
      <EntryList
        rows={plans.map((p) => ({ id: p.id, left: `${md(p.date)}(${weekday(p.date)})${p.date < now ? ' · 지난 계획' : ''}`, count: p.count, memo: p.auto ? `자동 · 출하 ${p.slot}주차 · 약 ${p.loads}차` : '' }))}
        onDelete={remove}
        extra={(pid) => <button type="button" className="btn btn-line btn-sm" onClick={() => done(pid)}>출하 완료</button>}
        empty="출하 계획이 없습니다."
      />
    </section>
  );
}

function EntryList({ rows, onDelete, extra, empty }: {
  rows: { id: string; left: string; count: number; memo: string }[];
  onDelete: (id: string) => void;
  extra?: (id: string) => ReactNode;
  empty: string;
}) {
  if (!rows.length) return <p className="mt-2 text-sm text-[var(--muted)]">{empty}</p>;
  return (
    <ul className="mt-2 max-h-72 divide-y divide-[var(--line)] overflow-y-auto rounded-lg border border-[var(--line)]">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 text-sm">
          <span className="min-w-36">{r.left}</span>
          <span className="num font-semibold">{n0(r.count)}두</span>
          <span className="flex-1 truncate text-[13px] text-[var(--muted)]">{r.memo}</span>
          {extra?.(r.id)}
          <ConfirmButton className="btn-sm" onConfirm={() => onDelete(r.id)}>삭제</ConfirmButton>
        </li>
      ))}
    </ul>
  );
}
