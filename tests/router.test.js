import { test, expect } from 'vitest';
import { parseRoute, replaceWithHub } from '../src/router.js';

test('빈 해시는 허브', () => {
  expect(parseRoute('')).toEqual({ name: 'hub' });
  expect(parseRoute('#/')).toEqual({ name: 'hub' });
});
test('플레이 경로', () => {
  expect(parseRoute('#/play/arena/local2p')).toEqual({ name: 'play', gameId: 'arena', mode: 'local2p' });
  expect(parseRoute('#/play/arena/solo')).toEqual({ name: 'play', gameId: 'arena', mode: 'solo' });
  expect(parseRoute('#/play/arena/online')).toEqual({ name: 'play', gameId: 'arena', mode: 'online' });
  expect(parseRoute('#/play/chess/cup')).toEqual({ name: 'play', gameId: 'chess', mode: 'cup' });
});
test('모르는 모드나 빠진 값은 허브', () => {
  expect(parseRoute('#/play/arena/weird')).toEqual({ name: 'hub' });
  expect(parseRoute('#/play/arena')).toEqual({ name: 'hub' });
  expect(parseRoute('#/play//solo')).toEqual({ name: 'hub' });
  expect(parseRoute('#/nothing')).toEqual({ name: 'hub' });
});
test('제작 기록과 만든 사람들', () => {
  expect(parseRoute('#/log')).toEqual({ name: 'log' });
  expect(parseRoute('#/credits')).toEqual({ name: 'credits' });
});
test('랭킹과 별명 화면', () => {
  expect(parseRoute('#/rank')).toEqual({ name: 'rank' });
  expect(parseRoute('#/players')).toEqual({ name: 'players' });
  expect(parseRoute('#/rank/x')).toEqual({ name: 'hub' });
});

test('해시 뒤 ?debug=1 같은 쿼리는 경로 판단에서 뺀다', () => {
  expect(parseRoute('#/play/arena/solo?debug=1')).toEqual({ name: 'play', gameId: 'arena', mode: 'solo' });
  expect(parseRoute('#/?debug=1')).toEqual({ name: 'hub' });
  expect(parseRoute('#/log?debug=1')).toEqual({ name: 'log' });
});

test('허브로 갈 때는 기록을 바꿔치기한다 (뒤로 가기로 게임에 다시 들어가지 않게)', () => {
  const calls = [];
  const loc = { hash: '#/play/arena/solo', replace: (u) => calls.push(u) };
  replaceWithHub(loc);
  expect(calls).toEqual(['#/']);
  expect(loc.hash).toBe('#/play/arena/solo');
});
