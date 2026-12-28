import { Fragment, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { n0 } from '../lib/calc';
import { addDays, md, today } from '../lib/date';
import { addMonths } from '../lib/week';
import { calcRaw, planMonths } from '../lib/rawplan';
import { OWNERS, groupByOwner, ownerOf } from '../lib/owners';
import { Card, CommitInput } from './ui';
import { downloads, saveFile } from '../lib/share';

type Mode = 'cmp' | 'mine' | 'calc';
const MODES: { id: Mode; label: string }[] = [
  { id: 'cmp', label: '비교' },
  { id: 'calc', label: '클로드 계획' },
  { id: 'mine', label: '내 계획 입력' },
];
const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^\d.-]/g, '')) || 0);
const blank = (n: number) => (n ? n0(n) : '');

/** 원료돈계획 업무: 경기북부 농가별 주간 원료돈 수급계획 (이번 달 + 두 달) */
export function RawPlanPage() {
  const { lots, params, loaded, raws, setRawCell } = useStore();
  const now = today();
  const [start, setStart] = useState(now.slice(0, 7));
  const [mode, setMode] = useState<Mode>('cmp');
  const months = useMemo(() => planMonths(start, 3), [start]);
  const calc = useMemo(() => calcRaw(lots, params, now), [lots, params, now]);

  const mine = (farm: string, ym: string, sun: string) => raws[ym]?.cells[farm]?.[sun] ?? null;
  const curYm = now.slice(0, 7);
  // 고정한 달(제출하는 날 Claude 에게 '○월 고정해줘'라고 하면 고정)은 그 값, 나머지는 사육현황으로 실시간 계산
  const fixed = (ym: string) => !!raws[ym]?.calcSnap;
  const liveOf = (farm: string, key: string) => calc.cells.get(farm)?.get(key) ?? 0;
  const cv = (farm: string, key: string) => {
    const [ym, sun] = key.split('|');
    return fixed(ym) ? raws[ym]!.calcSnap![farm]?.[sun] ?? 0 : liveOf(farm, key);
  };

  // 농가: 사육현황 순서 + 내 계획에만 있는 농가
  const farms = useMemo(() => {
    const list = [...calc.order];
    for (const m of months) for (const f of [...Object.keys(raws[m.ym]?.calcSnap ?? {}), ...Object.keys(raws[m.ym]?.cells ?? {})]) if (!list.includes(f)) list.push(f);
    // 담당 농가는 0이어도 늘 보임. 그 밖의 농가는 석 달 동안 숫자가 하나도 없으면 뺌
    for (const o of OWNERS) for (const f of o.farms) if (!list.includes(f)) list.push(f);
    return list.filter((f) => ownerOf(f) !== '기타' || months.some((m) => m.cols.some((c) => cv(f, c.key) || mine(f, m.ym, c.sun))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calc, raws, months]);

  if (!loaded) return <p className="py-20 text-center text-[var(--muted)]">데이터를 불러오는 중…</p>;

  const sumCalc = (f: (farm: string) => number, fs: string[] = farms) => fs.reduce((s, x) => s + f(x), 0);
  const groups = useMemo(() => groupByOwner(farms), [farms]);
  /** 합계 줄 (농가 묶음) */
  const sumRow = (label: string, fs: string[], cls: string, span = 1) => (
    <tr className={cls}>
      <td className={span > 1 ? 'rp-own rp-all' : 'rp-farm'} colSpan={span}>{label}</td>
      <td className="num rp-stock">{blank(sumCalc((f) => calc.stock.get(f) || 0, fs))}</td>
      {months.map((m) => {
        const all = m.cols.map((c) => ({
          c: sumCalc((f) => cv(f, c.key), fs),
          m: fs.some((f) => mine(f, m.ym, c.sun) != null) ? sumCalc((f) => mine(f, m.ym, c.sun) ?? 0, fs) : null,
        }));
        const tm = all.some((x) => x.m != null) ? all.reduce((s, x) => s + (x.m ?? 0), 0) : null;
        return (
          <Fragment key={m.ym}>
            {all.map((x, i) => <td key={m.cols[i].key} className={`num${sw(m.cols[i].sun)}`}><Cell c={x.c} m={x.m} /></td>)}
            <td className="num rp-tot"><Cell c={all.reduce((s, x) => s + x.c, 0)} m={tm} /></td>
          </Fragment>
        );
      })}
    </tr>
  );
  // 달에 걸친 주(평일이 두 달에 걸침): 두 달 모두에 나오므로 「같은 주」 표시
  const sw = (sun: string) => (new Set([1, 2, 3, 4, 5].map((i) => addDays(sun, i).slice(0, 7))).size > 1 ? ' rp-split' : '');
  const thisSun = (() => { const d = new Date(now + 'T00:00:00'); d.setDate(d.getDate() - d.getDay()); return d.toISOString().slice(0, 10); })();

  const Cell = ({ c, m }: { c: number; m: number | null }) => {
    if (mode === 'calc') return <>{blank(c)}</>;
    if (mode === 'mine') return <>{m == null ? '' : n0(m)}</>;
    const d = c - (m ?? 0);
    return (
      <div className="rp-cmp">
        <span className="rp-c">{blank(c)}</span>
        <span className={`rp-m ${d ? (d > 0 ? 'up' : 'down') : ''}`}>{m == null ? (c ? '·' : '') : n0(m)}</span>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">원료돈 수급계획 · 경기북부</h1>
          <p className="text-sm text-[var(--muted)]">사육현황으로 만든 클로드 계획(제출한 달은 고정 · 나머지는 실시간)과 직접 세운 계획을 농가별·주별로 비교합니다.</p>
        </div>
        <div className="weeknav">
          <button className="btn btn-line btn-sm" onClick={() => setStart(addMonths(start, -1))} aria-label="이전 달">◀</button>
          <div className="text-center text-[17px] font-bold">{months.map((m) => `${m.month}월`).join(' · ')}</div>
          <button className="btn btn-line btn-sm" onClick={() => setStart(addMonths(start, 1))} aria-label="다음 달">▶</button>
        </div>
      </div>

      <Card
        title="농가별 주간 원료돈"
        right={
          <span className="flex flex-wrap gap-1" role="tablist">
            <RawExcelButton months={months} farms={farms} value={cv} />
            {months.filter((m) => raws[m.ym]?.origName).map((m) => <OrigButton key={m.ym} ym={m.ym} month={m.month} />)}
            {MODES.map((x) => (
              <button key={x.id} role="tab" aria-selected={mode === x.id} className={`btn btn-sm ${mode === x.id ? 'btn-dark' : 'btn-line'}`} onClick={() => setMode(x.id)}>{x.label}</button>
            ))}
          </span>
        }
      >
        {mode === 'cmp' && (
          <p className="mb-2 text-[12.5px] text-[var(--muted)]">
            칸마다 <b className="text-[var(--ink)]">위 = 클로드 계획</b>, <b>아래 = 내 계획</b>. 아래 숫자가 <span className="rp-legend up">빨강</span>이면 클로드가 더 많고, <span className="rp-legend down">파랑</span>이면 내 계획이 더 많습니다.
          </p>
        )}
        <div className="rp-wrap">
          <table className={`tbl rawplan mode-${mode}`}>
            <thead>
              <tr>
                <th rowSpan={2} className="rp-own">담당</th>
                <th rowSpan={2} className="rp-farm">농가</th>
                <th rowSpan={2} className="rp-stock">현재고</th>
                {months.map((m) => <th key={m.ym} colSpan={m.cols.length + 1} className="rp-month">{m.month}월 <span className="rp-tag">{fixed(m.ym) ? '고정' : m.ym < curYm ? '실적' : '실시간'}</span></th>)}
              </tr>
              <tr>
                {months.map((m) => (
                  <Fragment key={m.ym}>
                    {m.cols.map((c) => (
                      <th key={c.key} className={`${c.sun === thisSun ? 'rp-now' : c.sun < thisSun ? 'rp-past' : ''}${sw(c.sun)}`}>
                        {c.n}주{c.days !== 5 ? `(${c.days}일)` : ''}
                        {sw(c.sun) && <div className="samewk">같은 주</div>}
                        <div className="rp-date">{md(c.sun < `${m.ym}-01` ? `${m.ym}-01` : c.sun)}</div>
                      </th>
                    ))}
                    <th className="rp-tot">합계</th>
                  </Fragment>
                ))}
              </tr>
            </thead>
            {groups.map((g) => (
            <tbody key={g.name} className="rp-group">
              {g.farms.map((f, j) => (
                <tr key={f}>
                  {j === 0 && <td rowSpan={g.farms.length + (groups.length > 1 ? 1 : 0)} className="rp-own">{g.name}</td>}
                  <td className="rp-farm">{f}</td>
                  <td className="num rp-stock">{blank(calc.stock.get(f) || 0)}</td>
                  {months.map((m) => {
                    const ct = m.cols.reduce((s, c) => s + cv(f, c.key), 0);
                    const ms = m.cols.map((c) => mine(f, m.ym, c.sun));
                    const mt = ms.some((x) => x != null) ? ms.reduce<number>((s, x) => s + (x ?? 0), 0) : null;
                    return (
                      <Fragment key={m.ym}>
                        {m.cols.map((c, i) => (
                          <td key={c.key} className={`num ${c.sun < thisSun ? 'rp-past' : ''} ${mode === 'mine' ? 'cell' : ''}${sw(c.sun)}`}>
                            {mode === 'mine'
                              ? <CommitInput type="number" value={ms[i] ?? ''} placeholder={cv(f, c.key) ? String(cv(f, c.key)) : ''} onCommit={(v) => setRawCell(m.ym, f, c.sun, num(v)).catch(() => {})} aria-label={`${f} ${m.month}월 ${c.n}주`} />
                              : <Cell c={cv(f, c.key)} m={ms[i]} />}
                          </td>
                        ))}
                        <td className="num rp-tot"><Cell c={ct} m={mt} /></td>
                      </Fragment>
                    );
                  })}
                </tr>
              ))}
              {groups.length > 1 && sumRow('계', g.farms, 'rp-sub')}
            </tbody>
            ))}
            <tfoot>
              {sumRow('합계', farms, '', 2)}
            </tfoot>
          </table>
        </div>
        <ul className="mt-3 list-disc pl-5 text-[12.5px] leading-relaxed text-[var(--muted)]">
          <li>클로드 계획: <b>「고정」</b> 달은 제출한 날의 사육현황으로 계산해 그대로 둔 값, <b>「실시간」</b> 달은 사육현황(출하 실적 + 자동 출하 예정)으로 바로바로 다시 계산한 값입니다. 제출하는 날 Claude 에게 「○월 고정해줘」라고 하면 고정합니다.</li>
          <li>주는 일~토. 달이 걸친 주는 두 달에 모두 나오고, 날짜가 속한 달로 나눕니다. (n일) = 그 달 출하일 수(공휴일 제외).</li>
          <li>「내 계획 입력」에서 칸을 고치면 바로 저장됩니다. 흐린 숫자는 클로드 계획입니다.</li>
          <li>매달 마지막 주에 확정 파일을 Claude 에게 보내면: 그 달 「내 계획」에 넣고 클로드 계획을 고정하고, 보낸 파일은 <b>「○월 확정 원본」</b> 버튼으로 그대로 내려받을 수 있게 둡니다.</li>
          <li>담당은 수급회의 파일의 담당자 칸 기준입니다. 담당 농가는 숫자가 없어도 늘 보입니다.</li>
        </ul>
      </Card>
    </div>
  );
}


/** 클로드 계획을 사용자 양식(신선 제출용 시트)으로 저장 */
function RawExcelButton({ months, farms, value }: { months: ReturnType<typeof planMonths>; farms: string[]; value: (farm: string, key: string) => number }) {
  const { notify } = useStore();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const { buildRawXlsx, hasRawTemplate } = await import('../lib/rawXlsx');
      if (!(await hasRawTemplate())) { notify('원료돈 엑셀 양식이 없습니다.', 'err'); return; }
      const { blob, problems, fileName } = await buildRawXlsx(months, farms, value);
      const res = await saveFile(blob, fileName);
      if (res === 'host') notify('이 화면에서는 파일 저장이 막혀 있습니다. 브라우저로 열어 다시 해보세요.', 'err');
      else if (res === 'saved') notify(problems.length ? `저장했습니다. 확인할 점: ${problems.join(' / ')}` : '클로드 계획을 엑셀로 저장했습니다. 위 요약표(권영제 전체·전월 실적)는 직접 넣어 주세요.', problems.length ? 'err' : 'ok');
    } catch { notify('엑셀 파일을 만들지 못했습니다.', 'err'); }
    finally { setBusy(false); }
  };
  return <button className="btn btn-sm btn-line" onClick={save} disabled={busy} title="클로드 계획을 신선 제출용 양식으로 저장">{busy ? '만드는 중…' : '엑셀 저장(클로드 계획)'}</button>;
}

/** 확정 원본 파일(사용자가 공유한 원료돈 수급회의 파일) 그대로 내려받기 */
function OrigButton({ ym, month }: { ym: string; month: number }) {
  const { notify, getRawFile, raws } = useStore();
  const [busy, setBusy] = useState(false);
  const down = async () => {
    setBusy(true);
    try {
      const f = await getRawFile(ym);
      if (!f) { notify('원본 파일을 찾지 못했습니다.', 'err'); return; }
      const bytes = Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0));
      // 저장 기능이 받는 확장자가 정해져 있음(.xls 는 안 됨) → 그런 파일은 원본 그대로 zip 에 담아 저장
      const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
      const ok = ['xlsx', 'csv', 'pdf', 'zip', 'docx', 'pptx', 'txt', 'json'].includes(ext);
      const { zipSync } = await import('fflate');
      const blob = ok ? new Blob([bytes]) : new Blob([zipSync({ [f.name]: [bytes, { level: 0 }] })]);
      const name = ok ? f.name : f.name.replace(/\.[^.]+$/, '') + '.zip';
      const d = await downloads();
      if (!d) { notify('이 화면에서는 파일 저장이 막혀 있습니다. claude.ai 에서 열어 다시 해보세요.', 'err'); return; }
      try {
        await d.save({ filename: name, data: blob });
        notify(ok ? '원본 파일을 저장했습니다.' : '원본 파일(.xls)을 zip 으로 묶어 저장했습니다. 압축을 풀면 원본 그대로입니다.');
      } catch (e) {
        const code = (e as { code?: string })?.code;
        if (code === 'declined') return;
        notify(code === 'host_unavailable' ? '이 앱에서는 파일 저장이 안 됩니다. 인터넷 브라우저나 컴퓨터에서 열어 다시 해보세요.' : `원본을 저장하지 못했습니다 (${code ?? '알 수 없음'}).`, 'err');
      }
    } catch { notify('원본 파일을 내려받지 못했습니다.', 'err'); }
    finally { setBusy(false); }
  };
  return <button className="btn btn-sm btn-line" onClick={down} disabled={busy} title={raws[ym]?.origName}>{busy ? '받는 중…' : `${month}월 확정 원본`}</button>;
}
