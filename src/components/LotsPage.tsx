import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { derive, n0, n1, pct } from '../lib/calc';
import { today, ymd } from '../lib/date';
import { Chip } from './ui';

type Filter = 'active' | 'all' | 'closed';

export function LotsPage({ openLot }: { openLot: (id: string) => void }) {
  const { lots, params } = useStore();
  const [filter, setFilter] = useState<Filter>('active');
  const [farm, setFarm] = useState('');
  const [q, setQ] = useState('');
  const now = today();

  const farms = useMemo(() => [...new Set(lots.map((l) => l.farm))], [lots]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return lots
      .map((l) => ({ l, x: derive(l, params, now) }))
      .filter(({ x }) => (filter === 'all' ? true : filter === 'active' ? x.active : !x.active))
      .filter(({ l }) => !farm || l.farm === farm)
      .filter(({ l }) => !s || [l.farm, l.barn, l.groupName, l.source, l.memo].join(' ').toLowerCase().includes(s));
  }, [lots, params, now, filter, farm, q]);

  const tot = rows.reduce(
    (a, { x }) => ({ net: a.net + x.net, loss: a.loss + x.loss, ship: a.ship + x.ship, stock: a.stock + x.stock, exp: a.exp + x.expected, plan: a.plan + x.planTotal }),
    { net: 0, loss: 0, ship: 0, stock: 0, exp: 0, plan: 0 },
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">사육 현황</h1>
          <p className="text-sm text-[var(--muted)]">행을 누르면 손실·출하·계획을 바로 입력할 수 있습니다.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Chip active={filter === 'active'} onClick={() => setFilter('active')}>사육중</Chip>
          <Chip active={filter === 'closed'} onClick={() => setFilter('closed')}>종료</Chip>
          <Chip active={filter === 'all'} onClick={() => setFilter('all')}>전체</Chip>
          <select className="inp w-auto" value={farm} onChange={(e) => setFarm(e.target.value)} aria-label="농가">
            <option value="">모든 농가</option>
            {farms.map((f) => <option key={f}>{f}</option>)}
          </select>
          <input className="inp w-40" placeholder="검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="검색" />
        </div>
      </div>

      <div className="card p-0">
        <div className="scroll">
          <table className="tbl tbl-wide">
            <thead>
              <tr>
                <th>농가</th><th>동</th><th>그룹명</th><th>전입일</th><th className="r">일령</th><th>자돈</th>
                <th className="r">실정산</th><th className="r">평체</th><th className="r">손실</th><th className="r">손실율</th>
                <th className="r">출하</th><th className="r">현재고</th><th className="r">육성율</th><th>첫출하 예상</th>
                <th className="r">출하예상</th><th className="r">계획</th><th className="r">잔여</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ l, x }) => (
                <tr key={l.id} onClick={() => openLot(l.id)} className={`cursor-pointer ${x.active ? '' : 'dim'}`}>
                  <td className="font-medium">{l.farm}</td>
                  <td>{l.barn}</td>
                  <td className="text-[13px] text-[var(--muted)]">{l.groupName}</td>
                  <td>{ymd(l.inDate)}</td>
                  <td className="r num">{x.age}{l.closed && <span className="ml-1 text-[12px] text-[var(--muted)]">종료</span>}</td>
                  <td>{l.source}</td>
                  <td className="r num">{n0(x.net)}</td>
                  <td className="r num">{n1(x.avgW)}</td>
                  <td className="r num">{n0(x.loss)}</td>
                  <td className={`r num ${x.lossRate > 1 - params.survivalCut ? 'warn' : ''}`}>{pct(x.lossRate)}</td>
                  <td className="r num">{n0(x.ship)}</td>
                  <td className="r num font-semibold">{n0(x.stock)}</td>
                  <td className="r num">{pct(x.survival)}</td>
                  <td>{x.active ? ymd(x.firstShip) : ''}</td>
                  <td className="r num">{x.active ? n0(x.expected) : ''}</td>
                  <td className="r num">{x.planTotal ? n0(x.planTotal) : ''}</td>
                  <td className={`r num ${Math.round(x.remain) < 0 ? 'warn' : ''}`}>{x.active || x.planTotal ? n0(x.remain) : ''}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={17} className="py-10 text-center text-[var(--muted)]">조건에 맞는 로트가 없습니다.</td></tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={6}>합계 {rows.length}개 로트</td>
                  <td className="r num">{n0(tot.net)}</td><td />
                  <td className="r num">{n0(tot.loss)}</td>
                  <td className="r num">{pct(tot.net ? tot.loss / tot.net : 0)}</td>
                  <td className="r num">{n0(tot.ship)}</td>
                  <td className="r num">{n0(tot.stock)}</td>
                  <td className="r num">{pct(tot.net ? (tot.ship + tot.stock) / tot.net : 0)}</td>
                  <td />
                  <td className="r num">{n0(tot.exp)}</td>
                  <td className="r num">{n0(tot.plan)}</td>
                  <td className="r num">{n0(tot.exp - tot.plan)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
