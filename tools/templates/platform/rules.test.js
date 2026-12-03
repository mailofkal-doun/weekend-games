import { test, expect } from 'vitest';
import { BODY, COURSE, GOAL, TUNE, createState, gapBetween, isOnTop, jumpReach, spawnPoint, step } from './rules.js';

const types = (events) => events.map((e) => e.type);
const STAND = BODY.halfHeight + BODY.radius;
const on = (pad, dx = 0, dz = 0) => ({ x: pad.x + dx, y: pad.top + STAND + 0.02, z: pad.z + dz });

/** 출발 발판을 벗어나 시계가 도는 상태 */
function running() {
  const s = createState();
  step(s, on(COURSE[1]), 0.1);
  return s;
}

test('출발 자리는 출발 발판 위, 골 발판은 하나', () => {
  expect(isOnTop(COURSE[0], spawnPoint())).toBe(true);
  expect(COURSE.filter((p) => p.goal)).toEqual([GOAL]);
});

test('떨어짐: fallY보다 낮으면 fall, 조금이라도 위면 아님', () => {
  const s = running();
  expect(types(step(s, { x: 0, y: TUNE.fallY - 0.1, z: -10 }, 0.1))).toEqual(['fall']);
  expect(step(s, { x: 0, y: TUNE.fallY + 0.1, z: -10 }, 0.1)).toEqual([]);
});

test('골: 골 발판 위에 서면 goal 한 번, 옆이나 아래는 아님', () => {
  const s = running();
  expect(step(s, on(GOAL, GOAL.hx + 0.5, 0), 0.1)).toEqual([]);
  expect(step(s, { ...on(GOAL), y: GOAL.top - 3 }, 0.1)).toEqual([]);
  expect(types(step(s, on(GOAL), 0.1))).toEqual(['goal']);
  expect(s.finished).toBe(true);
  expect(step(s, on(GOAL), 0.1)).toEqual([]);
});

test('시계: 출발 발판 위에서는 멈춰 있고, 벗어나면 돌고, 골에서 멈춘다', () => {
  const s = createState();
  expect(step(s, on(COURSE[0], 1, 1), 0.5)).toEqual([]);
  expect(s.time).toBe(0);
  expect(types(step(s, on(COURSE[1]), 0.5))).toEqual(['start']);
  step(s, on(COURSE[2]), 0.5);
  expect(s.time).toBeCloseTo(1, 6);
  step(s, on(GOAL), 0.5);
  const final = s.time;
  step(s, on(GOAL), 0.5);
  expect(s.time).toBe(final);
});

test('이웃 발판 사이는 모두 점프로 넘을 수 있다(닿는 거리의 75% 이하)', () => {
  for (let i = 1; i < COURSE.length; i++) {
    const rise = COURSE[i].top - COURSE[i - 1].top;
    const reach = jumpReach(rise);
    expect(reach).toBeGreaterThan(0);
    expect(gapBetween(COURSE[i - 1], COURSE[i])).toBeLessThanOrEqual(reach * 0.75);
  }
});
