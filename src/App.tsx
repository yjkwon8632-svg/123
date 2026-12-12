import { useCallback, useEffect, useState } from 'react';
import { StoreProvider, useStore } from './lib/store';
import type { ConnState } from './lib/store';
import { Overview } from './components/Overview';
import { LotsPage } from './components/LotsPage';
import { PlanBoard } from './components/PlanBoard';
import { EntryPage } from './components/EntryPage';
import { LotDrawer } from './components/LotDrawer';
import { ConfirmPage } from './components/ConfirmPage';
import { RawPlanPage } from './components/RawPlanPage';
import { ResultsPage } from './components/ResultsPage';

const VIEWS = [
  { id: 'overview', label: '개요' },
  { id: 'lots', label: '사육현황' },
  { id: 'plan', label: '출하 예정' },
  { id: 'entry', label: '입력' },
  { id: 'confirm', label: '주간 물류계획' }, // 출하계획 모듈
  { id: 'rawplan', label: '원료돈 수급계획' }, // 원료돈계획 모듈
  { id: 'results', label: '출하실적' }, // 출하실적 모듈
] as const;
/** 왼쪽 큰 탭(업무). 사육현황 업무 안에 개요·사육현황·출하 예정·입력 */
const MODULES = [
  { id: 'farm', label: '사육현황', views: ['overview', 'lots', 'plan', 'entry'], home: 'overview' },
  { id: 'results', label: '출하실적', views: ['results'], home: 'results' },
  { id: 'ship', label: '출하계획', views: ['confirm'], home: 'confirm' },
  { id: 'raw', label: '원료돈계획', views: ['rawplan'], home: 'rawplan' },
] as const;
type View = (typeof VIEWS)[number]['id'];

const readHash = (): View => {
  const h = location.hash.slice(1);
  return (VIEWS.find((v) => v.id === h)?.id ?? 'overview') as View;
};

const CONN: Record<ConnState, { text: string; cls: string }> = {
  connecting: { text: '연결 중…', cls: 'dot-wait' },
  slow: { text: '연결 지연 — 표시된 값이 최신이 아닐 수 있음', cls: 'dot-wait' },
  live: { text: '실시간 공유', cls: 'dot-live' },
  local: { text: '이 브라우저에만 저장(개발 모드)', cls: 'dot-wait' },
  readonly: { text: '보기 전용', cls: 'dot-off' },
  offline: { text: '저장소 연결 불가 (로그인 확인)', cls: 'dot-off' },
};

function Shell() {
  const { conn, loaded, lots, user, setUser, toasts } = useStore();
  const [view, setView] = useState<View>(readHash);
  const [lotId, setLotId] = useState<string | null>(null);

  useEffect(() => {
    const f = () => setView(readHash());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  const mod = MODULES.find((m) => (m.views as readonly string[]).includes(view)) ?? MODULES[0];
  const go = useCallback((v: string) => { location.hash = v; window.scrollTo(0, 0); }, []);
  const close = useCallback(() => setLotId(null), []);

  return (
    <div className="app">
      {/* 왼쪽 업무 탭: 새 업무는 아래로 계속 추가 */}
      <aside className="side">
        <div className="side-title">업무</div>
        <nav className="side-nav" aria-label="업무">
          {MODULES.map((m) => (
            <a key={m.id} href={`#${m.home}`} className={`sidetab ${mod.id === m.id ? 'sidetab-on' : ''}`} aria-current={mod.id === m.id ? 'page' : undefined}>{m.label}</a>
          ))}
        </nav>
      </aside>
      <div className="app-main">
      <header className="topbar">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <span className="text-[17px] font-bold">{mod.label}</span>
          {mod.views.length > 1 && (
            <nav className="scroll order-3 flex w-full gap-1 sm:order-none sm:w-auto" aria-label="화면">
              {VIEWS.filter((v) => (mod.views as readonly string[]).includes(v.id)).map((v) => (
                <a key={v.id} href={`#${v.id}`} className={`tab ${view === v.id ? 'tab-on' : ''}`} aria-current={view === v.id ? 'page' : undefined}>{v.label}</a>
              ))}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-3 text-[13px]">
            <span className="flex items-center gap-1.5" title={CONN[conn].text}><span className={`dot ${CONN[conn].cls}`} /><span className="hidden md:inline">{CONN[conn].text}</span></span>
            <input className="inp inp-sm w-28" placeholder="입력자 이름" value={user} onChange={(e) => setUser(e.target.value)} aria-label="입력자 이름" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6">
        {view === 'confirm' ? <ConfirmPage /> : view === 'rawplan' ? <RawPlanPage /> : view === 'results' ? <ResultsPage /> : !loaded ? (
          <p className="py-20 text-center text-[var(--muted)]">데이터를 불러오는 중…</p>
        ) : !lots.length ? (
          <div className="card py-16 text-center">
            <p className="text-lg font-semibold">아직 등록된 구간이 없습니다.</p>
            <p className="mt-1 text-sm text-[var(--muted)]">‘입력’ 화면에서 신규 전입을 등록하세요.</p>
            {view !== 'entry' && <button className="btn btn-dark mt-4" onClick={() => go('entry')}>입력 화면으로</button>}
            {view === 'entry' && <div className="mt-6 text-left"><EntryPage openLot={setLotId} /></div>}
          </div>
        ) : view === 'overview' ? <Overview openLot={setLotId} go={go} />
          : view === 'lots' ? <LotsPage openLot={setLotId} />
          : view === 'plan' ? <PlanBoard openLot={setLotId} />
          : <EntryPage openLot={setLotId} />}
      </main>

      </div>

      {lotId && <LotDrawer id={lotId} onClose={close} />}

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.tone === 'err' ? 'toast-err' : ''}`}>{t.text}</div>)}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
