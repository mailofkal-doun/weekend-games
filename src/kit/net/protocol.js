/**
 * 각자 폰 메시지. 메시지 하나는 {t: 종류, ...값} 모양의 JSON 문자열 한 줄이다.
 * 받은 값은 믿지 않는다. decode는 모양만 걸러 내고, 숫자 범위는 쓰는 쪽이 다시 확인한다.
 */

export const PROTOCOL_VERSION = 1;

// ready~timeup은 체스(차례로 두는 게임)용, who·say는 정해진 문구 대화(talk.js)용
export const MSG_TYPES = ['hello', 'accept', 'reject', 'input', 'snap', 'start', 'pos', 'finish', 'ping', 'bye', 'ready', 'setup', 'move', 'item', 'resign', 'timeup', 'who', 'say'];

/** 받는 메시지 최대 길이(글자 수). 정상 메시지는 200자 안쪽이다 */
export const MAX_LENGTH = 8 * 1024;

export function encode(msg) {
  return JSON.stringify(msg);
}

/** JSON이 아니거나, 8KB를 넘거나, 객체가 아니거나, 모르는 종류면 null */
export function decode(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_LENGTH) return null;
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return null;
  }
  if (msg === null || typeof msg !== 'object' || Array.isArray(msg)) return null;
  if (typeof msg.t !== 'string' || !MSG_TYPES.includes(msg.t)) return null;
  return msg;
}

/** 손님이 연결되자마자 보내는 인사. 앱 버전이 같아야 같은 게임 코드로 논다 */
export function makeHello(appVersion) {
  return { t: 'hello', v: PROTOCOL_VERSION, app: appVersion };
}

export function checkHello(msg, appVersion) {
  if (msg?.t !== 'hello' || !Number.isInteger(msg.v) || typeof msg.app !== 'string') {
    return { ok: false, reason: 'malformed' };
  }
  if (msg.v !== PROTOCOL_VERSION || msg.app !== appVersion) return { ok: false, reason: 'version' };
  return { ok: true };
}
