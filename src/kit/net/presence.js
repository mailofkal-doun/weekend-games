import { isTimedOut } from './roomcode.js';

/**
 * 각자 폰에서 서로의 위치 보이기. 어느 게임이든 방(room)만 있으면 쓴다.
 * 자세(pose) = {x, y, z, ry, anim}. 숫자는 소수 둘째 자리까지 'pos' 메시지로 보낸다.
 * 시간은 update(dt)로만 흐른다(게임 화면이 멈추면 같이 멈춘다).
 */

const LAG_MS = 100;
const STALE_MS = 3000;
const MAX_ANIM = 16;

export const round2 = (v) => Math.round(v * 100) / 100;

/** 마지막으로 보낸 때(ms, 아직 없으면 null)에서 1/hz초가 지났는지. 0.5ms는 프레임 간격 오차 */
export function sendDue(lastMs, nowMs, hz) {
  return lastMs === null || nowMs - lastMs >= 1000 / hz - 0.5;
}

/** 받은 pos 메시지 → 자세. 숫자가 하나라도 유한하지 않으면 null. 동작 이름은 짧은 문자열만(아니면 '') */
export function readPose(msg) {
  const { x, y, z, ry, anim } = msg;
  if (![x, y, z, ry].every(Number.isFinite)) return null;
  return { x, y, z, ry, anim: typeof anim === 'string' && anim.length <= MAX_ANIM ? anim : '' };
}

/** a에서 b로 k(0~1)만큼. 방향 ry는 짧은 쪽으로 돌고, 동작은 b를 따른다 */
export function lerpPose(a, b, k) {
  const d = Math.atan2(Math.sin(b.ry - a.ry), Math.cos(b.ry - a.ry));
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: a.z + (b.z - a.z) * k,
    ry: a.ry + d * k,
    anim: b.anim,
  };
}

/**
 * sendSelf(pose): 1초에 hz번까지만 보낸다(그 사이 부른 것은 버림).
 * others(): 받은 자세 두 개(받을 때 보이던 자세 → 새로 받은 자세) 사이를 100ms에 걸쳐 옮겨 가며 돌려준다.
 *           아직 못 받았거나 3초 넘게 못 받았으면 null.
 */
export function createPresence(room, { hz = 15 } = {}) {
  let clock = 0;
  let lastSent = null;
  let from = null;
  let to = null;
  let at = 0;

  const stale = () => !to || isTimedOut(at, clock, STALE_MS);
  const shown = () => lerpPose(from, to, Math.min(1, (clock - at) / LAG_MS));

  const off = room.onMessage((msg) => {
    if (msg.t !== 'pos') return;
    const pose = readPose(msg);
    if (!pose) return;
    from = stale() ? pose : shown();
    to = pose;
    at = clock;
  });

  return {
    sendSelf(pose) {
      if (!sendDue(lastSent, clock, hz)) return false;
      lastSent = clock;
      room.send({ t: 'pos', x: round2(pose.x), y: round2(pose.y), z: round2(pose.z), ry: round2(pose.ry), anim: pose.anim });
      return true;
    },
    others() {
      return stale() ? null : shown();
    },
    update(dt) {
      if (dt > 0) clock += dt * 1000;
    },
    dispose() {
      off();
      from = null;
      to = null;
    },
  };
}
