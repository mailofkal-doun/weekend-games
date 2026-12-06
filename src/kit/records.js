import { playerById } from './players.js';

/**
 * 랭킹용 기록. 이 폰 안에만 저장한다(서버 없음).
 * - 기록형(time): 게임별·사람별 최고 기록(초, 낮을수록 좋음)
 * - 승패형(match): 게임별·사람별 [승, 패, 무]. 사람끼리(h)와 컴퓨터와(c)를 따로 센다
 * 저장 모양: {v:1, time: {게임: {id: 초}}, match: {게임: {id: {h:[승,패,무], c:[승,패,무]}}}}
 */

const KEY = 'wg:records';
const OUTCOMES = { w: 0, l: 1, d: 2 };
const MAX_SEC = 24 * 3600;

const store = (s) => s ?? globalThis.localStorage;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const okId = (id) => playerById(id) !== null;
// 게임 id 형식(registry)만 받는다. '__proto__' 같은 키가 저장값에 섞여도 무시한다
const okGame = (g) => typeof g === 'string' && /^[a-z0-9-]{1,40}$/.test(g);
const okTriple = (t) => Array.isArray(t) && t.length === 3 && t.every((n) => Number.isInteger(n) && n >= 0);

/** 깨진 값은 버리고 맞는 것만 살린다 */
export function loadRecords(storage) {
  let raw = null;
  try {
    raw = JSON.parse(store(storage)?.getItem(KEY) ?? 'null');
  } catch {
    raw = null;
  }
  const out = { time: {}, match: {} };
  for (const [game, rows] of Object.entries(isObj(raw?.time) ? raw.time : {})) {
    if (!okGame(game) || !isObj(rows)) continue;
    for (const [id, sec] of Object.entries(rows)) {
      if (okId(id) && Number.isFinite(sec) && sec > 0 && sec < MAX_SEC) (out.time[game] ??= {})[id] = sec;
    }
  }
  for (const [game, rows] of Object.entries(isObj(raw?.match) ? raw.match : {})) {
    if (!okGame(game) || !isObj(rows)) continue;
    for (const [id, r] of Object.entries(rows)) {
      if (!okId(id) || !isObj(r)) continue;
      const h = okTriple(r.h) ? r.h.slice() : [0, 0, 0];
      const c = okTriple(r.c) ? r.c.slice() : [0, 0, 0];
      (out.match[game] ??= {})[id] = { h, c };
    }
  }
  return out;
}

function save(rec, storage) {
  const s = store(storage);
  if (!s) return false;
  try {
    s.setItem(KEY, JSON.stringify({ v: 1, ...rec }));
    return true;
  } catch {
    return false;
  }
}

export function getBestTime(game, id, storage) {
  return loadRecords(storage).time[game]?.[id] ?? null;
}

/** 더 빠른 기록이면 저장하고 true */
export function saveBestTime(game, id, sec, storage) {
  if (!okGame(game) || !okId(id) || !Number.isFinite(sec) || sec <= 0 || sec >= MAX_SEC) return false;
  const rec = loadRecords(storage);
  const prev = rec.time[game]?.[id];
  if (prev !== undefined && prev <= sec) return false;
  (rec.time[game] ??= {})[id] = sec;
  return save(rec, storage);
}

/** vs: 'h'(사람) | 'c'(컴퓨터), outcome: 'w' | 'l' | 'd' */
export function addMatch(game, id, vs, outcome, storage) {
  if (!okGame(game) || !okId(id) || (vs !== 'h' && vs !== 'c') || !(outcome in OUTCOMES)) return false;
  const rec = loadRecords(storage);
  const row = ((rec.match[game] ??= {})[id] ??= { h: [0, 0, 0], c: [0, 0, 0] });
  row[vs][OUTCOMES[outcome]] += 1;
  return save(rec, storage);
}

/** 별명을 지울 때 그 사람 기록도 지운다 */
export function removeRecords(id, storage) {
  const rec = loadRecords(storage);
  for (const part of [rec.time, rec.match]) for (const rows of Object.values(part)) delete rows[id];
  return save(rec, storage);
}

/** 기록형 랭킹: 지금 있는 별명 중 기록이 있는 사람만, 빠른 순 */
export function timeRanking(game, players, storage) {
  const rows = loadRecords(storage).time[game] ?? {};
  return players
    .filter((p) => rows[p.id] !== undefined)
    .map((p) => ({ player: p, sec: rows[p.id] }))
    .sort((x, y) => x.sec - y.sec || x.player.name.localeCompare(y.player.name, 'ko'));
}

/** 승패형 랭킹: 한 판이라도 한 사람만. 승 많은 순 → 패 적은 순 → 무 많은 순 */
export function matchRanking(game, vs, players, storage) {
  const rows = loadRecords(storage).match[game] ?? {};
  return players
    .map((p) => {
      const [w, l, d] = rows[p.id]?.[vs] ?? [0, 0, 0];
      return { player: p, w, l, d };
    })
    .filter((r) => r.w + r.l + r.d > 0)
    .sort((x, y) => y.w - x.w || x.l - y.l || y.d - x.d || x.player.name.localeCompare(y.player.name, 'ko'));
}

/**
 * 게임에 넘기는 기록 도우미. players[0]은 1P(혼자·각자 폰에서는 나), players[1]은 둘이 한 폰의 2P.
 * 손님(null)은 기록하지 않는다. 각자 폰의 상대는 다른 폰 사람이라 이 폰에는 내 기록만 남긴다.
 */
export function createStats({ gameId, mode, players, storage }) {
  const vs = mode === 'solo' ? 'c' : 'h';
  const p0 = players[0] ?? null;
  const legacyKey = `wg:best:${gameId}`;
  return {
    players,
    /** 같은 게임·모드로 자리만 바꾼 도우미. 토너먼트는 판마다 두 사람이 바뀐다 */
    withPlayers: (next) => createStats({ gameId, mode, players: next, storage }),
    /** winner: 0 | 1 | null(비김) */
    match(winner) {
      players.forEach((p, i) => {
        if (!p || i > 1) return;
        addMatch(gameId, p.id, vs, winner === null ? 'd' : winner === i ? 'w' : 'l', storage);
      });
    },
    /** 1P 최고 기록. 별명 없이 하면 예전처럼 이 폰 전체 기록 하나를 쓴다 */
    best() {
      if (p0) return getBestTime(gameId, p0.id, storage);
      try {
        const v = Number(store(storage)?.getItem(legacyKey));
        return Number.isFinite(v) && v > 0 ? v : null;
      } catch {
        return null;
      }
    },
    saveBest(sec) {
      if (p0) return saveBestTime(gameId, p0.id, sec, storage);
      try {
        store(storage)?.setItem(legacyKey, String(sec));
        return true;
      } catch {
        return false;
      }
    },
  };
}
