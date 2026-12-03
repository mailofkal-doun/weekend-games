import { test, expect } from 'vitest';
import { stepClock } from '../src/kit/engine.js';

test('stepClock: 일반 프레임은 초 단위로 변환', () => {
  expect(stepClock(1000, 1016)).toBeCloseTo(0.016);
});
test('stepClock: 백그라운드 복귀는 최대값으로 제한', () => {
  expect(stepClock(1000, 6000)).toBe(0.1);
  expect(stepClock(1000, 6000, 0.05)).toBe(0.05);
});
test('stepClock: 시계 역행은 0', () => {
  expect(stepClock(1000, 900)).toBe(0);
});
