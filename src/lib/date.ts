const pad = (n: number) => String(n).padStart(2, '0');

export const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parse(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export const today = () => fmt(new Date());

export const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return fmt(d);
};

export const diffDays = (from: string, to: string) =>
  Math.round((parse(to).getTime() - parse(from).getTime()) / 86400000);

const WD = ['일', '월', '화', '수', '목', '금', '토'];
export const weekday = (s: string) => WD[parse(s).getDay()];

/** 12/13 형식 */
export const md = (s: string) => (s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}` : '');
/** 26.12.13 형식 */
export const ymd = (s: string) => (s ? `${s.slice(2, 4)}.${s.slice(5, 7)}.${s.slice(8, 10)}` : '');

/** 해당 날짜가 속한 주의 일요일 */
export const weekStart = (s: string) => addDays(s, -parse(s).getDay());

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
