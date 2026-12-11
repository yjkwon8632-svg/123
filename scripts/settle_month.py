"""엑셀 A열 '정산' 값(예: 6월, 10, 12,1월)을 사육비 정산월 YYYY-MM 과 정산 완료 여부로 변환.

연도는 엑셀에 없으므로 '전입일 + 90일 이후 처음 오는 그 달'로 정합니다.
정산 완료 = 정산월이 있고, 재고가 0이며, 정산월이 이번 달보다 이전.
"""
import datetime as dt
import re


def infer_month(raw: str, in_date: str) -> str:
    nums = re.findall(r'\d+', raw or '')
    if not nums:
        return ''
    m = int(nums[-1])
    if not 1 <= m <= 12:
        return ''
    lo = dt.date.fromisoformat(in_date) + dt.timedelta(days=90)
    y = lo.year if m >= lo.month else lo.year + 1
    return f'{y}-{m:02d}'


def settle_fields(lot: dict, this_month: str) -> dict:
    raw = lot.get('settleMonthRaw', lot.get('settleMonth', ''))
    if re.fullmatch(r'\d{4}-\d{2}', raw or ''):
        return {}
    month = infer_month(raw, lot['inDate'])
    net = lot['headIn'] - lot['claim']
    stock = net - sum(x['count'] for x in lot['losses']) - sum(x['count'] for x in lot['ships'])
    return {'settleMonthRaw': raw, 'settleMonth': month, 'settled': bool(month) and stock <= 0 and month < this_month}
