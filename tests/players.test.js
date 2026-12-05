import { test, expect } from 'vitest';
import { ANIMALS, COLORS, MAX_PLAYERS, playerOf, playerById, loadPlayers, addPlayer, setMe, removePlayer, currentPlayer } from '../src/kit/players.js';

function memStore(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

test('별명은 동물 16 × 색 6 조합이고 글자로 받지 않는다', () => {
  expect(ANIMALS).toHaveLength(16);
  expect(COLORS).toHaveLength(6);
  expect(playerOf(0, 0)).toEqual({ id: '0.0', a: 0, c: 0, emoji: ANIMALS[0].e, name: `${COLORS[0].n} ${ANIMALS[0].n}`, color: COLORS[0].hex });
  expect(playerOf(15, 5).id).toBe('15.5');
  for (const [a, c] of [[16, 0], [0, 6], [-1, 0], [1.5, 0], ['1', 0], [null, 0]]) expect(playerOf(a, c)).toBe(null);
});

test('playerById: "동물.색" 형식만 받는다', () => {
  expect(playerById('3.4').name).toBe(`${COLORS[4].n} ${ANIMALS[3].n}`);
  for (const id of ['99.0', '0.9', 'x', '1.2.3', '', null, '__proto__']) expect(playerById(id)).toBe(null);
});

test('addPlayer: 처음 만든 별명이 지금 하는 사람, 같은 조합은 다시 못 만든다', () => {
  const s = memStore();
  expect(loadPlayers(s)).toEqual({ list: [], me: null });
  expect(addPlayer(0, 0, s)).toEqual({ ok: true, player: playerOf(0, 0) });
  expect(addPlayer(2, 1, s).ok).toBe(true);
  expect(loadPlayers(s).me).toBe('2.1');
  expect(addPlayer(0, 0, s)).toEqual({ ok: false, why: 'taken' });
  expect(addPlayer(20, 0, s)).toEqual({ ok: false, why: 'bad' });
  expect(loadPlayers(s).list.map((p) => p.id)).toEqual(['0.0', '2.1']);
});

test(`addPlayer: 한 폰에 ${MAX_PLAYERS}명까지`, () => {
  const s = memStore();
  for (let i = 0; i < MAX_PLAYERS; i++) expect(addPlayer(i, 0, s).ok).toBe(true);
  expect(addPlayer(0, 1, s)).toEqual({ ok: false, why: 'full' });
  expect(loadPlayers(s).list).toHaveLength(MAX_PLAYERS);
});

test('setMe·removePlayer: 지운 사람이 지금 하는 사람이면 첫 사람으로 바뀐다', () => {
  const s = memStore();
  addPlayer(0, 0, s);
  addPlayer(1, 1, s);
  expect(setMe('9.9', s)).toBe(false);
  expect(setMe('0.0', s)).toBe(true);
  expect(currentPlayer(s).id).toBe('0.0');
  expect(removePlayer('0.0', s)).toBe(true);
  expect(loadPlayers(s)).toEqual({ list: [playerOf(1, 1)], me: '1.1' });
  expect(removePlayer('0.0', s)).toBe(false);
  removePlayer('1.1', s);
  expect(loadPlayers(s)).toEqual({ list: [], me: null });
  expect(currentPlayer(s)).toBe(null);
});

test('깨진 저장값: 맞는 별명만 살리고 겹치면 하나만', () => {
  expect(loadPlayers(memStore({ 'wg:players': 'not json' }))).toEqual({ list: [], me: null });
  expect(loadPlayers(memStore({ 'wg:players': '[1,2]' }))).toEqual({ list: [], me: null });
  const raw = JSON.stringify({ v: 1, list: ['1.1', 'bad', '1.1', 7, '99.9', '2.2'], me: 'bad' });
  expect(loadPlayers(memStore({ 'wg:players': raw }))).toEqual({ list: [playerOf(1, 1), playerOf(2, 2)], me: '1.1' });
});

test('저장소가 없거나 예외를 던지면 저장 실패로 알리고 죽지 않는다', () => {
  expect(globalThis.localStorage).toBeUndefined();
  expect(loadPlayers()).toEqual({ list: [], me: null });
  expect(addPlayer(0, 0)).toEqual({ ok: false, why: 'storage' });
  const broken = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  expect(loadPlayers(broken)).toEqual({ list: [], me: null });
  expect(addPlayer(0, 0, broken)).toEqual({ ok: false, why: 'storage' });
});
