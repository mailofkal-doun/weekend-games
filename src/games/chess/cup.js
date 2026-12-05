/** 8강 토너먼트 대진표 로직과 저장. 화면 코드는 cup-ui.js. */

export const ANIMALS = [
  { key: 'lion', name: '사자', emoji: '🦁' },
  { key: 'tiger', name: '호랑이', emoji: '🐯' },
  { key: 'rabbit', name: '토끼', emoji: '🐰' },
  { key: 'fox', name: '여우', emoji: '🦊' },
  { key: 'penguin', name: '펭귄', emoji: '🐧' },
  { key: 'bear', name: '곰', emoji: '🐻' },
  { key: 'panda', name: '판다', emoji: '🐼' },
  { key: 'owl', name: '부엉이', emoji: '🦉' },
];

export const CUP_RULES = { standard: '정식 규칙', easy: '이지 모드', item: '아이템 모드' };
export const CUP_CLOCKS = [0, 3, 5, 10];

const STORAGE_KEY = 'wg:chess:cup';
const MATCHES = 7;
/** 4~6번 경기가 어느 두 경기의 승자끼리 붙는지 */
const FEEDERS = [[0, 1], [2, 3], [4, 5]];

const isSide = (s) => s === 0 || s === 1;
const isMatch = (m) => Number.isInteger(m) && m >= 0 && m < MATCHES;

/** rng로 섞은(Fisher–Yates) 새 대진표. rules/clock이 목록에 없으면 오류 */
export function createCup({ rules, clock, rng = Math.random }) {
  if (!Object.hasOwn(CUP_RULES, rules)) throw new RangeError('rules');
  if (!CUP_CLOCKS.includes(clock)) throw new RangeError('clock');
  const order = ANIMALS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { v: 1, rules, clock, order, results: new Array(MATCHES).fill(null), log: [] };
}

/** m번 경기의 두 동물 번호. 앞 경기 결과가 없으면 null */
export function matchPlayers(cup, m) {
  if (!isMatch(m)) return null;
  if (m < 4) return [cup.order[2 * m], cup.order[2 * m + 1]];
  const [fa, fb] = FEEDERS[m - 4];
  const a = winnerOf(cup, fa);
  const b = winnerOf(cup, fb);
  return a === null || b === null ? null : [a, b];
}

function winnerOf(cup, m) {
  const r = cup.results[m];
  if (r !== 0 && r !== 1) return null;
  return matchPlayers(cup, m)?.[r] ?? null;
}

/** 두 선수가 정해졌고 아직 결과가 없는 경기 */
export function playableMatches(cup) {
  const out = [];
  for (let m = 0; m < MATCHES; m++) {
    if (cup.results[m] === null && matchPlayers(cup, m)) out.push(m);
  }
  return out;
}

/** 새 대진표를 돌려준다. 할 수 없는 경기면 오류 */
export function setWinner(cup, m, side) {
  if (!isMatch(m) || !isSide(side)) throw new RangeError('match or side');
  if (!playableMatches(cup).includes(m)) throw new Error('not playable');
  const results = cup.results.slice();
  results[m] = side;
  return { ...cup, order: cup.order.slice(), results, log: [...cup.log, m] };
}

/** 가장 나중에 정한 결과를 지운 새 대진표. 지울 게 없으면 그대로 */
export function undoLast(cup) {
  if (cup.log.length === 0) return cup;
  const m = cup.log[cup.log.length - 1];
  const results = cup.results.slice();
  results[m] = null;
  return { ...cup, order: cup.order.slice(), results, log: cup.log.slice(0, -1) };
}

export function champion(cup) {
  return winnerOf(cup, 6);
}

export function roundName(m) {
  if (m < 4) return '8강';
  if (m < 6) return '4강';
  return '결승';
}

export function saveCup(cup, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(cup));
    return true;
  } catch {
    return false;
  }
}

/** 저장된 값이 조금이라도 이상하면 null */
export function loadCup(storage = globalThis.localStorage) {
  let data;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (typeof raw !== 'string') return null;
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  return validate(data);
}

function validate(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  if (d.v !== 1) return null;
  if (typeof d.rules !== 'string' || !Object.hasOwn(CUP_RULES, d.rules)) return null;
  if (!CUP_CLOCKS.includes(d.clock)) return null;
  const { order, results, log } = d;
  if (!Array.isArray(order) || order.length !== 8) return null;
  if (new Set(order).size !== 8 || !order.every((x) => Number.isInteger(x) && x >= 0 && x < 8)) return null;
  if (!Array.isArray(results) || results.length !== MATCHES) return null;
  if (!results.every((r) => r === null || r === 0 || r === 1)) return null;
  if (!Array.isArray(log) || !log.every(isMatch) || new Set(log).size !== log.length) return null;
  if (log.length !== results.filter((r) => r !== null).length) return null;
  if (!log.every((m) => results[m] !== null)) return null;
  // 기록 순서대로 다시 두어 보며 앞 경기가 먼저 끝났는지 확인한다
  let cup = { v: 1, rules: d.rules, clock: d.clock, order: order.slice(), results: new Array(MATCHES).fill(null), log: [] };
  for (const m of log) {
    try {
      cup = setWinner(cup, m, results[m]);
    } catch {
      return null;
    }
  }
  return cup;
}

export function clearCup(storage = globalThis.localStorage) {
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // 저장소를 못 쓰면 지울 것도 없다
  }
}
