"""경기북부 사육현황 엑셀 → 대시보드 로트(JSON) 변환.

사용: python3 -I scripts/import_xlsx.py <xlsx경로> <출력폴더>
엑셀의 재고/손실/출하 합계와 변환 결과가 같은지 검증한 뒤 lots/*.json 을 씁니다.
"""
import datetime as dt
import json
import os
import re
import sys

import openpyxl
from openpyxl.utils import column_index_from_string as ci

SHEET = '경기북부'
SHIP_TYPES = ['이동·공제', '종돈', '내부', '외부']
MONTH_BLOCKS = [('AS', '2025-12-31', '2025년 합계')] + [
    (col, None, f'{m}월 합계') for m, col in zip(range(1, 12), ['AX', 'BC', 'BH', 'BM', 'BR', 'BW', 'CB', 'CG', 'CL', 'CQ', 'CV'])
]
DEC_WEEKS = [('DA', '2026-12-05'), ('DF', '2026-12-12'), ('DK', '2026-12-19'), ('DP', '2026-12-26'), ('DU', '2026-12-31')]


def month_end(year, m):
    nxt = dt.date(year + (m == 12), m % 12 + 1, 1)
    return (nxt - dt.timedelta(days=1)).isoformat()


def iso(v):
    if isinstance(v, dt.datetime):
        return v.date().isoformat()
    return None


def txt(v):
    if v is None:
        return ''
    if isinstance(v, dt.datetime):
        return v.date().isoformat()
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def num(v):
    return v if isinstance(v, (int, float)) else 0


def main(path, out):
    wb_v = openpyxl.load_workbook(path, data_only=True)
    ws = wb_v[SHEET]
    c = lambda r, col: ws.cell(r, ci(col)).value

    # 출하계획 열(일별 EV~FB, 주별 FD~HK)의 날짜
    plan_cols = []
    for k in range(ci('EV'), ci('FB') + 1):
        plan_cols.append((k, iso(ws.cell(3, k).value)))
    for k in range(ci('FD'), ci('HK') + 1):
        plan_cols.append((k, iso(ws.cell(4, k).value)))

    lots, errors, seq = [], [], 0
    for r in range(5, ws.max_row + 1):
        in_date = iso(c(r, 'D'))
        if not in_date or not c(r, 'E'):
            continue
        seq += 1
        lid = f'gb-{r:03d}'
        age_txt = txt(c(r, 'K'))
        closed = '종료' in age_txt
        m = re.match(r'(\d+)', age_txt)
        start = dt.date.fromisoformat(in_date)

        losses = []
        for w in range(1, 21):
            v = c(r, openpyxl.utils.get_column_letter(ci('U') + w - 1))
            if num(v):
                # 주차는 일~토 기준, 전입일이 속한 주가 1주차 → 그 주 토요일(오늘 이후면 오늘)로 기록
                sun = start - dt.timedelta(days=(start.weekday() + 1) % 7)
                d = max(min(sun + dt.timedelta(days=(w - 1) * 7 + 6), dt.date.today()), start)
                losses.append({'id': f'l{w}', 'date': d.isoformat(), 'week': w, 'count': num(v), 'kind': '폐사', 'memo': ''})
        for i, col in enumerate(['AO', 'AP'], 1):
            if num(c(r, col)):
                losses.append({'id': f'ins{i}', 'date': '', 'week': 0, 'count': num(c(r, col)), 'kind': '보험차감', 'memo': f'엑셀 보험처리 차감({i})'})

        ships = []
        for col, date, label in MONTH_BLOCKS:
            base = ci(col)
            for t in range(4):
                v = ws.cell(r, base + t).value
                if num(v):
                    d = date or month_end(2026, int(label.split('월')[0]))
                    ships.append({'id': f's{col}{t}', 'date': d, 'type': SHIP_TYPES[t], 'count': num(v), 'memo': f'엑셀 이관 ({label})'})
        for col, date in DEC_WEEKS:
            base = ci(col)
            for t in range(4):
                v = ws.cell(r, base + t).value
                if num(v):
                    ships.append({'id': f's{col}{t}', 'date': date, 'type': SHIP_TYPES[t], 'count': num(v), 'memo': '엑셀 이관 (12월 주별)'})

        plans = []
        for k, d in plan_cols:
            v = ws.cell(r, k).value
            if num(v) and d:
                plans.append({'id': f'p{k}', 'date': d, 'count': num(v)})

        lot = {
            'region': SHEET,
            'order': seq,
            'settleMonth': txt(c(r, 'A')),
            'endDate': txt(c(r, 'B')),
            'groupName': txt(c(r, 'C')),
            'inDate': in_date,
            'farm': txt(c(r, 'E')),
            'barn': txt(c(r, 'F')),
            'vaccines': {'fmd': txt(c(r, 'G')), 'apx': txt(c(r, 'H')), 'prrs': txt(c(r, 'I')), 'deworm': txt(c(r, 'J'))},
            'source': txt(c(r, 'L')),
            'headIn': num(c(r, 'M')),
            'claim': num(c(r, 'N')),
            'inWeight': num(c(r, 'Q')),
            'inAge': num(c(r, 'S')) or None,
            'closed': closed,
            'closedAge': int(m.group(1)) if closed and m else None,
            'adjDays': num(c(r, 'EM')),
            'summerShip': txt(c(r, 'EQ')),
            'memo': '',
            'losses': losses,
            'ships': ships,
            'plans': plans,
            'updatedAt': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),
            'updatedBy': '엑셀 이관',
        }

        # 검증: 엑셀 계산값과 비교
        net = lot['headIn'] - lot['claim']
        loss = sum(x['count'] for x in losses)
        ship = sum(x['count'] for x in ships)
        stock = net - loss - ship
        plan = sum(x['count'] for x in plans)
        for name, mine, xl in [('손실', loss, c(r, 'AQ')), ('출하', ship, c(r, 'EI')), ('재고', stock, c(r, 'EK')), ('계획', plan, c(r, 'HL'))]:
            if abs(mine - num(xl)) > 1e-6:
                errors.append(f'{r}행 {lot["farm"]} {name}: 변환 {mine} / 엑셀 {xl}')
        lots.append((lid, lot))

    os.makedirs(out, exist_ok=True)
    for lid, lot in lots:
        with open(os.path.join(out, f'{lid}.json'), 'w', encoding='utf-8') as f:
            json.dump(lot, f, ensure_ascii=False)
    active = [l for _, l in lots if l['headIn'] - l['claim'] - sum(x['count'] for x in l['losses']) - sum(x['count'] for x in l['ships']) > 0]
    print(f'로트 {len(lots)}개 (재고 있는 로트 {len(active)}개) → {out}')
    print('불일치:', len(errors))
    for e in errors:
        print('  ', e)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
