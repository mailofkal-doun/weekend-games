/** 방 코드는 숫자 4자리. Peer ID에는 이 앱의 고정 앞머리와 코드만 들어간다(개인 정보 없음) */
const PREFIX = 'wg-k7q2-';

export function generateCode(rand = Math.random) {
  const n = Math.min(9999, Math.max(0, Math.floor(rand() * 10000)));
  return String(n).padStart(4, '0');
}

export function isValidCode(s) {
  return typeof s === 'string' && /^[0-9]{4}$/.test(s);
}

export function peerIdFor(code) {
  return `${PREFIX}${code}`;
}

/** 마지막으로 받은 때에서 limitMs를 넘겼으면 끊긴 것으로 본다 */
export function isTimedOut(lastSeenMs, nowMs, limitMs = 3000) {
  return nowMs - lastSeenMs > limitMs;
}
