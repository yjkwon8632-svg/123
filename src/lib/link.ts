import type { LotRec, Params, ShipEntry, ShipResult } from '../types';

/** 출하실적 → 사육현황 출하 기록 (선입선출) */
export const RS = 'rs_';
export const shipIdOf = (rowId: string, k: number) => `${RS}${rowId}_${k}`;
const ownerOf = (shipId: string, ids: Set<string>) => {
  if (!shipId.startsWith(RS)) return null;
  const id = shipId.slice(RS.length, shipId.lastIndexOf('_'));
  return ids.has(id) ? id : null;
};
export const keyOf = (r: ShipResult) => `${r.farm.trim()}|${r.head ?? ''}`;
const sum = (xs: { count: number }[]) => xs.reduce((s, x) => s + (Number(x.count) || 0), 0);

/** 가장 오래된 구간의 재고가 이 두수 이하이면 (약 2차) 물어봄 */
export const askCut = (p: Params) => (p.truckSize || 60) + 20;

/** 이 달 줄들의 연결(구간 배정)을 다시 계산. 이 달 줄이 만든 출하 기록은 빼고 재고를 셈 */
export function planLinks(rows: ShipResult[], lots: LotRec[], p: Params): ShipResult[] {
  const ids = new Set(rows.map((r) => r.id));
  const stock = new Map<string, number>();
  for (const l of lots) {
    const ships = l.ships.filter((s) => !ownerOf(s.id, ids));
    stock.set(l.id, (l.headIn || 0) - (l.claim || 0) - sum(l.losses) - sum(ships));
  }
  const out = new Map<string, ShipResult>();
  // 직접 정한 줄, 이미 자동으로 넣은 줄은 그대로 둠 (두수·농장이 그대로일 때만).
  // 다른 줄을 고쳐도 지난 출하가 다시 「구간 확인」으로 바뀌지 않게
  for (const r of rows) {
    const kept = r.link === 'set' || (r.link === 'auto' && (r.alloc?.length ?? 0) > 0);
    if (kept && r.allocKey === keyOf(r)) {
      for (const a of r.alloc ?? []) stock.set(a.lot, (stock.get(a.lot) ?? 0) - a.count);
      out.set(r.id, r);
    }
  }
  const cut = askCut(p);
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    if (out.has(r.id)) continue;
    if (!r.link || r.link === 'none') { out.set(r.id, r); continue; }
    const farm = r.farm.trim();
    const head = r.head || 0;
    const cands = lots
      .filter((l) => l.region === '경기북부' && l.farm === farm && !l.settled && (stock.get(l.id) ?? 0) > 0)
      .sort((a, b) => a.inDate.localeCompare(b.inDate) || (a.order ?? 0) - (b.order ?? 0));
    if (!farm || head <= 0 || !cands.length) { out.set(r.id, { ...r, link: 'auto', alloc: [], allocKey: keyOf(r) }); continue; }
    // 선입선출 제안
    const alloc: { lot: string; count: number }[] = [];
    let left = head;
    for (const l of cands) {
      if (left <= 0) break;
      const take = Math.min(left, stock.get(l.id) ?? 0);
      if (take > 0) { alloc.push({ lot: l.id, count: take }); left -= take; }
    }
    const total = cands.reduce((s, l) => s + (stock.get(l.id) ?? 0), 0);
    // 정산 끝난 구간은 연결하지 않음
    const ask = (cands.length > 1 && (stock.get(cands[0].id) ?? 0) <= cut) || head > total;
    for (const a of alloc) stock.set(a.lot, (stock.get(a.lot) ?? 0) - a.count);
    out.set(r.id, { ...r, link: ask ? 'ask' : 'auto', alloc, allocKey: keyOf(r) });
  }
  return rows.map((r) => out.get(r.id) ?? r);
}

/** 연결 결과대로 고칠 구간들의 출하 기록 (바뀐 구간만) */
export function shipPatches(before: ShipResult[], after: ShipResult[], lots: LotRec[]) {
  const ids = new Set([...before, ...after].map((r) => r.id));
  const want = new Map<string, ShipEntry[]>();
  for (const r of after) {
    if (r.link !== 'auto' && r.link !== 'set') continue;
    (r.alloc ?? []).forEach((a, k) => {
      if (a.count <= 0) return;
      const list = want.get(a.lot) ?? [];
      list.push({ id: shipIdOf(r.id, k), date: r.date, type: '내부', count: a.count, memo: `출하실적 ${r.plant || ''}`.trim() });
      want.set(a.lot, list);
    });
  }
  const patches: { id: string; ships: ShipEntry[] }[] = [];
  for (const l of lots) {
    const mine = l.ships.filter((s) => ownerOf(s.id, ids));
    const next = want.get(l.id) ?? [];
    const same = mine.length === next.length && next.every((n) => mine.some((m) => m.id === n.id && m.date === n.date && m.count === n.count && m.type === n.type && m.memo === n.memo));
    if (same) continue;
    patches.push({ id: l.id, ships: [...l.ships.filter((s) => !ownerOf(s.id, ids)), ...next] });
  }
  return patches;
}
