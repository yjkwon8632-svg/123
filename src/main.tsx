import { Component, StrictMode } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

/** 화면 그리다 오류가 나면 빈 화면 대신 오류 내용을 보여 줌 */
class Guard extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: '' };
  static getDerivedStateFromError(e: unknown) { return { err: String((e as Error)?.stack || e).slice(0, 1500) }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div style={{ padding: 24, fontFamily: 'system-ui', lineHeight: 1.6 }}>
        <h2 style={{ fontSize: 20, fontWeight: 700 }}>화면을 그리다 오류가 났습니다</h2>
        <p>아래 내용을 캡처해서 Claude 에게 보내 주세요.</p>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, background: '#f4f4f4', padding: 12, borderRadius: 8 }}>{this.state.err}</pre>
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
    box.style.cssText = 'padding:24px;white-space:pre-wrap;font:13px system-ui';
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
