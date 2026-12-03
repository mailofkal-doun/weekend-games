import { test, expect } from 'vitest';
import { MOVE, OBBY, piecePose, topOf, isHazard, jumpReach, startLineZ } from '../src/games/obby/rules.js';
import { COURSE, DECOR } from '../src/games/obby/course.js';

// 밟고 지나가는 발판: 위험물·도는 막대·장식(아치) 빼고, 코스 순서대로
const path = COURSE.filter((p) => !isHazard(p) && !p.spin && !p.deco);
const SAFETY = 0.7; // 이론상 최대 거리의 70%까지만 쓴다
const PERIOD = 60; // 이 시간 동안 0.02초 간격으로 본다

function rect(piece, t) {
  const p = piecePose(piece, t);
  return { x0: p.x - piece.half[0], x1: p.x + piece.half[0], z0: p.z - piece.half[2], z1: p.z + piece.half[2], top: p.y + piece.half[1] };
}
const gapOf = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));

test('점프 수치: 높이 약 2m, 평지 최대 거리 약 4.4m', () => {
  const height = (MOVE.jump * MOVE.jump) / (2 * MOVE.gravity);
  expect(height).toBeGreaterThan(1.8);
  expect(height).toBeLessThan(2.3);
  expect(jumpReach(0)).toBeCloseTo((MOVE.speed * 2 * MOVE.jump) / MOVE.gravity, 9);
  expect(jumpReach(height + 0.1)).toBe(0);
});

test('발판 순서: 출발 조각에서 시작해 골에서 끝나고, 앞(-z)으로 나아간다', () => {
  expect(path[0]).toBe(COURSE[0]);
  expect(path[path.length - 1].goal).toBe(true);
  for (let i = 1; i < path.length; i++) expect(path[i].pos[2]).toBeLessThan(path[i - 1].pos[2]);
  expect(startLineZ(COURSE)).toBeLessThan(COURSE[0].pos[2]);
  expect(startLineZ(COURSE)).toBeGreaterThan(COURSE[0].pos[2] - COURSE[0].half[2]);
});

test('견본 구성: 움직이는 발판 1개 이상, 도는 장애물 1개 이상', () => {
  expect(COURSE.filter((p) => p.move && !isHazard(p)).length).toBeGreaterThanOrEqual(1);
  expect(COURSE.filter((p) => p.spin).length).toBeGreaterThanOrEqual(1);
});

test('이웃 발판 사이는 정해진 점프 수치로 건널 수 있고, 건널 수 있는 때가 자주 온다', () => {
  let largest = 0;
  for (let i = 1; i < path.length; i++) {
    let ok = 0;
    let n = 0;
    let best = Infinity;
    for (let t = 0; t < PERIOD; t += 0.02) {
      const a = rect(path[i - 1], t);
      const b = rect(path[i], t);
      const gap = gapOf(a, b);
      const rise = b.top - a.top;
      best = Math.min(best, gap);
      n++;
      if (gap <= SAFETY * jumpReach(rise) && rise <= 0.75 * (MOVE.jump * MOVE.jump) / (2 * MOVE.gravity)) ok++;
    }
    largest = Math.max(largest, best);
    // 기다리면 적어도 30%의 시간은 건널 수 있다
    expect(ok / n, `발판 ${i - 1} → ${i}`).toBeGreaterThanOrEqual(0.3);
  }
  expect(largest).toBeLessThanOrEqual(3);
});

test('발판끼리는 언제나 0.5m 이상 떨어져 있다(움직이는 발판이 다른 발판에 끼이지 않게)', () => {
  for (let i = 0; i < path.length; i++) {
    for (let j = i + 1; j < path.length; j++) {
      for (let t = 0; t < PERIOD; t += 0.05) {
        const a = rect(path[i], t);
        const b = rect(path[j], t);
        const sameLevel = Math.abs(a.top - b.top) < 3;
        if (sameLevel) expect(gapOf(a, b), `${i}, ${j} at ${t.toFixed(2)}`).toBeGreaterThanOrEqual(0.5);
      }
    }
  }
});

test('도는 막대는 발판 위에 떠 있고 점프로 넘을 수 있는 높이다', () => {
  for (const bar of COURSE.filter((p) => p.spin)) {
    const base = path.find((p) => Math.abs(p.pos[0] - bar.pos[0]) < p.half[0] && Math.abs(p.pos[2] - bar.pos[2]) < p.half[2]);
    expect(base).toBeDefined();
    const bottom = bar.pos[1] - bar.half[1] - topOf(base);
    const top = bar.pos[1] + bar.half[1] - topOf(base);
    expect(bottom).toBeGreaterThanOrEqual(0.3); // 바닥에 끌리지 않고 정강이를 친다
    expect(top).toBeLessThanOrEqual(0.5 * (MOVE.jump * MOVE.jump) / (2 * MOVE.gravity));
    // 막대 끝이 발판 밖으로 나가지 않는다
    expect(bar.half[0]).toBeLessThanOrEqual(Math.min(base.half[0], base.half[2]));
  }
});

test('체크포인트와 골은 넓고 움직이지 않는 발판이다', () => {
  for (const p of COURSE.filter((q) => q.checkpoint || q.goal)) {
    expect(p.move).toBeUndefined();
    expect(p.spin).toBeUndefined();
    expect(Math.min(p.half[0], p.half[2])).toBeGreaterThanOrEqual(2.5);
  }
});

test('조각 크기와 장식 값이 올바른 수다', () => {
  for (const p of COURSE) {
    expect(p.pos).toHaveLength(3);
    expect(p.half).toHaveLength(3);
    for (const n of [...p.pos, ...p.half]) expect(Number.isFinite(n)).toBe(true);
    for (const n of p.half) expect(n).toBeGreaterThan(0);
    expect(typeof p.model).toBe('string');
  }
  for (const d of DECOR) for (const k of ['x', 'y', 'z', 's']) expect(Number.isFinite(d[k])).toBe(true);
  expect(OBBY.fallY).toBe(-10);
});
