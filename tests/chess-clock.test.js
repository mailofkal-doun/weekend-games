import { test, expect } from 'vitest';
import { createClock, tickClock, formatClock } from '../src/games/chess/clock.js';

test('0분이면 시계가 없고, 5분이면 양쪽 300000ms', () => {
  expect(createClock(0)).toBeNull();
  expect(createClock(5)).toEqual({ w: 300000, b: 300000 });
});

test('차례인 쪽만 줄고 0 아래로 내려가지 않는다', () => {
  const c = createClock(3);
  const next = tickClock(c, 'w', 1.5);
  expect(next).toEqual({ w: 178500, b: 180000 });
  expect(c.w).toBe(180000);
  expect(tickClock({ w: 100, b: 5 }, 'b', 1).b).toBe(0);
  expect(tickClock(null, 'w', 1)).toBeNull();
  expect(tickClock(c, 'w', 0)).toBe(c);
});

test('남은 시간 표시는 초를 올림한다', () => {
  expect(formatClock(300000)).toBe('5:00');
  expect(formatClock(245000)).toBe('4:05');
  expect(formatClock(200)).toBe('0:01');
  expect(formatClock(0)).toBe('0:00');
  expect(formatClock(-5)).toBe('0:00');
  expect(formatClock(NaN)).toBe('0:00');
});
