import { Component, StrictMode } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

/** 화면 그리다 오류가 나면 빈 화면 대신 오류 내용을 보여 줌 */
// 오류 내용을 공유 DB(errors/…)에도 남겨 Claude 가 직접 읽을 수 있게 함
function report(msg: string) {
  (async () => {
    const c = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
    const db = (await c?.use('db')) as { doc(p: string): { set(d: Record<string, unknown>): Promise<void> } } | null | undefined;
    await db?.doc(`errors/${Date.now()}`).set({ msg: msg.slice(0, 4000), at: new Date().toISOString(), ua: navigator.userAgent.slice(0, 200) });
  })().catch(() => {});
}

class Guard extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: '' };
  static getDerivedStateFromError(e: unknown) { return { err: `${(e as Error)?.message || e}\n\n${String((e as Error)?.stack || '').slice(0, 1500)}` }; }
  componentDidCatch(e: unknown, info: { componentStack?: string | null }) { report(`${(e as Error)?.message || e}\n${(e as Error)?.stack || ''}\n--component--${info.componentStack || ''}`); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div style={{ padding: 24, fontFamily: 'system-ui', lineHeight: 1.6, color: '#111', background: '#fff', minHeight: '100vh' }}>
        <h2 style={{ fontSize: 20, fontWeight: 700 }}>화면을 그리다 오류가 났습니다</h2>
        <p>오류 내용은 Claude 에게 자동으로 전달됩니다. 「확인해줘」라고만 말해 주세요.</p>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, background: '#f4f4f4', color: '#b00020', padding: 12, borderRadius: 8 }}>{this.state.err}</pre>
        <button style={{ marginTop: 12, padding: '8px 14px', border: '1px solid #999', borderRadius: 8 }} onClick={() => this.setState({ err: '' })}>다시 시도</button>
      </div>
    );
  }
}

// 그리기 전에 난 오류(스크립트 불러오기 실패 등)도 빈 화면 대신 글로 보여 줌
const showFatal = (msg: string) => {
  const root = document.getElementById('root');
  if (root && !root.childElementCount) {
    const box = document.createElement('pre');
    box.style.cssText = 'padding:24px;white-space:pre-wrap;font:13px system-ui;color:#111;background:#fff';
    report(msg);
    box.textContent = `대시보드를 여는 중 오류가 났습니다. 이 내용을 캡처해 Claude 에게 보내 주세요.\n\n${msg.slice(0, 1500)}`;
    root.appendChild(box);
  }
};
window.addEventListener('error', (e) => showFatal(String(e.error?.stack || e.message)));
window.addEventListener('unhandledrejection', (e) => showFatal(String((e.reason as Error)?.stack || e.reason)));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Guard>
      <App />
    </Guard>
  </StrictMode>,
)
// 모바일 표(.stack)의 각 칸에 열 제목을 붙임
new MutationObserver(() => {
  for (const c of document.querySelectorAll<HTMLTableCellElement>('.stack td:not([data-l])')) {
    let i = 0;
    let p: Element | null = c;
    while ((p = p.previousElementSibling)) i += (p as HTMLTableCellElement).colSpan;
    c.dataset.l = c.closest('table')?.rows[0]?.cells[i]?.textContent || '';
  }
}).observe(document, { childList: true, subtree: true });
