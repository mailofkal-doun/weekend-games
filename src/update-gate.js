/**
 * 새 버전을 언제 적용할지 정한다. 게임 중에 다시 불러오면 하던 판과 각자 폰 방이 끊기므로,
 * 허브에 있을 때만 바로 다시 불러오고 게임 중이면 허브로 돌아왔을 때 한 번 다시 불러온다.
 * isHub() → 지금 허브 화면인지, reload() → 페이지 다시 불러오기
 */
export function createUpdateGate({ isHub, reload }) {
  let pending = false;
  return {
    /** 새 서비스 워커가 자리 잡았을 때(onNeedReload) */
    needReload() {
      if (isHub()) reload();
      else pending = true;
    },
    /** 허브를 그린 직후 */
    hubShown() {
      if (!pending) return;
      pending = false;
      reload();
    },
  };
}

/** 앱이 다시 보일 때마다(백그라운드에서 돌아옴) 새 버전이 있는지 묻는다 */
export function checkWhenVisible(registration, doc) {
  if (!registration) return;
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'visible') registration.update().catch(() => {});
  });
}
