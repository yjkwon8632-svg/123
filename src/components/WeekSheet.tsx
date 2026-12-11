import type { ReactNode } from 'react';
import { n0 } from '../lib/calc';
import { DAYS } from '../lib/week';
import { SHIP_VENDORS } from '../types';
import type { MoveRow, ShipRow } from '../types';
import { CommitInput, ConfirmButton } from './ui';

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^\d.-]/g, '')) || 0);
const sum = (xs: { plan: number | null }[]) => xs.reduce((s, x) => s + (x.plan || 0), 0);
const dash = (n: number) => (n ? n0(n) : '-');
const VEN_CLASS: Record<string, string> = { 농가축산: 'v-ng', 비앤피: 'v-bnp', 에이스푸드림: 'v-ace' };

type Props = {
  days: string[];
  rows: ShipRow[];
  moves: MoveRow[];
  truck: number;
  setRow: (id: string, p: Partial<ShipRow>) => void;
  addRow: (date: string, p: Partial<ShipRow>) => void;
  delRow: (id: string) => void;
  setMove: (id: string, p: Partial<MoveRow>) => void;
  addMove: (date: string, p: Partial<MoveRow>) => void;
  delMove: (id: string) => void;
};

/** 엑셀 「주간물류계획표」 모양: 왼쪽 출하 · 오른쪽 분양, 요일마다 줄 + 합계 줄 */
export function WeekSheet(p: Props) {
  // 출하·분양 두 표의 요일 줄을 맞추려고 같은 줄 수를 씀 (적힌 줄 + 빈 줄 1, 최소 2)
  const lines = Object.fromEntries(p.days.map((d) => [d, Math.max(2, Math.max(p.rows.filter((r) => r.date === d).length, p.moves.filter((r) => r.date === d).length) + 1)]));
  return (
    <div className="wsheet-wrap">
      <div className="wsheet-head">
        <h2>※ 주 간 물 류 계 획 표 ※</h2>
        <div className="wsheet-legend">
          {SHIP_VENDORS.map((v) => <span key={v} className={VEN_CLASS[v]}>{v}</span>)}
        </div>
      </div>
      <div className="wsheet-grid">
        <ShipTable {...p} lines={lines} />
        <MoveTable {...p} lines={lines} />
      </div>
    </div>
  );
}

function DayRows({ d, i, n, children, total }: { d: string; i: number; n: number; children: ReactNode[]; total: number }) {
  return (
    <tbody className={i === 0 || i === 6 ? 'weekend' : ''}>
      {children.map((c, j) => (
        <tr key={j}>
          {j === 0 && (
            <td rowSpan={n} className="ws-day">
              <b>{DAYS[i]}</b>
              <span>{Number(d.slice(8, 10))}일</span>
            </td>
          )}
          {c}
        </tr>
      ))}
      <tr className="ws-sum">
        <td>합계</td>
        <td />
        <td className="ws-n">{dash(total)}</td>
        <td colSpan={4} />
      </tr>
    </tbody>
  );
}

function ShipTable({ days, rows, truck, setRow, addRow, delRow, lines: count }: Props & { lines: Record<string, number> }) {
  const total = sum(rows);
  return (
    <table className="wsheet">
      <colgroup>
        <col style={{ width: 46 }} /><col /><col style={{ width: 54 }} /><col style={{ width: 52 }} /><col style={{ width: 96 }} /><col style={{ width: '22%' }} /><col style={{ width: 22 }} />
      </colgroup>
      <thead>
        <tr><th rowSpan={2}>일자</th><th colSpan={6} className="ws-title">출 하</th></tr>
        <tr><th>농 가</th><th>두수</th><th>출하처</th><th>기타(업체)</th><th>참고</th><th /></tr>
      </thead>
      {days.map((d, i) => {
        const rs = rows.filter((r) => r.date === d);
        const lines = rs.map((r) => (
          <>
            <td className={`ws-in ${VEN_CLASS[r.vendor] ?? ''}`}><CommitInput value={r.farm} list="farm-list" onCommit={(v) => setRow(r.id, { farm: v.trim() })} aria-label="농가" /></td>
            <td className={`ws-in ${VEN_CLASS[r.vendor] ?? ''} ${r.plan != null && r.plan !== truck ? 'red' : ''}`}><CommitInput type="number" value={r.plan ?? ''} onCommit={(v) => setRow(r.id, { plan: num(v) })} aria-label="두수" /></td>
            <td className={`ws-in ${VEN_CLASS[r.vendor] ?? ''}`}><CommitInput value={r.dest} onCommit={(v) => setRow(r.id, { dest: v.trim() })} aria-label="출하처" /></td>
            <td className={`ws-in ${VEN_CLASS[r.vendor] ?? ''}`}>
              <select className="inp" value={r.vendor} onChange={(e) => setRow(r.id, { vendor: e.target.value })} aria-label="업체">
                {[...new Set([...SHIP_VENDORS, r.vendor])].filter(Boolean).map((v) => <option key={v}>{v}</option>)}
              </select>
            </td>
            <td className={`ws-in ${VEN_CLASS[r.vendor] ?? ''} ${r.note.includes('막탕') ? 'red' : ''}`}><CommitInput value={r.note} onCommit={(v) => setRow(r.id, { note: v })} aria-label="참고" /></td>
            <td className="ws-x"><ConfirmButton className="ws-del" armedLabel="?" onConfirm={() => delRow(r.id)}>×</ConfirmButton></td>
          </>
        ));
        // 빈 줄: 아무 칸이나 적으면 새 줄이 됩니다
        while (lines.length < count[d]) lines.push(
          <>
            <td className="ws-in ws-new"><CommitInput value="" list="farm-list" onCommit={(v) => v.trim() && addRow(d, { farm: v.trim() })} aria-label="새 줄 농가" /></td>
            <td className="ws-in ws-new"><CommitInput type="number" value="" onCommit={(v) => v.trim() && addRow(d, { plan: num(v) })} aria-label="새 줄 두수" /></td>
            <td className="ws-in ws-new" /><td className="ws-in ws-new" />
            <td className="ws-in ws-new"><CommitInput value="" onCommit={(v) => v.trim() && addRow(d, { note: v })} aria-label="새 줄 참고" /></td>
            <td />
          </>,
        );
        return <DayRows key={d} d={d} i={i} n={lines.length} total={sum(rs)}>{lines}</DayRows>;
      })}
      <tfoot>
        <tr><td /><td>출하계</td><td className="ws-n">{dash(total)}</td><td colSpan={4} /></tr>
      </tfoot>
    </table>
  );
}

function MoveTable({ days, moves, setMove, addMove, delMove, lines: count }: Props & { lines: Record<string, number> }) {
  const total = sum(moves);
  return (
    <table className="wsheet">
      <colgroup>
        <col style={{ width: 46 }} /><col /><col style={{ width: 58 }} /><col /><col style={{ width: 60 }} /><col style={{ width: '22%' }} /><col style={{ width: 22 }} />
      </colgroup>
      <thead>
        <tr><th rowSpan={2}>일자</th><th colSpan={6} className="ws-title">분 양</th></tr>
        <tr><th>자돈농장</th><th>두수</th><th>비육농장</th><th>기타</th><th>참고</th><th /></tr>
      </thead>
      {days.map((d, i) => {
        const rs = moves.filter((r) => r.date === d);
        const lines = rs.map((r) => (
          <>
            <td className="ws-in"><CommitInput value={r.source} list="source-list" onCommit={(v) => setMove(r.id, { source: v.trim() })} aria-label="자돈농장" /></td>
            <td className="ws-in"><CommitInput type="number" value={r.plan ?? ''} onCommit={(v) => setMove(r.id, { plan: num(v) })} aria-label="두수" /></td>
            <td className="ws-in"><CommitInput value={r.farm} list="farm-list" onCommit={(v) => setMove(r.id, { farm: v.trim() })} aria-label="비육농장" /></td>
            <td className="ws-in"><CommitInput value={r.barn} onCommit={(v) => setMove(r.id, { barn: v.trim() })} aria-label="기타" /></td>
            <td className="ws-in"><CommitInput value={r.note} onCommit={(v) => setMove(r.id, { note: v })} aria-label="참고" /></td>
            <td className="ws-x"><ConfirmButton className="ws-del" armedLabel="?" onConfirm={() => delMove(r.id)}>×</ConfirmButton></td>
          </>
        ));
        while (lines.length < count[d]) lines.push(
          <>
            <td className="ws-in ws-new"><CommitInput value="" list="source-list" onCommit={(v) => v.trim() && addMove(d, { source: v.trim() })} aria-label="새 줄 자돈농장" /></td>
            <td className="ws-in ws-new"><CommitInput type="number" value="" onCommit={(v) => v.trim() && addMove(d, { plan: num(v) })} aria-label="새 줄 두수" /></td>
            <td className="ws-in ws-new"><CommitInput value="" list="farm-list" onCommit={(v) => v.trim() && addMove(d, { farm: v.trim() })} aria-label="새 줄 비육농장" /></td>
            <td className="ws-in ws-new" />
            <td className="ws-in ws-new"><CommitInput value="" onCommit={(v) => v.trim() && addMove(d, { note: v })} aria-label="새 줄 참고" /></td>
            <td />
          </>,
        );
        return <DayRows key={d} d={d} i={i} n={lines.length} total={sum(rs)}>{lines}</DayRows>;
      })}
      <tfoot>
        <tr><td /><td>출하계</td><td className="ws-n">{dash(total)}</td><td colSpan={4} /></tr>
      </tfoot>
    </table>
  );
}
