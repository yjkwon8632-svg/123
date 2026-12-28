import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Lot, LotRec, Params, RawPlan, ResultMonth, ShipResult, ShipWeek } from '../types';
import { DEFAULT_PARAMS, emptyWeek } from '../types';
import { planLinks, shipPatches } from './link';

/**
 * 데이터 저장소.
 * - 아티팩트(claude.ai)로 열면: 공유 DB(claude.use('db'))에 저장 → 접속한 모든 사람이 실시간으로 같은 데이터를 봅니다.
 * - 로컬 개발(npm run dev)에서는: 브라우저 localStorage 에 저장 (탭 간 동기화).
 */

export type ConnState = 'connecting' | 'live' | 'slow' | 'local' | 'readonly' | 'offline';

interface Backend {
  start(onLots: (lots: LotRec[], confirmed: boolean) => void, onParams: (p: Params) => void, onError: (code: string) => void, onWeeks: (w: ShipWeek[]) => void, onRaw: (r: RawPlan[]) => void, onResults: (r: ResultMonth[]) => void): () => void;
  saveResults(ym: string, r: ResultMonth): Promise<void>;
  saveRaw(ym: string, r: RawPlan): Promise<void>;
  /** 원료돈 계획 원본 파일 (rawfiles/{ym}: name · mime · b64) */
  getFile(ym: string): Promise<{ name: string; mime: string; b64: string } | null>;
  saveWeek(id: string, w: Partial<ShipWeek>, create: boolean): Promise<void>;
  update(id: string, patch: Partial<Lot>): Promise<void>;
  create(id: string, lot: Lot): Promise<void>;
  remove(id: string): Promise<void>;
  setParams(p: Params): Promise<void>;
}

/* ---------- 공유 DB (claude.ai 아티팩트) ---------- */
interface DbSnap { id: string; data(): Record<string, unknown> | undefined; exists: boolean; metadata: { fromCache: boolean } }
interface DbRef {
  get(): Promise<DbSnap>;
  set(d: Record<string, unknown>): Promise<void>;
  update(d: Record<string, unknown>): Promise<void>;
  delete(): Promise<void>;
  onSnapshot(n: (s: DbSnap) => void, e: (err: { code: string }) => void): () => void;
}
interface DbCol { onSnapshot(n: (s: { docs: DbSnap[]; metadata: { fromCache: boolean } }) => void, e: (err: { code: string }) => void): () => void }
interface Db { doc(p: string): DbRef; collection(p: string): DbCol }

function dbBackend(db: Db): Backend {
  return {
    start(onLots, onParams, onError, onWeeks, onRaw, onResults) {
      const u5 = db.collection('shipresults').onSnapshot(
        (s) => onResults(s.docs.map((d) => ({ rows: [], updatedAt: '', updatedBy: '', ...(d.data() as Partial<ResultMonth>), ym: d.id }))),
        (e) => onError(e.code),
      );
      const u4 = db.collection('rawplans').onSnapshot(
        (s) => onRaw(s.docs.map((d) => ({ cells: {}, updatedAt: '', updatedBy: '', ...(d.data() as Partial<RawPlan>), ym: d.id }))),
        (e) => onError(e.code),
      );
      const u3 = db.collection('shipweeks').onSnapshot(
        (s) => onWeeks(s.docs.map((d) => ({ ...emptyWeek(d.id), ...(d.data() as Partial<ShipWeek>), week: d.id }))),
        (e) => onError(e.code),
      );
      const u1 = db.collection('lots').onSnapshot(
        (s) => onLots(s.docs.map((d) => ({ ...(d.data() as unknown as Lot), id: d.id })), !s.metadata.fromCache),
        (e) => onError(e.code),
      );
      const u2 = db.doc('config/params').onSnapshot(
        (s) => onParams({ ...DEFAULT_PARAMS, ...((s.exists ? s.data() : {}) as Partial<Params>) }),
        (e) => onError(e.code),
      );
      return () => { u1(); u2(); u3(); u4(); u5(); };
    },
    saveWeek: (id, w, create) => (create ? db.doc(`shipweeks/${id}`).set(w as Record<string, unknown>) : db.doc(`shipweeks/${id}`).update(w as Record<string, unknown>)),
    update: (id, patch) => db.doc(`lots/${id}`).update(patch as Record<string, unknown>),
    create: (id, lot) => db.doc(`lots/${id}`).set(lot as unknown as Record<string, unknown>),
    remove: (id) => db.doc(`lots/${id}`).delete(),
    setParams: (p) => db.doc('config/params').set(p as unknown as Record<string, unknown>),
    saveRaw: (ym, r) => db.doc(`rawplans/${ym}`).set(r as unknown as Record<string, unknown>),
    getFile: async (ym) => { const s = await db.doc(`rawfiles/${ym}`).get(); return s.exists ? (s.data() as { name: string; mime: string; b64: string }) : null; },
    saveResults: (ym, r) => db.doc(`shipresults/${ym}`).set(r as unknown as Record<string, unknown>),
  };
}

/* ---------- 로컬 (개발용) ---------- */
const LK = 'gb-dashboard.lots.v1';
const PK = 'gb-dashboard.params.v1';
const WK = 'gb-dashboard.weeks.v1';
const RK = 'gb-dashboard.rawplans.v1';
const SK = 'gb-dashboard.shipresults.v1';

function localBackend(): Backend {
  const read = (): Record<string, Lot> => { try { return JSON.parse(localStorage.getItem(LK) || '{}'); } catch { return {}; } };
  const listeners = new Set<() => void>();
  const write = (all: Record<string, Lot>) => { localStorage.setItem(LK, JSON.stringify(all)); listeners.forEach((f) => f()); };
  return {
    start(onLots, onParams, _onError, onWeeks, onRaw, onResults) {
      const emit = () => {
        onLots(Object.entries(read()).map(([id, l]) => ({ ...l, id })), true);
        try { onWeeks(Object.values(JSON.parse(localStorage.getItem(WK) || '{}'))); } catch { onWeeks([]); }
        try { onRaw(Object.values(JSON.parse(localStorage.getItem(RK) || '{}'))); } catch { onRaw([]); }
        try { onResults(Object.values(JSON.parse(localStorage.getItem(SK) || '{}'))); } catch { onResults([]); }
        try { onParams({ ...DEFAULT_PARAMS, ...JSON.parse(localStorage.getItem(PK) || '{}') }); } catch { onParams(DEFAULT_PARAMS); }
      };
      listeners.add(emit);
      window.addEventListener('storage', emit);
      // 개발 서버에서만: 비어 있으면 엑셀 변환 데이터(.seed/all.json)를 불러옴
      if (import.meta.env.DEV && !Object.keys(read()).length) {
        fetch('/.seed/all.json').then((r) => (r.ok ? r.json() : [])).then((rows: LotRec[]) => {
          if (!rows.length) return;
          write(Object.fromEntries(rows.map(({ id, ...l }) => [id, l])));
        }).catch(() => {});
      }
      emit();
      return () => { listeners.delete(emit); window.removeEventListener('storage', emit); };
    },
    async update(id, patch) { const all = read(); if (all[id]) { all[id] = { ...all[id], ...patch }; write(all); } },
    async create(id, lot) { const all = read(); all[id] = lot; write(all); },
    async remove(id) { const all = read(); delete all[id]; write(all); },
    async setParams(p) { localStorage.setItem(PK, JSON.stringify(p)); listeners.forEach((f) => f()); },
    async saveResults(ym, r) {
      const all = JSON.parse(localStorage.getItem(SK) || '{}');
      all[ym] = r;
      localStorage.setItem(SK, JSON.stringify(all));
      listeners.forEach((f) => f());
    },
    getFile: async () => null,
    async saveRaw(ym, r) {
      const all = JSON.parse(localStorage.getItem(RK) || '{}');
      all[ym] = r;
      localStorage.setItem(RK, JSON.stringify(all));
      listeners.forEach((f) => f());
    },
    async saveWeek(id, w, create) {
      const all = JSON.parse(localStorage.getItem(WK) || '{}');
      all[id] = { ...(create ? emptyWeek(id) : all[id]), ...w, week: id };
      localStorage.setItem(WK, JSON.stringify(all));
      listeners.forEach((f) => f());
    },
  };
}

async function pickBackend(): Promise<{ backend: Backend | null; local: boolean }> {
  type W = { claude?: { use(n: string): Promise<unknown> } };
  // 배포본은 공유 DB만 사용(최대 60초 대기). 개발 서버에서는 3초 안에 없으면 localStorage 사용.
  const tries = import.meta.env.DEV ? 30 : 600;
  for (let i = 0; i < tries && !(window as unknown as W).claude?.use; i++) await new Promise((r) => setTimeout(r, 100));
  const c = (window as unknown as W).claude;
  if (!c?.use) return { backend: import.meta.env.DEV ? localBackend() : null, local: true };
  const db = (await c.use('db')) as Db | null;
  return { backend: db ? dbBackend(db) : null, local: false };
}

/* ---------- React ---------- */
interface Toast { id: number; text: string; tone: 'ok' | 'err' }

interface Store {
  lots: LotRec[];
  params: Params;
  conn: ConnState;
  loaded: boolean;
  user: string;
  setUser(u: string): void;
  patchLot(id: string, fn: (l: LotRec) => Partial<Lot>, msg?: string): Promise<void>;
  createLot(id: string, lot: Lot): Promise<void>;
  removeLot(id: string): Promise<void>;
  saveParams(p: Params): Promise<void>;
  /** 주차별 폐사 마감일(토요일) 바꾸기. '' 이면 마감 없음 */
  setLossLock(sat: string, msg: string): Promise<void>;
  weeks: Record<string, ShipWeek>;
  patchWeek(id: string, fn: (w: ShipWeek) => Partial<ShipWeek>, msg?: string): Promise<void>;
  raws: Record<string, RawPlan>;
  rawsLoaded: boolean;
  results: Record<string, ResultMonth>;
  /** 한 달 출하실적 줄 고치기 */
  editResults(ym: string, fn: (rows: ShipResult[]) => ShipResult[], msg?: string): Promise<void>;
  /** 내 원료돈 계획 한 칸 고치기 (n=null 이면 지움) */
  setRawCell(ym: string, farm: string, sun: string, n: number | null): Promise<void>;
  /** 클로드 계획을 지금 사육현황으로 계산해 고정 (이미 있으면 그대로) */
  snapRaw(ym: string, calcSnap: Record<string, Record<string, number>>): Promise<void>;
  /** 원료돈 계획 원본 파일 가져오기 */
  getRawFile(ym: string): Promise<{ name: string; mime: string; b64: string } | null>;
  toasts: Toast[];
  notify(text: string, tone?: 'ok' | 'err'): void;
}

const Ctx = createContext<Store | null>(null);

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

const UK = 'gb-dashboard.user';

export function StoreProvider({ children }: { children: ReactNode }) {
  const [lots, setLots] = useState<LotRec[]>([]);
  const [params, setParamsState] = useState<Params>(DEFAULT_PARAMS);
  const paramsRef = useRef<Params>(DEFAULT_PARAMS);
  const setParams = useCallback((p: Params) => { paramsRef.current = p; setParamsState(p); }, []);
  const [weeks, setWeeks] = useState<Record<string, ShipWeek>>({});
  const weeksRef = useRef<Record<string, ShipWeek>>({});
  const [raws, setRaws] = useState<Record<string, RawPlan>>({});
  const rawsRef = useRef<Record<string, RawPlan>>({});
  const [rawsLoaded, setRawsLoaded] = useState(false);
  const [results, setResults] = useState<Record<string, ResultMonth>>({});
  const resultsRef = useRef<Record<string, ResultMonth>>({});
  const [conn, setConn] = useState<ConnState>('connecting');
  const [loaded, setLoaded] = useState(false);
  const [user, setUserState] = useState(() => { try { return localStorage.getItem(UK) || ''; } catch { return ''; } });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const backend = useRef<Backend | null>(null);
  const lotsRef = useRef<LotRec[]>([]);
  const chains = useRef(new Map<string, Promise<unknown>>());

  const notify = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'err' ? 6000 : 2500);
  }, []);

  useEffect(() => {
    let stop = () => {};
    let alive = true;
    const slow = setTimeout(() => setConn((c) => (c === 'connecting' ? 'slow' : c)), 10000);
    pickBackend().then(({ backend: b, local }) => {
      if (!alive) return;
      if (!b) { clearTimeout(slow); setConn('offline'); setLoaded(true); return; }
      backend.current = b;
      stop = b.start(
        (ls, confirmed) => {
          ls.sort((a, b2) => (a.order ?? 0) - (b2.order ?? 0) || a.inDate.localeCompare(b2.inDate));
          lotsRef.current = ls;
          setLots(ls);
          if (confirmed) { clearTimeout(slow); setLoaded(true); setConn((c) => (c === 'readonly' ? c : local ? 'local' : 'live')); }
        },
        setParams,
        (code) => { clearTimeout(slow); setLoaded(true); setConn(code === 'revoked' || code === 'not_granted' ? 'offline' : 'slow'); },
        (ws) => { const m = Object.fromEntries(ws.map((w) => [w.week, w])); weeksRef.current = m; setWeeks(m); },
        (rs) => { const m = Object.fromEntries(rs.map((r) => [r.ym, r])); rawsRef.current = m; setRaws(m); setRawsLoaded(true); },
        (rs) => { const m = Object.fromEntries(rs.map((r) => [r.ym, r])); resultsRef.current = m; setResults(m); },
      );
    });
    return () => { alive = false; clearTimeout(slow); stop(); };
  }, []);

  const run = useCallback(async (key: string, fn: () => Promise<void>, msg?: string) => {
    if (!backend.current) { notify('저장소에 연결되지 않아 저장할 수 없습니다.', 'err'); return; }
    const prev = chains.current.get(key) ?? Promise.resolve();
    const p = prev.then(fn, fn);
    chains.current.set(key, p.catch(() => {}));
    try {
      await p;
      if (msg) notify(msg);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'invalid_argument') setConn('readonly');
      notify(
        code === 'invalid_argument' ? '이 페이지에 입력 권한이 없습니다. 소유자에게 편집(Contributor 이상) 권한을 요청하세요.'
          : code === 'quota_exceeded' ? '저장 공간이 가득 찼습니다.'
          : '저장에 실패했습니다. 잠시 후 다시 시도하세요.',
        'err',
      );
      throw e;
    }
  }, [notify]);

  const stamp = useCallback(() => ({ updatedAt: new Date().toISOString(), updatedBy: user || '미입력' }), [user]);

  const store = useMemo<Store>(() => ({
    lots, params, conn, loaded, user, toasts, notify,
    setUser(u) { setUserState(u); try { localStorage.setItem(UK, u); } catch { /* 무시 */ } },
    patchLot: (id, fn, msg) => run(id, async () => {
      const cur = lotsRef.current.find((l) => l.id === id);
      if (!cur) throw new Error('lot not found');
      await backend.current!.update(id, { ...fn(cur), ...stamp() });
    }, msg),
    createLot: (id, lot) => run(id, () => backend.current!.create(id, { ...lot, ...stamp() }), '새 전입을 등록했습니다.'),
    removeLot: (id) => run(id, () => backend.current!.remove(id), '삭제했습니다.'),
    saveParams: (p) => run('params', () => backend.current!.setParams(p), '기준값을 저장했습니다.'),
    setLossLock: (sat, msg) => run('params', () => backend.current!.setParams({ ...paramsRef.current, lossLock: sat, ...(sat ? { lossLockBy: user || '미입력', lossLockAt: new Date().toISOString() } : {}) }), msg),
    weeks,
    patchWeek: (id, fn, msg) => run(`week:${id}`, async () => {
      const cur = weeksRef.current[id];
      const patch = { ...fn(cur ?? emptyWeek(id)), ...stamp() };
      // 새 주는 통째로 만들고, 있던 주는 바뀐 칸만 저장
      await backend.current!.saveWeek(id, cur ? patch : { ...emptyWeek(id), ...patch }, !cur);
      weeksRef.current = { ...weeksRef.current, [id]: { ...(cur ?? emptyWeek(id)), ...patch } };
    }, msg),
    raws, rawsLoaded, results,
    editResults: (ym, fn, msg) => run(`res:${ym}`, async () => {
      const cur = resultsRef.current[ym] ?? { ym, rows: [], updatedAt: '', updatedBy: '' };
      const st = stamp();
      const rows = planLinks(fn(cur.rows), lotsRef.current, paramsRef.current);
      const next = { ...cur, ym, rows, ...st };
      await backend.current!.saveResults(ym, next);
      resultsRef.current = { ...resultsRef.current, [ym]: next };
      // 사육현황 출하 기록에 반영 (선입선출)
      for (const p of shipPatches(cur.rows, rows, lotsRef.current)) await backend.current!.update(p.id, { ships: p.ships, ...st });
      const before = new Set(cur.rows.filter((r) => r.link === 'ask').map((r) => r.id));
      const asks = rows.filter((r) => r.link === 'ask' && !before.has(r.id)).length;
      if (asks) notify(`남은 재고가 2차 정도라 구간을 정해야 하는 출하가 ${asks}건 있습니다. 위 「구간 확인」에서 정해 주세요.`, 'err');
    }, msg),
    getRawFile: (ym) => (backend.current ? backend.current.getFile(ym) : Promise.resolve(null)),
    setRawCell: (ym, farm, sun, n) => run(`raw:${ym}`, async () => {
      const cur = rawsRef.current[ym] ?? { ym, cells: {}, updatedAt: '', updatedBy: '' };
      const row = { ...(cur.cells[farm] ?? {}) };
      if (n == null) delete row[sun]; else row[sun] = n;
      const cells = { ...cur.cells, [farm]: row };
      if (!Object.keys(row).length) delete cells[farm];
      const next = { ...cur, ym, cells, ...stamp() };
      await backend.current!.saveRaw(ym, next);
      rawsRef.current = { ...rawsRef.current, [ym]: next };
    }),
    snapRaw: (ym, calcSnap) => run(`raw:${ym}`, async () => {
      const cur = rawsRef.current[ym] ?? { ym, cells: {}, updatedAt: '', updatedBy: '' };
      if (cur.calcSnap) return;
      const st = stamp();
      const next = { ...cur, ym, calcSnap, calcAt: st.updatedAt, ...st };
      await backend.current!.saveRaw(ym, next);
      rawsRef.current = { ...rawsRef.current, [ym]: next };
    }),
  }), [lots, params, conn, loaded, user, toasts, notify, run, stamp, weeks, raws, rawsLoaded, results]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
