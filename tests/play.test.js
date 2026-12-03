import { test, expect, vi } from 'vitest';
import { resolvePlay, mountPlay } from '../src/play.js';
import { GAMES } from '../src/games/registry.js';

const games = [
  { id: 'arena', modes: ['solo', 'local2p'], load: () => Promise.resolve({}) },
  { id: 'obby', modes: ['solo'], load: () => Promise.resolve({}) },
];
const play = (gameId, mode) => ({ name: 'play', gameId, mode });

test('resolvePlay: 있는 게임과 모드면 항목', () => {
  expect(resolvePlay(play('arena', 'local2p'), games)).toBe(games[0]);
  expect(resolvePlay(play('obby', 'solo'), games)).toBe(games[1]);
});

test('resolvePlay: 모르는 게임, 없는 모드, 다른 경로는 null', () => {
  expect(resolvePlay(play('nope', 'solo'), games)).toBe(null);
  expect(resolvePlay(play('obby', 'local2p'), games)).toBe(null);
  expect(resolvePlay(play('arena', 'online'), games)).toBe(null);
  expect(resolvePlay({ name: 'hub' }, games)).toBe(null);
  expect(resolvePlay(play('toString', 'solo'), games)).toBe(null);
});

test('mountPlay: 못 찾으면 화면을 건드리지 않고 허브로 + 안내', () => {
  const goHub = vi.fn();
  const teardown = mountPlay(play('nope', 'solo'), { games, goHub });
  expect(goHub).toHaveBeenCalledWith('게임을 찾을 수 없어요');
  expect(typeof teardown).toBe('function');
  expect(() => teardown()).not.toThrow();
});

test('registry: 아레나는 혼자·둘이 한 폰, 제목은 1~12자', () => {
  const arena = GAMES.find((g) => g.id === 'arena');
  expect(arena).toBeDefined();
  // 제목은 아이 요청으로 바뀔 수 있어 값 대신 허브 카드 규칙(1~12자)만 본다
  expect([...arena.title].length).toBeGreaterThan(0);
  expect([...arena.title].length).toBeLessThanOrEqual(12);
  expect(arena.modes).toEqual(['solo', 'local2p']);
  expect(arena.tagline.length).toBeGreaterThan(0);
  expect(arena.tagline.length).toBeLessThanOrEqual(20);
  expect(['#ffd23f', '#ffffff', '#1b2340']).toContain(arena.color);
  expect(typeof arena.load).toBe('function');
});
