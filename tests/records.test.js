import { test, expect } from 'vitest';
import { playerOf } from '../src/kit/players.js';
import { loadRecords, getBestTime, saveBestTime, addMatch, removeRecords, timeRanking, matchRanking, createStats } from '../src/kit/records.js';

function memStore(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

const A = playerOf(0, 0);
const B = playerOf(1, 1);
const C = playerOf(2, 2);

test('기록형: 더 빠를 때만 바꾼다', () => {
  const s = memStore();
  expect(saveBestTime('obby', A.id, 42.3, s)).toBe(true);
  expect(saveBestTime('obby', A.id, 50, s)).toBe(false);
  expect(saveBestTime('obby', A.id, 42.3, s)).toBe(false);
  expect(saveBestTime('obby', A.id, 39.9, s)).toBe(true);
  expect(getBestTime('obby', A.id, s)).toBe(39.9);
  expect(getBestTime('obby', B.id, s)).toBe(null);
  for (const sec of [0, -1, NaN, Infinity, 86400]) expect(saveBestTime('obby', B.id, sec, s)).toBe(false);
  expect(saveBestTime('obby', 'bad', 10, s)).toBe(false);
  expect(saveBestTime('__proto__', A.id, 10, s)).toBe(false);
});

test('승패형: 사람끼리(h)와 컴퓨터와(c)를 따로 센다', () => {
  const s = memStore();
  addMatch('chess', A.id, 'h', 'w', s);
  addMatch('chess', A.id, 'h', 'w', s);
  addMatch('chess', A.id, 'h', 'd', s);
  addMatch('chess', A.id, 'c', 'l', s);
  expect(loadRecords(s).match.chess[A.id]).toEqual({ h: [2, 0, 1], c: [0, 1, 0] });
  expect(addMatch('chess', A.id, 'x', 'w', s)).toBe(false);
  expect(addMatch('chess', A.id, 'h', 'win', s)).toBe(false);
  expect(addMatch('chess', 'bad', 'h', 'w', s)).toBe(false);
});

test('승패 랭킹: 승 많은 순 → 패 적은 순 → 무 많은 순, 기록 없는 사람과 지운 별명은 빠진다', () => {
  const s = memStore();
  const play = (p, ...outs) => outs.forEach((o) => addMatch('arena', p.id, 'h', o, s));
  play(A, 'w', 'w', 'l');
  play(B, 'w', 'w');
  play(C, 'l');
  addMatch('arena', playerOf(3, 3).id, 'h', 'w', s);
  const rows = matchRanking('arena', 'h', [A, B, C, playerOf(4, 4)], s);
  expect(rows.map((r) => [r.player.id, r.w, r.l, r.d])).toEqual([
    [B.id, 2, 0, 0],
    [A.id, 2, 1, 0],
    [C.id, 0, 1, 0],
  ]);
  expect(matchRanking('arena', 'c', [A, B, C], s)).toEqual([]);
});

test('기록 랭킹: 빠른 순', () => {
  const s = memStore();
  saveBestTime('obby', A.id, 61.2, s);
  saveBestTime('obby', B.id, 48.5, s);
  expect(timeRanking('obby', [A, B, C], s).map((r) => [r.player.id, r.sec])).toEqual([
    [B.id, 48.5],
    [A.id, 61.2],
  ]);
});

test('removeRecords: 별명을 지우면 그 사람 기록만 모두 지운다', () => {
  const s = memStore();
  saveBestTime('obby', A.id, 50, s);
  addMatch('chess', A.id, 'c', 'w', s);
  addMatch('chess', B.id, 'c', 'w', s);
  removeRecords(A.id, s);
  expect(getBestTime('obby', A.id, s)).toBe(null);
  expect(loadRecords(s).match.chess).toEqual({ [B.id]: { h: [0, 0, 0], c: [1, 0, 0] } });
});

test('깨진 저장값: 맞는 것만 살리고 이상한 게임 키는 버린다', () => {
  expect(loadRecords(memStore({ 'wg:records': '{{' }))).toEqual({ time: {}, match: {} });
  // "__proto__"는 객체 글자로 쓰면 키가 안 되므로 JSON 문자열로 직접 넣는다
  const raw =
    '{"v":1,"time":{"obby":{"0.0":30,"1.1":-5,"bad":10,"2.2":"x"},"__proto__":{"0.0":1},"BAD KEY":{"0.0":1}},' +
    '"match":{"chess":{"0.0":{"h":[1,2,3],"c":[1,-1,0]},"1.1":"x"},"arena":[],"__proto__":{"0.0":{"h":[1,0,0]}}}}';
  const rec = loadRecords(memStore({ 'wg:records': raw }));
  expect(rec).toEqual({ time: { obby: { [A.id]: 30 } }, match: { chess: { [A.id]: { h: [1, 2, 3], c: [0, 0, 0] } } } });
  expect({}.hasOwnProperty.call(Object.prototype, A.id)).toBe(false);
});

test('createStats 혼자: 컴퓨터와 기록, 1P만', () => {
  const s = memStore();
  const stats = createStats({ gameId: 'chess', mode: 'solo', players: [A], storage: s });
  stats.match(0);
  stats.match(1);
  stats.match(null);
  expect(loadRecords(s).match.chess[A.id]).toEqual({ h: [0, 0, 0], c: [1, 1, 1] });
});

test('createStats 둘이 한 폰: 두 자리 모두 사람끼리로 기록, 손님(null)은 기록 안 함', () => {
  const s = memStore();
  createStats({ gameId: 'arena', mode: 'local2p', players: [A, B], storage: s }).match(1);
  createStats({ gameId: 'arena', mode: 'local2p', players: [null, B], storage: s }).match(null);
  const m = loadRecords(s).match.arena;
  expect(m[A.id].h).toEqual([0, 1, 0]);
  expect(m[B.id].h).toEqual([1, 0, 1]);
});

test('createStats withPlayers: 같은 게임·모드로 자리만 바꾼다(토너먼트는 판마다 두 사람이 바뀐다)', () => {
  const s = memStore();
  const base = createStats({ gameId: 'chess', mode: 'cup', players: [null, null], storage: s });
  base.match(0);
  expect(loadRecords(s).match).toEqual({});
  base.withPlayers([A, B]).match(null);
  base.withPlayers([B, null]).match(0);
  const m = loadRecords(s).match.chess;
  expect(m[A.id]).toEqual({ h: [0, 0, 1], c: [0, 0, 0] });
  expect(m[B.id]).toEqual({ h: [1, 0, 1], c: [0, 0, 0] });
  expect(base.players).toEqual([null, null]);
});

test('createStats 각자 폰: 이 폰에는 내 기록만', () => {
  const s = memStore();
  createStats({ gameId: 'chess', mode: 'online', players: [A], storage: s }).match(0);
  expect(loadRecords(s).match.chess).toEqual({ [A.id]: { h: [1, 0, 0], c: [0, 0, 0] } });
});

test('createStats 최고 기록: 별명이 있으면 그 사람 것, 없으면 예전 폰 기록(wg:best:obby)', () => {
  const s = memStore({ 'wg:best:obby': '55.5' });
  const mine = createStats({ gameId: 'obby', mode: 'solo', players: [A], storage: s });
  expect(mine.best()).toBe(null);
  expect(mine.saveBest(40.1)).toBe(true);
  expect(mine.best()).toBe(40.1);
  const guest = createStats({ gameId: 'obby', mode: 'solo', players: [null], storage: s });
  expect(guest.best()).toBe(55.5);
  guest.saveBest(50.2);
  expect(s.m.get('wg:best:obby')).toBe('50.2');
  expect(getBestTime('obby', A.id, s)).toBe(40.1);
});
