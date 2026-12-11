import { addDays, diffDays, md, weekStart } from './date';

/**
 * 엑셀 시트 이름과 같은 주차 이름: 그 주 일요일이 속한 달 기준, 1일이 들어 있는 주가 1주.
 * 2026-12-13 → 12월 3주 (12.3주(13-19)), 2026-11-29 → 11월 5주
 */
export function weekName(sun: string) {
  const month = Number(sun.slice(5, 7));
  const first = weekStart(`${sun.slice(0, 7)}-01`);
  const n = diffDays(first, sun) / 7 + 1;
  return { month, n, label: `${month}월 ${n}주`, ym: sun.slice(0, 7) };
}

export const weekRange = (sun: string) => `${md(sun)}(일) ~ ${md(addDays(sun, 6))}(토)`;

export const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
