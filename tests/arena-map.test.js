import { test, expect } from 'vitest';
import { ARENA, createArenaState } from '../src/games/arena/rules.js';
import { WALLS, DECOR, ISLAND } from '../src/games/arena/map.js';

const starts = createArenaState().players.map((p) => ({ x: p.x, z: p.z }));
const rectDist = (w, x, z) => Math.hypot(
  Math.max(0, Math.abs(x - w.x) - w.hw),
  Math.max(0, Math.abs(z - w.z) - w.hd),
);

test('엄폐물은 4~6개, 두께는 0.15 이상', () => {
  expect(WALLS.length).toBeGreaterThanOrEqual(4);
  expect(WALLS.length).toBeLessThanOrEqual(6);
  for (const w of WALLS) {
    expect(w.hw).toBeGreaterThanOrEqual(0.15);
    expect(w.hd).toBeGreaterThanOrEqual(0.15);
  }
});

test('엄폐물은 경기장 안에 있다', () => {
  for (const w of WALLS) {
    expect(Math.abs(w.x) + w.hw).toBeLessThanOrEqual(ARENA.halfW - 1);
    expect(Math.abs(w.z) + w.hd).toBeLessThanOrEqual(ARENA.halfD - 1);
  }
});

test('좌우 대칭: 모든 벽은 x를 뒤집은 짝이 있다', () => {
  for (const w of WALLS) {
    const twin = WALLS.find((o) => o.x === -w.x && o.z === w.z && o.hw === w.hw && o.hd === w.hd);
    expect(twin).toBeDefined();
  }
});

test('시작 위치에서 1.5m 이상 떨어져 있다', () => {
  expect(starts).toEqual([{ x: -8, z: 0 }, { x: 8, z: 0 }]);
  for (const s of starts) {
    for (const w of WALLS) expect(rectDist(w, s.x, s.z)).toBeGreaterThanOrEqual(1.5);
  }
});

// 가로줄·세로줄 어디에서도 벽이 길을 완전히 막지 않는다 (캐릭터가 지나갈 1.5m 틈)
function biggestGap(lo, hi, spans) {
  const sorted = spans.map(([a, b]) => [Math.max(lo, a), Math.min(hi, b)]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  let gap = 0;
  let cur = lo;
  for (const [a, b] of sorted) {
    gap = Math.max(gap, a - cur);
    cur = Math.max(cur, b);
  }
  return Math.max(gap, hi - cur);
}

test('어느 줄도 완전히 막히지 않는다', () => {
  for (let x = -ARENA.halfW; x <= ARENA.halfW; x += 0.25) {
    const spans = WALLS.filter((w) => Math.abs(x - w.x) <= w.hw).map((w) => [w.z - w.hd, w.z + w.hd]);
    expect(biggestGap(-ARENA.halfD, ARENA.halfD, spans)).toBeGreaterThanOrEqual(1.5);
  }
  for (let z = -ARENA.halfD; z <= ARENA.halfD; z += 0.25) {
    const spans = WALLS.filter((w) => Math.abs(z - w.z) <= w.hd).map((w) => [w.x - w.hw, w.x + w.hw]);
    expect(biggestGap(-ARENA.halfW, ARENA.halfW, spans)).toBeGreaterThanOrEqual(1.5);
  }
});

test('장식은 울타리 밖, 섬 안에 있다', () => {
  expect(DECOR.length).toBeGreaterThanOrEqual(2);
  for (const d of DECOR) {
    const outside = Math.abs(d.x) >= ARENA.halfW + 1 || Math.abs(d.z) >= ARENA.halfD + 1;
    expect(outside).toBe(true);
    expect(Math.abs(d.x)).toBeLessThanOrEqual(ISLAND.halfW - 0.5);
    expect(Math.abs(d.z)).toBeLessThanOrEqual(ISLAND.halfD - 0.5);
    expect(['tree', 'flowers', 'rocks']).toContain(d.kind);
  }
});

test('두 시작점 사이 z=0 줄은 비어 있다 (컴퓨터가 가운데 상자에 막히지 않게)', () => {
  for (const w of WALLS) expect(Math.abs(w.z) - w.hd).toBeGreaterThanOrEqual(1);
});
