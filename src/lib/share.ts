/** 그림을 휴대폰·태블릿 공유 창으로 보냄 (카카오톡 선택). 성공 'ok', 사용자가 닫음 'cancel', 못 함 'no' */
export async function shareImage(canvas: HTMLCanvasElement, fileName: string, title: string): Promise<'ok' | 'cancel' | 'no'> {
  try {
    const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('blob'))), 'image/png'));
    const file = new File([blob], fileName, { type: 'image/png' });
    const data: ShareData = { files: [file], title };
    if (!navigator.share || (navigator.canShare && !navigator.canShare(data))) return 'no';
    await navigator.share(data);
    return 'ok';
  } catch (e) {
    return (e as Error)?.name === 'AbortError' ? 'cancel' : 'no';
  }
}

export const SHARE_FAIL = '이 화면에서는 바로 공유가 막혀 있습니다. 아래 그림을 길게 눌러 「이미지 공유」(또는 저장 후 카톡에서 사진 보내기)를 하세요.';
