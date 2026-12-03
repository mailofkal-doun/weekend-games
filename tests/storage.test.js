import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import { getBest, setBest } from '../src/kit/storage.js';

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

beforeEach(() => vi.stubGlobal('localStorage', fakeStorage()));
afterEach(() => vi.unstubAllGlobals());

test('낮을수록 좋은 기록', () => {
  expect(getBest('obby')).toBe(null);
  expect(setBest('obby', 62.5, true)).toBe(true);
  expect(setBest('obby', 70, true)).toBe(false);
  expect(getBest('obby')).toBe(62.5);
  expect(setBest('obby', 60, true)).toBe(true);
  expect(getBest('obby')).toBe(60);
});
test('높을수록 좋은 기록', () => {
  expect(setBest('arena', 10)).toBe(true);
  expect(setBest('arena', 5)).toBe(false);
  expect(setBest('arena', 12)).toBe(true);
  expect(getBest('arena')).toBe(12);
});
test('키 형식은 wg:best:{gameId}', () => {
  setBest('obby', 3);
  expect(localStorage.getItem('wg:best:obby')).toBe('3');
});
test('깨진 값은 없는 것으로 본다', () => {
  localStorage.setItem('wg:best:obby', 'abc');
  expect(getBest('obby')).toBe(null);
});
test('저장소가 예외를 던져도 죽지 않는다', () => {
  vi.stubGlobal('localStorage', { getItem() { throw new Error(); }, setItem() { throw new Error(); } });
  expect(getBest('obby')).toBe(null);
  expect(setBest('obby', 1)).toBe(false);
});
test('localStorage 자체가 없어도 죽지 않는다', () => {
  vi.unstubAllGlobals();
  expect(getBest('obby')).toBe(null);
  expect(setBest('obby', 1)).toBe(false);
});
