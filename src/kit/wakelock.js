/**
 * 화면이 꺼지지 않게 한다(각자 폰처럼 친구를 기다리는 동안).
 * 앱이 가려지면 브라우저가 잠금을 풀어 버리므로, 다시 보일 때 다시 건다.
 * 지원하지 않거나 거절되면 조용히 넘어간다. 돌려준 함수를 부르면 놓는다.
 */
export function keepScreenOn({ nav = globalThis.navigator, doc = globalThis.document } = {}) {
  let lock = null;
  let on = true;

  const drop = (l) => {
    try {
      l?.release()?.catch?.(() => {});
    } catch {
      // 이미 풀린 잠금
    }
  };

  async function take() {
    if (!on || !nav?.wakeLock || doc?.visibilityState !== 'visible') return;
    try {
      const l = await nav.wakeLock.request('screen');
      if (on) lock = l;
      else drop(l);
    } catch {
      // 배터리 절약 모드 등으로 거절됨
    }
  }

  const onVisible = () => {
    if (doc.visibilityState === 'visible' && (!lock || lock.released)) take();
  };

  doc?.addEventListener?.('visibilitychange', onVisible);
  take();

  return function release() {
    if (!on) return;
    on = false;
    doc?.removeEventListener?.('visibilitychange', onVisible);
    drop(lock);
    lock = null;
  };
}
