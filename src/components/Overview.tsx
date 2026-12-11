import { useMemo } from 'react';
import { useStore } from '../lib/store';
import { derive, lotLabel, n0, pct } from '../lib/calc';
import { addDays, diffDays, md, today, weekStart, weekday, ymd } from '../lib/date';
import { BarList, Card, Kpi } from './ui';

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
    return { active, stock, surv, shipMonth, lossWeek, planByDay, farms, shipByMonth, upcoming };
  }, [lots, params, now, month]);

  const plan7 = d.planByDay.reduce((s, p) => s + p.count, 0);
  const maxPlan = Math.max(1, ...d.planByDay.map((p) => p.count));

  return (
    <div className="flex flex-col gap-5">
      <div className="hero">
        <div className="flex flex-col justify-between gap-6">
          <div>
            <p className="text-sm font-medium opacity-70">경기북부 · {ymd(now)} 기준</p>
            <h1 className="mt-2 text-[clamp(30px,5vw,48px)] leading-[1.05] font-bold tracking-tight">
              현재고 <span className="num">{n0(d.stock)}</span>두,
              <br />
              {d.farms.length}개 농가 {d.active.length}개 로트 사육 중
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-dark" onClick={() => go('entry')}>손실·출하 입력</button>
            <button className="btn btn-line" onClick={() => go('plan')}>출하계획 보기</button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Kpi label="사육중 평균 육성율" value={pct(d.surv)} note={`기준 ${pct(params.survivalCut, 0)}`} />
          <Kpi label="이번 주 손실 (일~토)" value={n0(d.lossWeek)} unit="두" />
          <Kpi label={`${Number(month.slice(5))}월 출하 실적`} value={n0(d.shipMonth)} unit="두" />
          <Kpi label="향후 7일 출하계획" value={n0(plan7)} unit="두" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="향후 7일 출하계획" right={<button className="link" onClick={() => go('plan')}>계획 편집 →</button>}>
          <div className="grid grid-cols-7 items-end gap-2" style={{ height: 170 }}>
            {d.planByDay.map((p) => (
              <div key={p.day} className="flex h-full flex-col items-center justify-end gap-1" title={`${md(p.day)}(${weekday(p.day)}) ${p.count}두`}>
                <span className="num text-sm">{p.count ? n0(p.count) : ''}</span>
                <span className="w-full max-w-10 rounded-t-[4px] bg-[var(--bar)]" style={{ height: `${(p.count / maxPlan) * 110}px`, minHeight: p.count ? 4 : 0 }} />
                <span className={`text-[13px] ${p.day === now ? 'font-bold' : 'text-[var(--muted)]'}`}>{md(p.day)}<br />{weekday(p.day)}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="농가별 현재고">
          {d.farms.length ? <BarList rows={d.farms} unit="두" onPick={() => go('lots')} /> : <p className="text-sm text-[var(--muted)]">사육 중인 로트가 없습니다.</p>}
        </Card>
      </div>

      <Card title="첫출하 예상일 순 — 사육 중인 로트" right={<button className="link" onClick={() => go('lots')}>전체 현황 →</button>}>
        <div className="scroll">
          <table className="tbl stack">
            <thead>
              <tr>
                <th>농가 · 동</th><th>전입일</th><th className="r">일령</th><th className="r">현재고</th><th className="r">육성율</th><th>첫출하 예상</th><th className="r">출하예상</th><th className="r">계획</th><th className="r">잔여</th>
              </tr>
            </thead>
            <tbody>
              {d.upcoming.map(({ l, x }) => {
                const dd = diffDays(now, x.firstShip);
                return (
                  <tr key={l.id} onClick={() => openLot(l.id)} className="cursor-pointer">
                    <td className="font-medium">{lotLabel(l)}</td>
                    <td>{ymd(l.inDate)}</td>
                    <td className="r num">{x.age}</td>
                    <td className="r num">{n0(x.stock)}</td>
                    <td className={`r num ${x.survival < params.survivalCut ? 'warn' : ''}`}>{pct(x.survival)}</td>
                    <td>{ymd(x.firstShip)} <span className={`tag ${dd <= 0 ? 'tag-hot' : dd <= 14 ? 'tag-soon' : ''}`}>{dd <= 0 ? '출하기' : `D-${dd}`}</span></td>
                    <td className="r num">{n0(x.expected)}</td>
                    <td className="r num">{n0(x.planTotal)}</td>
                    <td className={`r num ${Math.round(x.remain) < 0 ? 'warn' : ''}`}>{n0(x.remain)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={`${now.slice(0, 4)}년 월별 출하 실적`}>
        <BarList rows={d.shipByMonth} unit="두" />
      </Card>
    </div>
  );
}
