import { addDays, md, weekStart } from './date';

/**
 * 주차 이름: 그 주 수요일이 속한 달 기준(평일이 더 많은 달), 그 달 첫 수요일이 든 주가 1주.
 * 원료돈 출하계획표와 같음: 2026-11-29 주 → 12월 1주(4일), 2026-12-13 → 12월 3주, 2026-12-27 → 12월 5주(4일)
 */
export function weekName(sun: string) {
  const wed = addDays(sun, 3);
  const ym = wed.slice(0, 7);
  const month = Number(wed.slice(5, 7));
  // 주차 번호: 그 달 1일(첫 평일)이 든 주가 1주 (원료돈 수급회의·주간물류계획표와 같음)
  const k = planWeeks(ym).findIndex((w) => w.sun === sun);
  const n = k >= 0 ? k + 1 : Math.floor((Number(wed.slice(8, 10)) - 1) / 7) + 1;
  return { month, n, label: `${month}월 ${n}주`, ym };
}

/** 그 달(ym)에 속한 주들의 일요일 목록 */
export function monthWeeks(ym: string) {
  const out: string[] = [];
  let sun = weekStart(`${ym}-01`);
  if (weekName(sun).ym !== ym) sun = addDays(sun, 7);
  while (weekName(sun).ym === ym) { out.push(sun); sun = addDays(sun, 7); }
  return out;
}

/** 공휴일 (대체공휴일 포함). 해마다 확인해서 추가 */
const HOLIDAYS = new Set([
  '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-03-02', '2026-05-05', '2026-05-25', '2026-06-03',
  '2026-08-17', '2026-09-24', '2026-09-25', '2026-10-05', '2026-10-09', '2026-12-25',
  '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-01', '2027-05-05', '2027-05-13', '2027-08-16',
  '2027-09-14', '2027-09-15', '2027-09-16', '2027-10-04', '2027-10-11', '2027-12-27',
]);

export const isHoliday = (d: string) => HOLIDAYS.has(d);

/** 그 주 출하일 수: 월~금 중 그 달에 속하고 공휴일이 아닌 날 */
export function workDays(sun: string) {
  const { ym } = weekName(sun);
  let n = 0;
  for (let i = 1; i <= 5; i++) {
    const d = addDays(sun, i);
    if (d.slice(0, 7) === ym && !HOLIDAYS.has(d)) n++;
  }
  return n;
}

/** 그 주에서 ym 달에 속한 출하일 수 (월~금, 공휴일 제외) */
export function workDaysIn(sun: string, ym: string) {
  let n = 0;
  for (let i = 1; i <= 5; i++) {
    const d = addDays(sun, i);
    if (d.slice(0, 7) === ym && !HOLIDAYS.has(d)) n++;
  }
  return n;
}

/**
 * 원료돈 수급계획표의 달별 주 칸: 그 달 평일(월~금)이 하루라도 든 주.
 * 달이 걸친 주는 두 달에 모두 나옴 (예: 12/27 주 = 12월 5주(4일) · 1월 1주(0일)).
 */
export function planWeeks(ym: string) {
  const out: { key: string; ym: string; sun: string; n: number; days: number }[] = [];
  const first = `${ym}-01`;
  for (let sun = weekStart(first); ; sun = addDays(sun, 7)) {
    const wd = [1, 2, 3, 4, 5].map((i) => addDays(sun, i));
    if (wd[0].slice(0, 7) > ym) break;
    if (!wd.some((d) => d.slice(0, 7) === ym)) continue;
    const days = workDaysIn(sun, ym);
    // 1일이 든 주라도 이 달 영업일이 0이면 (예: 2027-01, 1/1 휴일·1/2 토) 이 달 주로 세지 않음 → 다음 주가 1주
    if (!out.length && days === 0) continue;
    out.push({ key: `${ym}|${sun}`, ym, sun, n: out.length + 1, days });
  }
  return out;
}

export const addMonths = (ym: string, k: number) => {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7)) - 1 + k;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12 + 1;
  return `${yy}-${String(mm).padStart(2, '0')}`;
};

export const weekRange = (sun: string) => `${md(sun)}(일) ~ ${md(addDays(sun, 6))}(토)`;

export const DAYS = ['일', '월', '화', '수', '목', '금', '토'];



/** 주 칸에 적을 날짜: 일요일이 앞 달이면 이 주가 속한 달(수요일 기준)의 1일 (예: 2027-01-31 주 → 2/1) */
export const weekLabelDay = (sun: string) => {
  const { ym } = weekName(sun);
  return sun.slice(0, 7) === ym ? sun : `${ym}-01`;
};
