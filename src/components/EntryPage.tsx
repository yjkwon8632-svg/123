import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useStore } from '../lib/store';
import { DEFAULT_PARAMS } from '../types';
import { derive, lotLabel, n0, newId } from '../lib/calc';
import { isDate, md, today, weekNo, ymd } from '../lib/date';
import { LOSS_KINDS, SHIP_TYPES } from '../types';
import type { Lot, LossKind, ShipType } from '../types';
import { Card, Field } from './ui';

const num = (v: string) => Number(v.replace(/,/g, '')) || 0;

export function EntryPage({ openLot }: { openLot: (id: string) => void }) {
  const { lots, params, patchLot, notify } = useStore();
  const now = today();
  const active = useMemo(
    () => lots.map((l) => ({ l, x: derive(l, params, now) })).filter((r) => r.x.active),
    [lots, params, now],
  );
  const options = active.map(({ l, x }) => (
    <option key={l.id} value={l.id}>{lotLabel(l)} · {ymd(l.inDate)} 전입 · 재고 {n0(x.stock)}</option>
  ));

  const [loss, setLoss] = useState({ lot: '', date: now, count: '', kind: '폐사' as LossKind, memo: '' });
  const [ship, setShip] = useState({ lot: '', date: now, count: '', type: '내부' as ShipType, memo: '' });

  const saveLoss = (e: FormEvent) => {
    e.preventDefault();
    const c = num(loss.count);
    const l = lots.find((x) => x.id === loss.lot);
    if (!l || !c || !isDate(loss.date)) return;
    if (loss.kind !== '보험차감' && params.lossLock && loss.date <= params.lossLock) { notify(`${md(params.lossLock)}(토)까지는 폐사 입력이 마감되었습니다.`, 'err'); return; }
    const week = loss.kind === '보험차감' ? 0 : Math.max(1, weekNo(l.inDate, loss.date));
    patchLot(l.id, (cur) => ({ losses: [...cur.losses, { id: newId('l'), date: loss.date, week, count: c, kind: loss.kind, memo: loss.memo.trim() }] }),
      `${lotLabel(l)} ${loss.kind} ${c}두 (${week ? `${week}주차` : '보험'}) 저장`)
      .then(() => setLoss((p) => ({ ...p, count: '', memo: '' }))).catch(() => {});
  };
  const saveShip = (e: FormEvent) => {
    e.preventDefault();
    const c = num(ship.count);
    const l = lots.find((x) => x.id === ship.lot);
    if (!l || !c || !isDate(ship.date)) return;
    patchLot(l.id, (cur) => ({ ships: [...cur.ships, { id: newId('s'), date: ship.date, type: ship.type, count: c, memo: ship.memo.trim() }] }),
      `${lotLabel(l)} 출하 ${c}두 저장`)
      .then(() => setShip((p) => ({ ...p, count: '', memo: '' }))).catch(() => {});
  };

  const recent = [...lots].filter((l) => l.updatedBy !== '엑셀 이관').sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).slice(0, 8);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">빠른 입력</h1>
        <p className="text-sm text-[var(--muted)]">저장 즉시 모든 화면과 다른 사람의 화면에 반영됩니다. 손실은 날짜로 주차(일~토, 전입일이 속한 주가 1주차)가 자동 계산됩니다.</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="손실 입력">
          <form className="grid grid-cols-2 gap-3" onSubmit={saveLoss}>
            <Field label="구간" wide>
              <select className="inp" required value={loss.lot} onChange={(e) => setLoss({ ...loss, lot: e.target.value })}>
                <option value="">선택하세요</option>{options}
              </select>
            </Field>
            <Field label="날짜"><input type="date" className="inp" value={loss.date} onChange={(e) => setLoss({ ...loss, date: e.target.value })} /></Field>
            <Field label="구분">
              <select className="inp" value={loss.kind} onChange={(e) => setLoss({ ...loss, kind: e.target.value as LossKind })}>
                {LOSS_KINDS.filter((k) => k !== '보험차감').map((k) => <option key={k}>{k}</option>)}
              </select>
            </Field>
            <Field label="두수"><input className="inp" inputMode="numeric" required value={loss.count} onChange={(e) => setLoss({ ...loss, count: e.target.value })} /></Field>
            <Field label="메모"><input className="inp" value={loss.memo} onChange={(e) => setLoss({ ...loss, memo: e.target.value })} /></Field>
            <button className="btn btn-dark col-span-2">손실 저장</button>
          </form>
        </Card>

        <Card title="출하 실적 입력">
          <form className="grid grid-cols-2 gap-3" onSubmit={saveShip}>
            <Field label="구간" wide>
              <select className="inp" required value={ship.lot} onChange={(e) => setShip({ ...ship, lot: e.target.value })}>
                <option value="">선택하세요</option>{options}
              </select>
            </Field>
            <Field label="출하일"><input type="date" className="inp" value={ship.date} onChange={(e) => setShip({ ...ship, date: e.target.value })} /></Field>
            <Field label="구분">
              <select className="inp" value={ship.type} onChange={(e) => setShip({ ...ship, type: e.target.value as ShipType })}>
                {SHIP_TYPES.map((k) => <option key={k}>{k}</option>)}
              </select>
            </Field>
            <Field label="두수"><input className="inp" inputMode="numeric" required value={ship.count} onChange={(e) => setShip({ ...ship, count: e.target.value })} /></Field>
            <Field label="메모"><input className="inp" value={ship.memo} onChange={(e) => setShip({ ...ship, memo: e.target.value })} /></Field>
            <button className="btn btn-dark col-span-2">출하 저장</button>
          </form>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <NewLotCard onCreated={openLot} />
        <div className="flex flex-col gap-5">
          <Card title="최근 입력">
            {recent.length ? (
              <ul className="divide-y divide-[var(--line)]">
                {recent.map((l) => (
                  <li key={l.id}>
                    <button className="flex w-full justify-between gap-3 py-2 text-left text-sm hover:bg-[var(--hover)]" onClick={() => openLot(l.id)}>
                      <span className="font-medium">{lotLabel(l)} <span className="font-normal text-[var(--muted)]">{ymd(l.inDate)}</span></span>
                      <span className="text-[var(--muted)]">{l.updatedBy} · {new Date(l.updatedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-[var(--muted)]">아직 대시보드에서 입력한 기록이 없습니다.</p>}
          </Card>
          <ParamsCard />
        </div>
      </div>
    </div>
  );
}

/** 다음 그룹명 제안: 농가-연도-순번 (같은 농가·같은 연도 마지막 번호 + 1) */
export function nextGroupName(lots: Lot[], farm: string, inDate: string) {
  const f = farm.trim(), y = inDate.slice(0, 4);
  if (!f || !/^\d{4}$/.test(y)) return '';
  const nums = lots.filter((l) => l.farm === f).map((l) => l.groupName.match(new RegExp(`-${y}-(\\d+)$`))).filter(Boolean).map((m) => Number(m![1]));
  return `${f}-${y}-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(2, '0')}`;
}

function NewLotCard({ onCreated }: { onCreated: (id: string) => void }) {
  return <Card title="신규 전입 등록"><NewLotForm onCreated={onCreated} /></Card>;
}

export function NewLotForm({ onCreated }: { onCreated: (id: string) => void }) {
  const { lots, createLot } = useStore();
  const blank = { farm: '', barn: '', groupName: '', inDate: today(), source: '', headIn: '', claim: '0', inWeight: '', inAge: '' };
  const [f, setF] = useState(blank);
  const farms = [...new Set(lots.map((l) => l.farm))];
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!f.farm.trim() || !isDate(f.inDate) || !num(f.headIn)) return;
    const groupName = f.groupName.trim() || nextGroupName(lots, f.farm, f.inDate);
    const id = newId('gb-');
    const lot: Lot = {
      region: '경기북부', order: Math.max(0, ...lots.map((l) => l.order || 0)) + 1,
      settleMonth: '', endDate: '', groupName, inDate: f.inDate, farm: f.farm.trim(), barn: f.barn.trim(),
      vaccines: { fmd: '', apx: '', prrs: '', deworm: '' }, source: f.source.trim(),
      headIn: num(f.headIn), claim: num(f.claim), inWeight: num(f.inWeight), inAge: f.inAge ? num(f.inAge) : null,
      closed: false, closedAge: null, settled: false, adjDays: 0, summerShip: '', memo: '', losses: [], ships: [], plans: [], updatedAt: '', updatedBy: '',
    };
    // 같은 농가의 마지막 로트 바로 뒤에 정렬되도록
    const sameFarm = lots.filter((l) => l.farm === lot.farm);
    if (sameFarm.length) lot.order = Math.max(...sameFarm.map((l) => l.order || 0)) + 0.01;
    createLot(id, lot).then(() => { setF(blank); onCreated(id); }).catch(() => {});
  };
  const sources = [...new Set(lots.map((l) => l.source).filter(Boolean))];
  return (
      <form className="grid grid-cols-2 gap-3" onSubmit={save}>
        <Field label="농가명">
          <input className="inp" list="farm-list" required value={f.farm} onChange={(e) => setF({ ...f, farm: e.target.value })} />
          <datalist id="farm-list">{farms.map((x) => <option key={x} value={x} />)}</datalist>
        </Field>
        <Field label="동"><input className="inp" value={f.barn} onChange={(e) => setF({ ...f, barn: e.target.value })} /></Field>
        <Field label="그룹명"><input className="inp" placeholder={nextGroupName(lots, f.farm, f.inDate) || '예: 형제파주-2026-15'} value={f.groupName} onChange={(e) => setF({ ...f, groupName: e.target.value })} /></Field>
        <Field label="전입일"><input type="date" className="inp" required value={f.inDate} onChange={(e) => setF({ ...f, inDate: e.target.value })} /></Field>
        <Field label="자돈(출처)">
          <input className="inp" list="src-list" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} />
          <datalist id="src-list">{sources.map((x) => <option key={x} value={x} />)}</datalist>
        </Field>
        <Field label="전입두수"><input className="inp" inputMode="numeric" required value={f.headIn} onChange={(e) => setF({ ...f, headIn: e.target.value })} /></Field>
        <Field label="크레임"><input className="inp" inputMode="numeric" value={f.claim} onChange={(e) => setF({ ...f, claim: e.target.value })} /></Field>
        <Field label="전입체중 합계(kg)"><input className="inp" inputMode="decimal" value={f.inWeight} onChange={(e) => setF({ ...f, inWeight: e.target.value })} /></Field>
        <Field label="전입 일령(선택)"><input className="inp" inputMode="numeric" value={f.inAge} onChange={(e) => setF({ ...f, inAge: e.target.value })} /></Field>
        <p className="col-span-2 text-[13px] text-[var(--muted)]">그룹명을 비워 두면 회색 글씨(농가-연도-다음 번호)로 저장됩니다. 등록하면 상세 창이 열려 백신·메모를 이어서 넣을 수 있습니다.</p>
        <button className="btn btn-dark col-span-2">전입 등록</button>
      </form>
  );
}

function ParamsCard() {
  const { params, saveParams } = useStore();
  const fromParams = () => ({
    t: String(params.targetWeight),
    a: String(params.adg),
    s: String(Math.round(params.survivalCut * 1000) / 10),
    k: String(params.truckSize),
    f: String(Math.round(params.firstRate * 1000) / 10),
    c: params.curve.join(','),
    l: String(params.lastLoads),
  });
  const [p, setP] = useState(fromParams);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setP(fromParams()), [params]);
  const curve = p.c.split(/[,\s:]+/).map(Number).filter((v) => v > 0);
  const save = () =>
    saveParams({
      ...params,
      targetWeight: Number(p.t) || 114,
      adg: Number(p.a) || 0.95,
      survivalCut: (Number(p.s) || 95) / 100,
      truckSize: Number(p.k) || 60,
      firstRate: (Number(p.f) >= 0 && p.f !== '' ? Number(p.f) : 10) / 100,
      curve: curve.length ? curve : DEFAULT_PARAMS.curve,
      lastLoads: Number(p.l) || 2,
    }).catch(() => {});
  const inp = (k: keyof typeof p, mode: 'decimal' | 'text' = 'decimal') => (
    <input className="inp" inputMode={mode} value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })} />
  );
  return (
    <Card title="계산 기준값">
      <form className="grid grid-cols-3 gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="출하체중(kg)">{inp('t')}</Field>
        <Field label="일당증체(kg)">{inp('a')}</Field>
        <Field label="육성율 기준(%)">{inp('s')}</Field>
        <p className="col-span-3 text-[13px] text-[var(--muted)]">첫출하 예상일 = 전입일 + (출하체중 − 평체) ÷ 일당증체. 출하 전 구간은 육성율이 기준을 넘으면 실정산 × 기준으로 출하예상두수를 잡습니다 (엑셀과 동일).</p>
        <Field label="1차 상차 두수">{inp('k')}</Field>
        <Field label="1주차 출하(재고의 %)">{inp('f')}</Field>
        <Field label="막탕 최대 차수">{inp('l')}</Field>
        <Field label="2주차~막탕 비율" wide>{inp('c', 'text')}</Field>
        <p className="col-span-3 text-[13px] text-[var(--muted)]">
          자동 출하계획: 첫출하 주를 1주차로, 1주차 + 비율 칸 수({1 + curve.length}주) 동안 출하합니다. 1주차가 상차 두수의 절반 미만이면 한 주 미루고,
          막탕은 최대 차수 × 상차 두수 이내로 맞춥니다. 상차 두수의 절반 미만인 주는 다음 주로 합칩니다.
        </p>
        <button className="btn btn-line col-span-3">기준값 저장</button>
      </form>
    </Card>
  );
}
