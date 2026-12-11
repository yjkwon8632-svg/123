import { useEffect, useRef, useState } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';

/** 포커스가 빠지거나 Enter 를 누를 때만 저장하는 입력칸 (입력 중 다른 사람의 변경으로 값이 튀지 않게) */
export function CommitInput({
  value,
  onCommit,
  type = 'text',
  className = '',
  ...rest
}: { value: string | number; onCommit: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [v, setV] = useState(String(value ?? ''));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setV(String(value ?? '')); }, [value]);
  const commit = () => { if (v !== String(value ?? '')) onCommit(v); };
  return (
    <input
      {...rest}
      type={type}
      inputMode={type === 'number' ? 'numeric' : rest.inputMode}
      value={v}
      className={`inp ${className}`}
      onFocus={(e) => { focused.current = true; e.currentTarget.select(); }}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { focused.current = false; commit(); }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
        if (e.key === 'Escape') { setV(String(value ?? '')); focused.current = false; (e.currentTarget as HTMLInputElement).blur(); }
      }}
    />
  );
}

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`flex flex-col gap-1 text-sm ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="text-[13px] text-[var(--muted)]">{label}</span>
      {children}
    </label>
  );
}

/** 두 번 눌러야 실행되는 버튼 (브라우저 confirm 대신) */
export function ConfirmButton({ onConfirm, children, className = '', armedLabel = '한 번 더 눌러 확인' }: { onConfirm: () => void; children: ReactNode; className?: string; armedLabel?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return (
    <button
      type="button"
      className={`btn ${armed ? 'btn-danger' : 'btn-ghost'} ${className}`}
      onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}
    >
      {armed ? armedLabel : children}
    </button>
  );
}

export function Kpi({ label, value, unit, note, accent }: { label: string; value: string; unit?: string; note?: ReactNode; accent?: boolean }) {
  return (
    <div className={`kpi ${accent ? 'kpi-accent' : ''}`}>
      <div className="text-[13px] font-medium opacity-75">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="num text-[clamp(26px,4vw,38px)] leading-none font-bold">{value}</span>
        {unit && <span className="text-sm opacity-70">{unit}</span>}
      </div>
      {note && <div className="mt-2 text-[13px] opacity-75">{note}</div>}
    </div>
  );
}

/** 단일 계열 가로 막대 목록 */
export function BarList({ rows, unit, onPick }: { rows: { key: string; label: string; value: number; sub?: string }[]; unit: string; onPick?: (k: string) => void }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.key}>
          <button
            type="button"
            title={`${r.label}: ${r.value.toLocaleString('ko-KR')}${unit}`}
            onClick={() => onPick?.(r.key)}
            className="group grid w-full grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto] items-center gap-3 rounded-md py-1 text-left hover:bg-[var(--hover)]"
          >
            <span className="truncate text-sm">{r.label}</span>
            <span className="h-3.5 rounded-r-[4px] bg-[var(--bar)] transition-[width] group-hover:bg-[var(--bar-hover)]" style={{ width: `${Math.max(1, (r.value / max) * 100)}%` }} />
            <span className="num text-sm tabular-nums">{r.value.toLocaleString('ko-KR')}<span className="text-[var(--muted)]">{unit}</span>{r.sub && <span className="ml-1 text-[12px] text-[var(--muted)]">{r.sub}</span>}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Card({ title, right, children, className = '' }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h3 className="text-[15px] font-semibold">{title}</h3>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`chip ${active ? 'chip-on' : ''}`} aria-pressed={active}>
      {children}
    </button>
  );
}
