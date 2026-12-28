/**
 * 그림 저장: claude.ai 저장 기능(downloads).
 * Claude iOS 앱에서는 공유 창이 열리고, 안드로이드 앱·브라우저에서는 파일로 저장됩니다.
 */
type Downloads = { save(r: { filename: string; data: Blob }): Promise<{ status: string }> };
type W = { claude?: { use(n: string): Promise<unknown> } };

let dl: Promise<Downloads | null> | null = null;
export function downloads() {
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

export type SendResult = 'saved' | 'cancel' | 'host' | 'no';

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
  saved: '그림을 저장했습니다. 카카오톡 대화방에서 ＋ → 앨범(또는 파일)에서 보내세요.',
  cancel: '',
  host: '이 앱에서는 파일 저장이 안 됩니다. 크롬 같은 인터넷 브라우저로 claude.ai에 들어가서 다시 해보세요.',
  no: '이 화면에서는 보내기·저장이 막혀 있습니다. 그림을 크게 띄워 화면 캡처해서 카톡으로 보내세요.',
};

/** 파일 저장: claude.ai 저장 기능, 안 되면 브라우저 다운로드 */
export async function saveFile(blob: Blob, fileName: string): Promise<SendResult> {
  const res = await saveImage(blob, fileName);
  if (res !== 'no') return res;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'saved';
}
