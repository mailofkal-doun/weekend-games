import { AnimationMixer } from 'three';

/** 모델 하나의 애니메이션. 한 번에 한 동작을 fade초 crossfade로 바꿔 튼다 */
export function createClipPlayer(model, { fade = 0.15 } = {}) {
  const mixer = new AnimationMixer(model);
  let cur = null;
  return {
    mixer,
    action: (clip) => (clip ? mixer.clipAction(clip) : null),
    /** 지금 주로 트는 동작. 다른 방법(fadeIn 등)으로 바꿨으면 직접 적어 둔다 */
    get current() {
      return cur;
    },
    set current(a) {
      cur = a;
    },
    fadeTo(next) {
      if (!next || next === cur) return;
      next.reset().setEffectiveWeight(1).play();
      if (cur) cur.crossFadeTo(next, fade, false);
      cur = next;
    },
    stopAll() {
      mixer.stopAllAction();
      cur = null;
    },
    update(dt) {
      mixer.update(dt);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    },
  };
}
