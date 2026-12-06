/**
 * 토너먼트 대진표 로직과 저장. 선수는 허브 별명 번호("동물.색", players.js)이고 2~8명이 한다.
 * 4명 이하는 4강, 5~8명은 8강부터. 빈자리(null)는 부전승으로 상대 없이 바로 올라간다. 화면 코드는 cup-ui.js.
 */
import { playerById } from '../../kit/players.js';

export const CUP_RULES = { standard: '정식 규칙', easy: '이지 모드', item: '아이템 모드' };
export const CUP_CLOCKS = [0, 3, 5, 10];
export const CUP_MIN = 2;
export const CUP_MAX = 8;

const STORAGE_KEY = 'wg:chess:cup';
/** 빈자리를 넣는 첫 판 경기 순서. 8강은 위·아래 반쪽에 번갈아 넣는다 */
const BYE_ORDER = { 4: [0, 1], 8: [0, 2, 1, 3] };

const isSide = (s) => s === 0 || s === 1;
const okId = (id) => typeof id === 'string' && playerById(id)?.id === id;
const cupSize = (n) => (n <= 4 ? 4 : 8);
const isMatch = (cup, m) => Number.isInteger(m) && m >= 0 && m < cup.size - 1;

/**
 * rng로 섞은(Fisher–Yates) 새 대진표. ids는 서로 다른 별명 번호 2~8개.
 * 경기 번호: 첫 판이 0부터, 그다음 판이 이어서, 결승이 마지막(size - 2). slots[2m], slots[2m+1]이 첫 판 m번 경기 두 자리
 */
export function createCup({ rules, clock, ids, rng = Math.random }) {
  if (!Object.hasOwn(CUP_RULES, rules)) throw new RangeError('rules');
  if (!CUP_CLOCKS.includes(clock)) throw new RangeError('clock');
  if (!Array.isArray(ids) || ids.length < CUP_MIN || ids.length > CUP_MAX) throw new RangeError('players');
  if (!ids.every(okId) || new Set(ids).size !== ids.length) throw new RangeError('players');
  const order = ids.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const size = cupSize(order.length);
  const byes = new Set(BYE_ORDER[size].slice(0, size - order.length));
  const slots = [];
  let k = 0;
  for (let m = 0; m < size / 2; m++) {
    slots.push(order[k++]);
    slots.push(byes.has(m) ? null : order[k++]);
  }
  return { v: 2, rules, clock, size, slots, results: new Array(size - 1).fill(null), log: [] };
}

/** 첫 판에서 한 자리가 빈 경기(부전승) */
export function isBye(cup, m) {
  return Number.isInteger(m) && m >= 0 && m < cup.size / 2 && (cup.slots[2 * m] === null || cup.slots[2 * m + 1] === null);
}

/** m번 경기 s번 자리(0 흰색, 1 검은색)의 별명 번호. 첫 판의 빈자리, 앞 경기가 안 끝난 자리는 null */
export function slotOf(cup, m, s) {
  if (!isMatch(cup, m) || !isSide(s)) return null;
  const half = cup.size / 2;
  if (m < half) return cup.slots[2 * m + s] ?? null;
  return winnerOf(cup, 2 * (m - half) + s);
}

function winnerOf(cup, m) {
  if (isBye(cup, m)) return cup.slots[2 * m] ?? cup.slots[2 * m + 1];
  const r = cup.results[m];
  return isSide(r) ? slotOf(cup, m, r) : null;
}

/** 두 선수가 정해진 경기의 [흰색, 검은색]. 부전승 경기, 선수 미정이면 null */
export function matchPlayers(cup, m) {
  if (!isMatch(cup, m) || isBye(cup, m)) return null;
  const a = slotOf(cup, m, 0);
  const b = slotOf(cup, m, 1);
  return a === null || b === null ? null : [a, b];
}

/** 두 선수가 정해졌고 아직 결과가 없는 경기 */
export function playableMatches(cup) {
  const out = [];
  for (let m = 0; m < cup.size - 1; m++) {
    if (cup.results[m] === null && matchPlayers(cup, m)) out.push(m);
  }
  return out;
}

/** 새 대진표를 돌려준다. 할 수 없는 경기면 오류 */
export function setWinner(cup, m, side) {
  if (!isMatch(cup, m) || !isSide(side)) throw new RangeError('match or side');
  if (!playableMatches(cup).includes(m)) throw new Error('not playable');
  const results = cup.results.slice();
  results[m] = side;
  return { ...cup, slots: cup.slots.slice(), results, log: [...cup.log, m] };
}

/** 가장 나중에 정한 결과를 지운 새 대진표. 지울 게 없으면 그대로 */
export function undoLast(cup) {
  if (cup.log.length === 0) return cup;
  const m = cup.log[cup.log.length - 1];
  const results = cup.results.slice();
  results[m] = null;
  return { ...cup, slots: cup.slots.slice(), results, log: cup.log.slice(0, -1) };
}

/**
 * 이 폰에서 둔 경기의 이긴 자리. 첫 자리가 흰색이다.
 * 비기면 남은 말 점수(scores {w, b})가 높은 쪽, 점수도 같으면 null(한 판 더)
 */
export function cupSideOf(result, scores) {
  if (!result) return null;
  if (result.winner === 'w') return 0;
  if (result.winner === 'b') return 1;
  if (scores.w === scores.b) return null;
  return scores.w > scores.b ? 0 : 1;
}

/** 랭킹에 넣을 별명. 대진을 짠 뒤 허브에서 지운 별명은 null(기록 안 함) */
export function cupPlayers(ids, list) {
  return ids.map((id) => list.find((p) => p.id === id) ?? null);
}

export function champion(cup) {
  return winnerOf(cup, cup.size - 2);
}

export function roundName(cup, m) {
  if (m === cup.size - 2) return '결승';
  if (m >= cup.size - 4) return '4강';
  return '8강';
}

export function saveCup(cup, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(cup));
    return true;
  } catch {
    return false;
  }
}

/** 저장된 값이 조금이라도 이상하면 null. 0.1.2의 동물 대진표(v:1)도 null */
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
  if (d.v !== 2) return null;
  if (typeof d.rules !== 'string' || !Object.hasOwn(CUP_RULES, d.rules)) return null;
  if (!CUP_CLOCKS.includes(d.clock)) return null;
  const { size, slots, results, log } = d;
  if (size !== 4 && size !== 8) return null;
  if (!Array.isArray(slots) || slots.length !== size || !slots.every((s) => s === null || okId(s))) return null;
  const ids = slots.filter((s) => s !== null);
  if (new Set(ids).size !== ids.length || ids.length < CUP_MIN || cupSize(ids.length) !== size) return null;
  for (let m = 0; m < size / 2; m++) if (slots[2 * m] === null && slots[2 * m + 1] === null) return null;
  const n = size - 1;
  if (!Array.isArray(results) || results.length !== n) return null;
  if (!results.every((r) => r === null || isSide(r))) return null;
  if (!Array.isArray(log) || !log.every((m) => Number.isInteger(m) && m >= 0 && m < n)) return null;
  if (new Set(log).size !== log.length || log.length !== results.filter((r) => r !== null).length) return null;
  if (!log.every((m) => results[m] !== null)) return null;
  // 기록 순서대로 다시 두어 보며 앞 경기가 먼저 끝났는지, 부전승 경기에 결과가 없는지 확인한다
  let cup = { v: 2, rules: d.rules, clock: d.clock, size, slots: slots.slice(), results: new Array(n).fill(null), log: [] };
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
