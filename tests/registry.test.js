import { test, expect } from 'vitest';
import { GAMES } from '../src/games/registry.js';

test('게임 id는 유일하고 형식이 맞다', () => {
  const ids = GAMES.map((g) => g.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const g of GAMES) {
    expect(g.id).toMatch(/^[a-z0-9-]+$/);
    expect(g.modes.length).toBeGreaterThan(0);
    expect(typeof g.load).toBe('function');
  }
});

test('점프 챌린지: 혼자·각자 폰, 짧은 소개와 3색 중 하나', () => {
  const obby = GAMES.find((g) => g.id === 'obby');
  expect(obby).toBeDefined();
  // 제목은 아이 요청으로 바뀔 수 있어 값 대신 허브 카드 규칙(1~12자)만 본다
  expect([...obby.title].length).toBeGreaterThan(0);
  expect([...obby.title].length).toBeLessThanOrEqual(12);
  expect(obby.modes).toEqual(['solo', 'online']);
  expect(obby.tagline.length).toBeGreaterThan(0);
  expect(obby.tagline.length).toBeLessThanOrEqual(20);
  expect(['#ffd23f', '#ffffff', '#1b2340']).toContain(obby.color);
  expect(typeof obby.load).toBe('function');
});

test('체스: 혼자·둘이 한 폰·각자 폰·토너먼트', () => {
  const chess = GAMES.find((g) => g.id === 'chess');
  expect(chess).toBeDefined();
  expect(chess.modes).toEqual(['solo', 'local2p', 'online', 'cup']);
  expect([...chess.title].length).toBeLessThanOrEqual(12);
  expect([...chess.tagline].length).toBeLessThanOrEqual(20);
  expect(['#ffd23f', '#ffffff', '#1b2340']).toContain(chess.color);
});
