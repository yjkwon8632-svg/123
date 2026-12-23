import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { derive, groupLabel, n0, nextShipLabel, pct, survCls } from '../lib/calc';
import { addDays, diffDays, md, today, weekStart, weekday, ymd } from '../lib/date';
import { Card, Kpi } from './ui';
import { shipDelay } from '../lib/plan';
import type { Derived } from '../lib/calc';
import { VAX, dueLabel, pendingVax, type VaxStatus } from '../lib/vax';
import { weekName } from '../lib/week';
import { SheetPreview } from './DriverSheet';

export function Overview({ openLot, go }: { openLot: (id: string) => void; go: (v: string) => void }) {
  const { lots, params } = useStore();
  const now = today();
  const month = now.slice(0, 7);

  const d = useMemo(() => {
    const rows = lots.map((l) => ({ l, x: derive(l, params, now) }));
    const active = rows.filter((r) => r.x.active);
    const stock = active.reduce((s, r) => s + r.x.stock, 0);
    const net = active.reduce((s, r) => s + r.x.net, 0);
    const surv = net ? active.reduce((s, r) => s + r.x.ship + r.x.stock, 0) / net : 0;
    const shipMonth = lots.flatMap((l) => l.ships).filter((s) => s.date.startsWith(month)).reduce((s, x) => s + x.count, 0);
    const wk = weekStart(now);
    const lossWeek = lots.flatMap((l) => l.losses).filter((x) => x.date >= wk && x.date <= now).reduce((s, x) => s + x.count, 0);
    const next7 = Array.from({ length: 7 }, (_, i) => addDays(now, i));
    const planByDay = next7.map((day) => ({
      day,
      count: rows.flatMap((r) => r.x.plans).filter((p) => p.date === day).reduce((s, p) => s + p.count, 0),
    }));
    const byFarm = new Map<string, number>();
    for (const r of active) byFarm.set(r.l.farm, (byFarm.get(r.l.farm) || 0) + r.x.stock);
    const farms = [...byFarm.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: k, value: v }));
    const months = Array.from({ length: 12 }, (_, i) => `${now.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`);
    const shipByMonth = months.map((m) => ({
      key: m,
      label: `${Number(m.slice(5))}월`,
      value: lots.flatMap((l) => l.ships).filter((s) => s.date.startsWith(m)).reduce((s, x) => s + x.count, 0),
    }));
    const upcoming = [...active].sort((a, b) => a.x.firstShip.localeCompare(b.x.firstShip));
    return { rows, active, stock, surv, shipMonth, lossWeek, planByDay, farms, shipByMonth, upcoming };
  }, [lots, params, now, month]);

  // 금주·차주 출하계획 (출하계획 화면 두수: 확정 있으면 확정, 없으면 계획)
  const { weeks } = useStore();
  const thisSun = weekStart(now);
  const nextSun = addDays(thisSun, 7);
  const weekTotal = (sun: string) => {
    const w = weeks[sun];
    return w ? w.rows.reduce((s, r) => s + (Number(r.conf ?? r.plan) || 0), 0) : null;
  };
  const thisPlan = weekTotal(thisSun);
  const nextPlan = weekTotal(nextSun);

  return (
    <div className="flex flex-col gap-5">
      <div className="hero">
        <div className="flex flex-col justify-between gap-6">
          <div>
            <p className="text-sm font-medium opacity-70">경기북부 · {ymd(now)} 기준</p>
            <h1 className="mt-2 text-[clamp(30px,5vw,48px)] leading-[1.05] font-bold tracking-tight">
              현재고 <span className="num">{n0(d.stock)}</span>두,
              <br />
              {d.farms.length}개 농가 {d.active.length}개 구간 사육 중
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-dark" onClick={() => go('entry')}>손실·출하 입력</button>
            <button className="btn btn-line" onClick={() => go('plan')}>출하 예정 보기</button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Kpi label="사육중 평균 육성율" value={pct(d.surv)} note={`기준 ${pct(params.survivalCut, 0)}`} />
          <Kpi label="이번 주 손실 (일~토)" value={n0(d.lossWeek)} unit="두" />
          <Kpi label={`${Number(month.slice(5))}월 출하 실적`} value={n0(d.shipMonth)} unit="두" />
          <div className="kpi">
            <div className="grid grid-cols-2 gap-2">
              {[{ t: '금주 출하계획', v: thisPlan, sun: thisSun }, { t: '차주 출하계획', v: nextPlan, sun: nextSun }].map((k) => (
                <button key={k.t} type="button" className="text-left" onClick={() => go('confirm')} title={`${md(k.sun)}~${md(addDays(k.sun, 6))} · 출하계획 보기`}>
                  <div className="text-[13px] font-medium opacity-75">{k.t}</div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="num text-[clamp(22px,3vw,30px)] leading-none font-bold">{k.v === null ? '-' : n0(k.v)}</span>
                    {k.v !== null && <span className="text-sm opacity-70">두</span>}
                  </div>
                  <div className="mt-2 text-[12px] opacity-75">{md(k.sun)}~{md(addDays(k.sun, 6))}{k.v === null ? ' · 미입력' : ''}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <DriverWeek now={now} go={go} />

      <ShipDelay rows={d.rows} now={now} openLot={openLot} />

      <VaxWeek rows={d.rows} now={now} openLot={openLot} />



      <Card title="첫출하 예상일 순 — 사육 중인 구간" right={<button className="link" onClick={() => go('lots')}>전체 현황 →</button>}>
        <div className="scroll">
          <table className="tbl stack">
            <thead>
              <tr>
                <th>농장-구간</th><th>전입일</th><th className="r">일령</th><th className="r">현재고</th><th className="r">육성율</th><th>첫출하 예상</th><th className="r">출하예상</th><th>다음 출하</th>
              </tr>
            </thead>
            <tbody>
              {d.upcoming.map(({ l, x }) => {
                const dd = diffDays(now, x.firstShip);
                return (
                  <tr key={l.id} onClick={() => openLot(l.id)} className="cursor-pointer">
                    <td className="font-medium">{groupLabel(l)}{l.barn && <span className="ml-1 text-[12px] font-normal text-[var(--muted)]">{l.barn}동</span>}</td>
                    <td>{ymd(l.inDate)}</td>
                    <td className="r num">{x.age}</td>
                    <td className="r num">{n0(x.stock)}</td>
                    <td className="r num"><span className={survCls(x.survival)}>{pct(x.survival)}</span></td>
                    <td>{ymd(x.firstShip)} <span className={`tag ${dd <= 0 ? 'tag-hot' : dd <= 14 ? 'tag-soon' : ''}`}>{dd <= 0 ? '출하기' : `D-${dd}`}</span></td>
                    <td className="r num">{n0(x.expected)}</td>
                    <td className="font-medium text-[var(--green)]">{nextShipLabel(x)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={`${now.slice(0, 4)}년 월별 출하 실적`}>
        <div className="scroll">
          <table className="tbl monthtbl">
            <thead>
              <tr>{d.shipByMonth.map((m) => <th key={m.key} className={m.key === month ? 'cur' : ''}>{m.label}</th>)}<th>합계</th></tr>
            </thead>
            <tbody>
              <tr>
                {d.shipByMonth.map((m) => <td key={m.key} className={`num ${m.value ? '' : 'text-[var(--muted)]'}`}>{m.value ? n0(m.value) : '-'}</td>)}
                <td className="num font-bold">{n0(d.shipByMonth.reduce((s, m) => s + m.value, 0))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/** 접종 예정: 사육 중인 로트에서 아직 기록이 없는 칸. 지난 것은 빨간색 */
function VaxWeek({ rows, now, openLot }: { rows: { l: import('../types').LotRec; x: { active: boolean } }[]; now: string; openLot: (id: string) => void }) {
  const ws = weekStart(now);
  const lots = rows.map((r) => ({ l: r.l, active: r.x.active }));
  // 예정은 D-14 이내만 (지난 것·이번 주·미입력은 그대로)
  const lists = VAX.map((v) => ({ v, list: pendingVax(lots, v.key, now).filter((r) => r.status !== 'later' || -r.days <= 14) }));
  const lateTotal = lists.reduce((s, { list }) => s + list.filter((r) => r.status === 'late').length, 0);
  const label: Record<VaxStatus, string> = { late: '지남', week: '이번 주', later: '예정', nodate: '미입력' };
  return (
    <Card
      title={<span>접종 예정 {lateTotal > 0 && <span className="vax-alert">날짜 지남 {lateTotal}건</span>}</span>}
      right={<span className="text-[13px] text-[var(--muted)]">이번 주 {md(ws)}~{md(addDays(ws, 6))} · D-14 이내만 표시 · 날짜·o(완료)·x(안 함)를 넣으면 목록에서 빠집니다</span>}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {lists.map(({ v, list }) => (
          <div key={v.key} className="vaxcol">
            <h3 className="mb-2 flex items-baseline justify-between gap-2 text-[15px] font-bold">
              <span>{v.label} <span className="text-[12px] font-normal text-[var(--muted)]">{v.rule || '일정 없음'}</span></span>
              <span className="text-[12px] font-normal text-[var(--muted)]">{list.length}건</span>
            </h3>
            {list.length ? (
              <ul className="flex max-h-[420px] flex-col gap-1 overflow-y-auto pr-1">
                {list.map((r) => (
                  <li key={r.l.id}>
                    <button className={`vaxrow ${r.status}`} onClick={() => openLot(r.l.id)} title={`${groupLabel(r.l)}${r.l.barn ? ` ${r.l.barn}동` : ''} · 전입 ${ymd(r.l.inDate)}${r.due ? ` · 예정 ${dueLabel(v.key, r.l.inDate)}` : ''}`}>
                      <span className="vaxname font-semibold">{groupLabel(r.l)}</span>
                      <span className="ml-auto num whitespace-nowrap">{r.due ? `${md(r.due)}(${weekday(r.due)})` : `전입 ${md(r.l.inDate)}`}</span>
                      <span className="vaxtag">{r.status === 'late' ? `${r.days}일 지남` : r.status === 'later' ? `D-${-r.days}` : label[r.status]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--muted)]">모두 완료</p>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

/** 출하 지연: 원래 일정보다 실적이 반 차 이상 모자란 로트 */
function ShipDelay({ rows, now, openLot }: { rows: { l: import('../types').LotRec; x: Derived }[]; now: string; openLot: (id: string) => void }) {
  const { params } = useStore();
  const list = rows
    .filter((r) => r.x.active)
    .map((r) => ({ ...r, dl: shipDelay(r.l, r.x, params, now) }))
    .filter((r): r is typeof r & { dl: NonNullable<ReturnType<typeof shipDelay>> } => !!r.dl)
    .sort((a, b) => b.dl.days - a.dl.days);
  const behind = list.reduce((s, r) => s + r.dl.behind, 0);
  return (
    <Card
      title={<span>출하 지연 {list.length > 0 && <span className="vax-alert">{list.length}개 배치 · {n0(behind)}두</span>}</span>}
      right={<span className="text-[13px] text-[var(--muted)]">첫출하 예상일부터 자동 일정대로 실었어야 할 두수 대비 실적이 30두 이상 모자란 배치</span>}
    >
      {list.length ? (
        <div className="scroll">
          <table className="tbl stack">
            <thead>
              <tr>
                <th>농장-구간</th><th>첫출하 예정</th><th>막탕 예정</th><th className="r">계획 누계</th><th className="r">출하 실적</th><th className="r">지연 두수</th><th>지연</th><th className="r">현재고</th><th>다음 출하</th>
              </tr>
            </thead>
            <tbody>
              {list.map(({ l, x, dl }) => (
                <tr key={l.id} onClick={() => openLot(l.id)} className="cursor-pointer">
                  <td className="font-medium">{groupLabel(l)}{l.barn && <span className="ml-1 text-[12px] font-normal text-[var(--muted)]">{l.barn}동</span>}</td>
                  <td>{md(x.firstShip)}({weekday(x.firstShip)})</td>
                  <td className={dl.pastLast ? 'font-semibold text-[#d64541]' : ''}>{dl.lastDate ? `${md(dl.lastDate)}(${weekday(dl.lastDate)})` : ''}</td>
                  <td className="r num">{n0(dl.dueSum)}</td>
                  <td className="r num">{n0(x.ship)}</td>
                  <td className="r num font-bold text-[#d64541]">{n0(dl.behind)}</td>
                  <td><span className="delaytag">{dl.notStarted ? '미출하 · ' : ''}{dl.days}일 지연{dl.pastLast ? ' · 막탕 지남' : ''}</span></td>
                  <td className="r num">{n0(x.stock)}</td>
                  <td className="font-medium text-[var(--green)]">{nextShipLabel(x)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-[var(--muted)]">지연된 배치가 없습니다.</p>
      )}
    </Card>
  );
}

/** 출하계획 기사님용 표: 이번 주 / 다음 주 */
function DriverWeek({ now, go }: { now: string; go: (v: string) => void }) {
  const { weeks } = useStore();
  const [next, setNext] = useState(false);
  const sun = addDays(weekStart(now), next ? 7 : 0);
  const wk = weeks[sun];
  const name = weekName(sun);
  return (
    <Card
      title={<span>출하계획 (기사님용) <span className="text-[13px] font-normal text-[var(--muted)]">{name.label} · {md(sun)}~{md(addDays(sun, 6))}</span></span>}
      right={
        <span className="flex items-center gap-2">
          <span className="seg">
            <button type="button" className={!next ? 'on' : ''} onClick={() => setNext(false)}>이번 주</button>
            <button type="button" className={next ? 'on' : ''} onClick={() => setNext(true)}>다음 주</button>
          </span>
          <button className="link" onClick={() => go('confirm')}>출하계획 →</button>
        </span>
      }
    >
      {wk ? <SheetPreview wk={wk} label={name.label} /> : <p className="text-sm text-[var(--muted)]">이 주 출하계획이 아직 없습니다.</p>}
    </Card>
  );
}
