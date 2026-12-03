import { test, expect } from 'vitest';
import {
  OBBY,
  platformOffset,
  piecePose,
  topOf,
  startLineZ,
  createObbyState,
  obbyStep,
  respawnFade,
} from '../src/games/obby/rules.js';
import { COURSE } from '../src/games/obby/course.js';

const types = (evs) => evs.map((e) => e.type);
const standY = (piece) => topOf(piece) + OBBY.halfHeight + OBBY.radius + 0.02;
const standOn = (piece, dx = 0, dz = 0) => ({ x: piece.pos[0] + dx, y: standY(piece), z: piece.pos[2] + dz });
const checkpoints = COURSE.filter((p) => p.checkpoint);
const goal = COURSE.find((p) => p.goal);

function started() {
  const s = createObbyState(COURSE);
  const p = { x: 0, y: standY(COURSE[0]), z: startLineZ(COURSE) - 0.2 };
  obbyStep(s, p, 0.016, COURSE);
  return s;
}

test('platformOffset = amp·sin(2πt/period)', () => {
  expect(platformOffset({ amp: 2, period: 4 }, 1)).toBeCloseTo(2);
  expect(platformOffset({ amp: 2, period: 4 }, 0)).toBeCloseTo(0);
  expect(platformOffset({ amp: 2, period: 4 }, 3)).toBeCloseTo(-2);
});

test('piecePose: move 축으로 옮기고 spin만큼 돈다', () => {
  const piece = { model: 'block', pos: [1, 2, 3], half: [1, 1, 1], rotY: 0.5, move: { axis: 'z', amp: 2, period: 4 }, spin: 1 };
  const p = piecePose(piece, 1);
  expect(p).toEqual({ x: 1, y: 2, z: 5, rotY: 1.5 });
});

test('아래로 떨어지면 fall', () => {
  const s = createObbyState(COURSE);
  expect(obbyStep(s, { x: 0, y: -11, z: 0 }, 0.016, COURSE).map((e) => e.type)).toContain('fall');
});

test('fall은 한 번만 나고, 복귀하는 동안 다시 나지 않는다', () => {
  const s = createObbyState(COURSE);
  const below = { x: 0, y: -12, z: 0 };
  expect(types(obbyStep(s, below, 0.016, COURSE))).toEqual(['fall']);
  let more = 0;
  let steps = 0;
  while (s.fallT > 0 && steps++ < 1000) more += obbyStep(s, below, 0.016, COURSE).length;
  expect(more).toBe(0);
  expect(steps).toBe(Math.ceil(OBBY.respawnTime / 0.016));
  expect(types(obbyStep(s, below, 0.016, COURSE))).toEqual(['fall']);
});

test('처음 respawn은 출발 조각 위, 출발선 뒤', () => {
  const s = createObbyState(COURSE);
  const start = COURSE[0];
  expect(s.respawn.y).toBeGreaterThan(topOf(start));
  expect(Math.abs(s.respawn.x - start.pos[0])).toBeLessThan(start.half[0]);
  expect(s.respawn.z).toBeGreaterThan(startLineZ(COURSE));
  expect(s.respawn.z).toBeLessThan(start.pos[2] + start.half[2]);
});

test('체크포인트 조각 위로 올라가면 checkpoint 갱신, respawn이 그 조각 위', () => {
  const s = started();
  const cp = checkpoints[0];
  const evs = obbyStep(s, standOn(cp, 0.5, -0.5), 0.016, COURSE);
  expect(evs).toContainEqual({ type: 'checkpoint', index: 1 });
  expect(s.checkpoint).toBe(1);
  expect(Math.abs(s.respawn.x - cp.pos[0])).toBeLessThan(cp.half[0]);
  expect(Math.abs(s.respawn.z - cp.pos[2])).toBeLessThan(cp.half[2]);
  expect(s.respawn.y).toBeGreaterThan(topOf(cp));
  // 같은 자리에 또 서도 다시 나지 않고, 출발 조각으로 돌아가도 줄지 않는다
  expect(obbyStep(s, standOn(cp), 0.016, COURSE)).toEqual([]);
  obbyStep(s, standOn(COURSE[0]), 0.016, COURSE);
  expect(s.checkpoint).toBe(1);
});

test('체크포인트 위 공중(점프 중)도 인정하지만 아래를 지나가는 것은 아니다', () => {
  const cp = checkpoints[0];
  const s = started();
  obbyStep(s, { ...standOn(cp), y: topOf(cp) - 3 }, 0.016, COURSE);
  expect(s.checkpoint).toBe(0);
  obbyStep(s, { ...standOn(cp), y: standY(cp) + 0.8 }, 0.016, COURSE);
  expect(s.checkpoint).toBe(1);
});

test('출발선을 넘어 움직이면 start와 running = true, 그 뒤 time 증가', () => {
  const s = createObbyState(COURSE);
  const behind = { x: 0, y: standY(COURSE[0]), z: startLineZ(COURSE) + 0.5 };
  for (let i = 0; i < 30; i++) expect(obbyStep(s, behind, 0.016, COURSE)).toEqual([]);
  expect(s.running).toBe(false);
  expect(s.time).toBe(0);
  const past = { ...behind, z: startLineZ(COURSE) - 0.1 };
  expect(types(obbyStep(s, past, 0.016, COURSE))).toEqual(['start']);
  expect(s.running).toBe(true);
  for (let i = 0; i < 10; i++) obbyStep(s, past, 0.1, COURSE);
  expect(s.time).toBeCloseTo(1, 5);
  // 다시 출발선 뒤로 가도 start는 한 번뿐
  obbyStep(s, behind, 0.016, COURSE);
  expect(types(obbyStep(s, past, 0.016, COURSE))).toEqual([]);
});

test('골 조각에 닿으면 finish, finished = true, 이후 time 증가 멈춤', () => {
  const s = started();
  for (let i = 0; i < 20; i++) obbyStep(s, standOn(COURSE[0], 0, -3.5), 0.1, COURSE);
  const evs = obbyStep(s, standOn(goal), 0.1, COURSE);
  expect(types(evs)).toContain('finish');
  expect(s.finished).toBe(true);
  const t = s.time;
  expect(t).toBeCloseTo(2.1, 5);
  for (let i = 0; i < 20; i++) expect(obbyStep(s, standOn(goal), 0.1, COURSE)).toEqual([]);
  expect(s.time).toBe(t);
  // 끝난 뒤에는 떨어져도 fall이 나지 않는다
  expect(obbyStep(s, { x: 0, y: -20, z: 0 }, 0.1, COURSE)).toEqual([]);
});

test('골에 바로 서도 start가 먼저 나고 그다음 finish', () => {
  const s = createObbyState(COURSE);
  expect(types(obbyStep(s, standOn(goal), 0.016, COURSE))).toEqual(['start', 'finish']);
  expect(s.time).toBe(0);
});

test('위험물(톱날·가시)에 닿으면 fall, index는 그 조각 번호', () => {
  const course = [
    COURSE[0],
    { model: 'spikes', pos: [0, 0.15, -2], half: [1, 0.15, 0.5] },
    { model: 'saw', pos: [0, 0.5, -10], half: [0.15, 0.5, 0.5], move: { axis: 'x', amp: 3, period: 4 } },
    { ...goal },
  ];
  const s = createObbyState(course);
  const onSpikes = { x: 0.5, y: OBBY.halfHeight + OBBY.radius + 0.02, z: -2.2 };
  expect(obbyStep(s, onSpikes, 0.016, course)).toContainEqual({ type: 'fall', index: 1 });
  // 가시 옆 0.5m는 안전
  const t = createObbyState(course);
  expect(types(obbyStep(t, { ...onSpikes, x: 1 + OBBY.radius + 0.1 }, 0.016, course))).not.toContain('fall');
  // 움직이는 톱날은 그 시각의 위치로 판정: clock 1초면 x = +3
  const u = createObbyState(course);
  u.clock = 1 - 0.016;
  const atSaw = { x: 3, y: OBBY.halfHeight + OBBY.radius + 0.02, z: -10 };
  expect(obbyStep(u, atSaw, 0.016, course)).toContainEqual({ type: 'fall', index: 2 });
  const w = createObbyState(course);
  expect(types(obbyStep(w, atSaw, 0.016, course))).not.toContain('fall');
});

test('respawnFade: 어두워졌다 밝아지고, 가장 어두울 때 한 번 순간이동', () => {
  expect(respawnFade(0)).toEqual({ dark: 0, teleport: false });
  const T = OBBY.respawnTime;
  let teleportAt = null;
  let prevDark = 0;
  let rising = true;
  for (let e = 0; e <= T + 1e-9; e += 0.01) {
    const f = respawnFade(Math.max(0, T - e));
    expect(f.dark).toBeGreaterThanOrEqual(0);
    expect(f.dark).toBeLessThanOrEqual(1);
    if (f.teleport && teleportAt === null) teleportAt = e;
    if (f.dark < prevDark) rising = false;
    if (!rising) expect(f.dark).toBeLessThanOrEqual(prevDark + 1e-9);
    prevDark = f.dark;
  }
  expect(teleportAt).not.toBe(null);
  expect(respawnFade(T - teleportAt).dark).toBe(1);
  expect(respawnFade(1e-6).dark).toBeLessThan(0.05);
});

// 코스 길이는 설계에 정한 값이 없어 아이 요청으로 늘리거나 줄일 수 있다. 체크포인트와 골만 본다
test('COURSE: 체크포인트 1개 이상, goal 정확히 1개', () => {
  expect(checkpoints.length).toBeGreaterThanOrEqual(1);
  expect(COURSE.filter((p) => p.goal)).toHaveLength(1);
});

test('createObbyState: 처음 값', () => {
  const s = createObbyState(COURSE);
  expect(s).toMatchObject({ time: 0, running: false, finished: false, checkpoint: 0, clock: 0, fallT: 0 });
});
