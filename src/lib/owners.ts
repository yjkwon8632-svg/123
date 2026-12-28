/** 담당자별 농가 (「원료돈_수급회의」 파일의 담당자 칸 기준). 여기에 없는 농가는 「기타」 */
export const OWNERS: { name: string; farms: string[] }[] = [
  { name: '권영제', farms: ['한국', '형제파주', '고도', 'JB행복', '무리울', '복돈'] },
  { name: '심유선', farms: ['초록팜', '현대포천', '파파1', '파파2'] },
];
export const ownerOf = (farm: string) => OWNERS.find((o) => o.farms.includes(farm))?.name ?? '기타';
/** 농가 목록을 담당자 순서로 묶음 (담당 안의 순서는 OWNERS 순서) */
export function groupByOwner(farms: string[]) {
  const names = [...OWNERS.map((o) => o.name), '기타'];
  return names
    .map((name) => {
      const order = OWNERS.find((o) => o.name === name)?.farms ?? [];
      const fs = farms.filter((f) => ownerOf(f) === name).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
      return { name, farms: fs };
    })
    .filter((g) => g.farms.length);
}
