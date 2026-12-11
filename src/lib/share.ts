/**
 * 그림 보내기 (카톡 등)
 * 1) 휴대폰·태블릿 공유 창 (navigator.share) — 일반 브라우저에서 열었을 때
 * 2) claude.ai 저장 기능(downloads) — Claude iOS 앱에서는 공유 창, 안드로이드 앱·브라우저에서는 파일 저장
 */
type Downloads = { save(r: { filename: string; data: Blob }): Promise<{ status: string }> };
type W = { claude?: { use(n: string): Promise<unknown> } };

let dl: Promise<Downloads | null> | null = null;
function downloads() {
  if (!dl) {
    dl = (async () => {
      const c = (window as unknown as W).claude;
      if (!c?.use) return null;
      try { return (await c.use('downloads')) as Downloads | null; } catch { return null; }
    })();
  }
  return dl;
}

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('blob'))), 'image/png'));

export type SendResult = 'shared' | 'saved' | 'cancel' | 'host' | 'no';

/** 공유 창을 먼저, 안 되면 저장으로. */
export async function sendImage(canvas: HTMLCanvasElement, fileName: string, title: string): Promise<SendResult> {
  const blob = await toBlob(canvas);
  try {
    const data: ShareData = { files: [new File([blob], fileName, { type: 'image/png' })], title };
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      await navigator.share(data);
      return 'shared';
    }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return 'cancel';
    // NotAllowedError 등: 이 화면에서 공유가 막힘 → 저장으로
  }
  return saveImage(blob, fileName);
}

/** claude.ai 저장 기능으로 파일 저장 (iOS 앱은 공유 창이 열림) */
export async function saveImage(data: Blob | HTMLCanvasElement, fileName: string): Promise<SendResult> {
  const blob = data instanceof Blob ? data : await toBlob(data);
  const d = await downloads();
  if (!d) return 'no';
  try {
    await d.save({ filename: fileName, data: blob });
    return 'saved';
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === 'declined') return 'cancel';
    if (code === 'host_unavailable') return 'host';
    return 'no';
  }
}

export const SEND_MSG: Record<SendResult, string> = {
  shared: '',
  saved: '그림을 저장했습니다. 카카오톡 대화방에서 ＋ → 앨범(또는 파일)에서 보내세요.',
  cancel: '',
  host: '이 앱에서는 파일 저장이 안 됩니다. 크롬 같은 인터넷 브라우저로 claude.ai에 들어가서 다시 해보세요.',
  no: '이 화면에서는 보내기·저장이 막혀 있습니다. 그림을 크게 띄워 화면 캡처해서 카톡으로 보내세요.',
};
