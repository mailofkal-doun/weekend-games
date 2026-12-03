import { test, expect } from 'vitest';
import { TUNE, createState, hopHeight, hopTime, step } from './rules.js';

const still = { mx: 0, mz: 0, act: false };
const types = (events) => events.map((e) => e.type);
const inField = (c) => Math.abs(c.x) <= TUNE.half && Math.abs(c.z) <= TUNE.half;

/** dt초씩 n번 진행하고 생긴 일을 모두 모은다 */
function run(state, input, dt, n) {
  const events = [];
  for (let i = 0; i < n; i++) events.push(...step(state, input, dt));
  return events;
}

test('새 판: 가운데에서 시간·점수 처음 값, 동전은 땅 안에 TUNE.coins개', () => {
  const s = createState(7);
  expect(s).toMatchObject({ x: 0, z: 0, time: TUNE.time, score: 0, over: false, hopT: 0 });
  expect(s.coins).toHaveLength(TUNE.coins);
  for (const c of s.coins) expect(inField(c)).toBe(true);
});

test('새 판은 앞 판의 흔적 없이 처음부터', () => {
  const fresh = structuredClone(createState(7));
  const s = createState(7);
  s.x = s.coins[0].x;
  s.z = s.coins[0].z;
  run(s, { mx: 1, mz: -1, act: true }, 0.25, Math.ceil(TUNE.time / 0.25) + 4);
  expect(s.over).toBe(true);
  expect(createState(7)).toEqual(fresh);
});

test('같은 seed면 동전 자리와 진행이 똑같고, 다른 seed면 다르다', () => {
  const a = createState(42);
  const b = createState(42);
  expect(a).toEqual(b);
  const input = { mx: 0.6, mz: -0.8, act: true };
  expect(run(a, input, 0.1, 80)).toEqual(run(b, input, 0.1, 80));
  expect(a).toEqual(b);
  expect(createState(43).coins).not.toEqual(createState(42).coins);
});

test('땅 끝(±half)을 넘어가지 않는다', () => {
  const s = createState(1);
  s.time = Infinity;
  const n = Math.ceil((2 * TUNE.half) / TUNE.speed / 0.1) + 5;
  run(s, { mx: 1, mz: 1, act: false }, 0.1, n);
  expect(s.x).toBe(TUNE.half);
  expect(s.z).toBe(TUNE.half);
  run(s, { mx: -1, mz: -1, act: false }, 0.1, 2 * n);
  expect(s.x).toBe(-TUNE.half);
  expect(s.z).toBe(-TUNE.half);
});

test('동전에 닿으면 점수 +1, 그 동전은 땅 안 다른 자리로 옮겨진다', () => {
  const s = createState(3);
  s.coins.length = 1;
  const coin = { ...s.coins[0] };
  s.x = coin.x;
  s.z = coin.z;
  expect(step(s, still, 0.01)).toEqual([{ type: 'pick', x: coin.x, z: coin.z }]);
  expect(s.score).toBe(1);
  const moved = s.coins[0];
  expect(inField(moved)).toBe(true);
  expect(Math.hypot(moved.x - s.x, moved.z - s.z)).toBeGreaterThan(TUNE.pickRadius);
  expect(step(s, still, 0.01)).toEqual([]);
  expect(s.score).toBe(1);
});

test('시간이 다 되면 end가 딱 한 번, 시간은 0에서 멈춘다', () => {
  const s = createState(1);
  const steps = Math.ceil(TUNE.time / 0.25);
  const before = run(s, still, 0.25, steps - 1);
  expect(types(before)).not.toContain('end');
  expect(types(step(s, still, 0.25))).toEqual(['end']);
  expect(types(run(s, still, 0.25, 40))).not.toContain('end');
  expect(s.over).toBe(true);
  expect(s.time).toBe(0);
});

test('끝난 뒤에는 움직이지도, 점프하지도, 줍지도 않는다', () => {
  const s = createState(1);
  run(s, still, 0.25, Math.ceil(TUNE.time / 0.25));
  expect(s.over).toBe(true);
  const at = { x: s.x, z: s.z, score: s.score };
  s.coins[0] = { x: s.x, z: s.z };
  expect(run(s, { mx: 1, mz: -1, act: true }, 0.1, 20)).toEqual([]);
  expect({ x: s.x, z: s.z, score: s.score }).toEqual(at);
  expect(s.vx).toBe(0);
  expect(s.vz).toBe(0);
});

test('점프: 누르면 hop, 공중에서는 다시 안 되고, hop 높이까지 올랐다가 land', () => {
  const s = createState(1);
  s.coins = [];
  const press = { ...still, act: true };
  expect(types(step(s, press, 0.01))).toEqual(['hop']);
  expect(step(s, press, 0.01)).toEqual([]);
  let top = 0;
  let events = [];
  let t = 0.02;
  while (!events.length && t < 10) {
    events = step(s, still, 0.01);
    top = Math.max(top, hopHeight(s));
    t += 0.01;
  }
  expect(types(events)).toEqual(['land']);
  expect(t).toBeCloseTo(hopTime(), 1);
  expect(top).toBeCloseTo(TUNE.hop, 1);
  expect(hopHeight(s)).toBe(0);
});
