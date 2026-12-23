import type { LotRec, Vaccines } from '../types';
import { addDays, isDate, md, weekSat, weekStart, weekSun } from './date';

/** 접종 일정: APX 전입 2주차, 구충 전입 후 40일, 구제역 전입 후 50일, PRRS 는 날짜만 기록 */
export const VAX: { key: keyof Vaccines; label: string; rule: string; due: (inDate: string) => string | null }[] = [
  { key: 'apx', label: 'APX', rule: '전입 2주차', due: (d) => weekSun(d, 2) },
  { key: 'prrs', label: 'PRRS', rule: '', due: () => null },
  { key: 'deworm', label: '구충', rule: '전입 후 40일', due: (d) => addDays(d, 40) },
  { key: 'fmd', label: '구제역', rule: '전입 후 50일', due: (d) => addDays(d, 50) },
];

/** 예정 표시: APX 는 2주차(일~토) 기간, 나머지는 날짜 */
export function dueLabel(key: keyof Vaccines, inDate: string) {
  const v = VAX.find((x) => x.key === key)!;
  const d = v.due(inDate);
  if (!d) return '';
  return key === 'apx' ? `${md(weekSun(inDate, 2))}~${md(weekSat(inDate, 2))}` : md(d);
}

/** '12/14', '12.14', '1214', '2026-12-14' → YYYY-MM-DD. 연도는 기준일(전입일)에서 가까운 쪽. 빈 값 '', 못 읽으면 null */
export function parseDay(v: string, near: string): string | null {
  const t = v.trim();
  if (!t) return '';
  if (isDate(t)) return t;
  // 월/일만 쓴 경우를 먼저 봄 (12/31이 「2012년 3월 1일」로 읽히지 않게)
  const m = t.match(/^()(\d{1,2})[-./]?(\d{1,2})$/) ?? t.match(/^(\d{2}|\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
  if (!m) return null;
  const mo = Number(m[2]);
  const da = Number(m[3]);
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  if (m[1]) return `${m[1].length === 2 ? `20${m[1]}` : m[1]}-${p(mo)}-${p(da)}`;
  const y = Number(near.slice(0, 4));
  const cands = [y - 1, y, y + 1].map((yy) => `${yy}-${p(mo)}-${p(da)}`);
  const dist = (s: string) => Math.abs(new Date(s).getTime() - new Date(near).getTime());
  return cands.sort((a, b) => dist(a) - dist(b))[0];
}

/** 이번 주(일~토)에 예정이거나, 예정이 지났는데 아직 기록이 없는 로트 */
export function weekVax(lots: { l: LotRec; active: boolean }[], key: keyof Vaccines, now: string) {
  const ws = weekStart(now);
  const we = addDays(ws, 6);
  const v = VAX.find((x) => x.key === key)!;
  return lots
    .filter((r) => r.active)
    .map(({ l }) => {
      const due = v.due(l.inDate)!;
      const done = l.vaccines[key] || '';
      const dueWeek = weekStart(due) === ws;
      const late = !done && due < ws && due >= addDays(ws, -21);
      return { l, due, done, dueWeek, late };
    })
    .filter((r) => r.dueWeek || r.late)
    .filter((r) => r.due <= we)
    .sort((a, b) => a.due.localeCompare(b.due));
}

export type VaxStatus = 'late' | 'week' | 'later' | 'nodate';

/** 사육 중인 로트 중 아직 기록(날짜 또는 x)이 없는 접종. 지남 → 이번 주 → 이후 → 일정 없음 순 */
export function pendingVax(lots: { l: LotRec; active: boolean }[], key: keyof Vaccines, now: string) {
  const v = VAX.find((x) => x.key === key)!;
  const ws = weekStart(now);
  const order: Record<VaxStatus, number> = { late: 0, week: 1, later: 2, nodate: 3 };
  return lots
    .filter((r) => r.active && !r.l.vaccines[key])
    .map(({ l }) => {
      const due = v.due(l.inDate);
      const deadline = due && key === 'apx' ? weekSat(l.inDate, 2) : due; // APX 는 2주차 토요일까지
      const status: VaxStatus = !due || !deadline ? 'nodate' : deadline < now ? 'late' : weekStart(due) <= ws ? 'week' : 'later';
      const days = deadline ? Math.round((new Date(now).getTime() - new Date(deadline).getTime()) / 86400000) : 0;
      return { l, due, deadline, status, days };
    })
    .sort((a, b) => order[a.status] - order[b.status] || (a.due || a.l.inDate).localeCompare(b.due || b.l.inDate));
}
