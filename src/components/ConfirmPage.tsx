/** 출하계획 업무: 차주 출하계획 확정 (엑셀 양식을 받은 뒤 화면을 채움) */
export function ConfirmPage() {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[clamp(26px,4vw,36px)] leading-tight font-bold">차주 출하계획 확정</h1>
        <p className="text-sm text-[var(--muted)]">다음 주 출하계획을 확정하는 화면입니다.</p>
      </div>
      <div className="card py-14 text-center">
        <p className="text-lg font-semibold">준비 중</p>
        <p className="mt-1 text-sm text-[var(--muted)]">사용하시는 엑셀 양식을 받으면 같은 모양으로 만듭니다.</p>
      </div>
    </div>
  );
}
