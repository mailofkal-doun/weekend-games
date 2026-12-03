import { test, expect } from 'vitest';
import { ARENA, createArenaState, stepArena, botInput } from '../src/games/arena/rules.js';

const idle = { mx: 0, mz: 0, fire: false, skill: false };
const fight = (s) => { s.phase = 'fight'; s.phaseTime = 0; return s; };
const setup = (opts) => {
  const s = fight(createArenaState(opts));
  s.players[0].x = -3; s.players[0].z = 0; s.players[0].fx = 1; s.players[0].fz = 0;
  s.players[1].x = 3; s.players[1].z = 0;
  return s;
};
const fire0 = { ...idle, fire: true };
const run = (s, inputs, sec, dt = 0.016) => {
  const evs = [];
  for (let t = 0; t < sec; t += dt) { stepArena(s, inputs, dt); evs.push(...s.events); }
  return evs;
};
const runUntil = (s, type) => {
  for (let i = 0; i < 120; i++) {
    stepArena(s, [idle, idle], 0.016);
    const e = s.events.find((x) => x.type === type);
    if (e) return e;
  }
  return null;
};

test('1초 이동 = 6m', () => {
  const s = fight(createArenaState()); const x0 = s.players[0].x;
  for (let i = 0; i < 10; i++) stepArena(s, [{ ...idle, mx: 1 }, idle], 0.1);
  expect(s.players[0].x - x0).toBeCloseTo(6, 1);
});
test('경계 밖으로 못 나감', () => {
  const s = fight(createArenaState());
  for (let i = 0; i < 100; i++) stepArena(s, [{ ...idle, mx: 1 }, idle], 0.1);
  expect(s.players[0].x).toBeLessThanOrEqual(12 - 0.6 + 1e-6);
});
test('대각선 입력도 속도는 6m/s (크기 1로 제한)', () => {
  const s = fight(createArenaState()); const p = s.players[0]; const [x0, z0] = [p.x, p.z];
  for (let i = 0; i < 10; i++) stepArena(s, [{ ...idle, mx: 1, mz: 1 }, idle], 0.1);
  expect(Math.hypot(p.x - x0, p.z - z0)).toBeCloseTo(6, 1);
});
test('발사 쿨다운', () => {
  const s = fight(createArenaState());
  stepArena(s, [fire0, idle], 0.016); stepArena(s, [fire0, idle], 0.016);
  expect(s.bullets.length).toBe(1);
  expect(s.events.filter((e) => e.type === 'fire').length).toBe(0);
});
test('명중하면 체력 -10, hit 이벤트, 넉백', () => {
  const s = setup();
  stepArena(s, [fire0, idle], 0.016);
  const hit = runUntil(s, 'hit');
  expect(hit.who).toBe(1);
  expect(s.players[1].hp).toBe(90); expect(s.players[1].x).toBeGreaterThan(3);
});
test('큰 dt에도 총알이 상대를 뚫지 않는다', () => {
  const s = setup();
  stepArena(s, [fire0, idle], 0.016);
  stepArena(s, [idle, idle], 0.5);
  expect(s.players[1].hp).toBe(90);
});
test('dt가 몇 초로 튀어도 60스텝까지만 계산한다', () => {
  const s = setup();
  stepArena(s, [idle, idle], 5);
  expect(s.t).toBeCloseTo(1, 5);
});
test('벽이 총알을 막는다', () => {
  const s = setup({ walls: [{ x: 0, z: 0, hw: 0.5, hd: 2 }] });
  stepArena(s, [fire0, idle], 0.016);
  run(s, [idle, idle], 1);
  expect(s.players[1].hp).toBe(100);
  expect(s.bullets.length).toBe(0);
});
test('큰 dt에도 총알이 벽을 뚫지 않는다', () => {
  const s = setup({ walls: [{ x: 0, z: 0, hw: 0.5, hd: 2 }] });
  stepArena(s, [fire0, idle], 0.016);
  stepArena(s, [idle, idle], 0.5);
  expect(s.bullets.length).toBe(0);
  expect(s.players[1].hp).toBe(100);
});
test('큰 dt에도 플레이어가 벽을 뚫지 않는다', () => {
  const s = setup({ walls: [{ x: 0, z: 0, hw: 0.5, hd: 2 }] });
  stepArena(s, [{ ...idle, mx: 1 }, idle], 2);
  expect(s.players[0].x).toBeLessThanOrEqual(-0.5 - 0.6 + 1e-6);
});
test('KO → 라운드 종료 → 2초 뒤 카운트다운, 체력 회복', () => {
  const s = setup(); s.players[1].hp = 10;
  stepArena(s, [fire0, idle], 0.016);
  const evs = [];
  for (let i = 0; i < 60 && s.phase === 'fight'; i++) { stepArena(s, [idle, idle], 0.016); evs.push(...s.events); }
  expect(evs.map((e) => e.type)).toEqual(expect.arrayContaining(['hit', 'ko', 'round']));
  expect(evs.find((e) => e.type === 'ko').who).toBe(1);
  expect(evs.find((e) => e.type === 'round').who).toBe(0);
  expect(s.score).toEqual([1, 0]); expect(s.phase).toBe('roundOver');
  expect(s.players[1].hp).toBe(0);
  stepArena(s, [idle, idle], 1); stepArena(s, [idle, idle], 1.05);
  expect(s.phase).toBe('countdown'); expect(s.players[1].hp).toBe(100);
  expect(s.round).toBe(2);
  expect([s.players[0].x, s.players[1].x]).toEqual([-8, 8]);
  expect(s.bullets.length).toBe(0);
});
test('카운트다운이 끝나면 fight', () => {
  const s = createArenaState();
  expect(s.phase).toBe('countdown'); expect(s.round).toBe(1); expect(s.phaseTime).toBe(3);
  stepArena(s, [idle, idle], 1); stepArena(s, [idle, idle], 1); stepArena(s, [idle, idle], 1.05);
  expect(s.phase).toBe('fight');
});
test('2선승이면 matchOver, winner 0', () => {
  const s = setup(); s.score = [1, 0]; s.players[1].hp = 10;
  stepArena(s, [fire0, idle], 0.016);
  const evs = [];
  for (let i = 0; i < 60 && s.phase === 'fight'; i++) { stepArena(s, [idle, idle], 0.016); evs.push(...s.events); }
  expect(s.phase).toBe('matchOver'); expect(s.winner).toBe(0);
  expect(evs.find((e) => e.type === 'match').who).toBe(0);
  stepArena(s, [idle, idle], 1); stepArena(s, [idle, idle], 1); stepArena(s, [idle, idle], 1);
  expect(s.phase).toBe('matchOver');
});
test('shield 중에는 피해 없음', () => {
  const s = setup(); s.players[1].skill = 'shield';
  stepArena(s, [fire0, { ...idle, skill: true }], 0.016);
  expect(s.players[1].shieldT).toBeGreaterThan(1.4);
  const evs = run(s, [idle, idle], 1);
  expect(s.players[1].hp).toBe(100);
  expect(evs.some((e) => e.type === 'hit')).toBe(false);
  expect(s.bullets.length).toBe(0);
});
test('조준 보정: 20도는 상대 쪽으로, 40도는 그대로', () => {
  const dirOf = (deg) => {
    const s = fight(createArenaState());
    const r = deg * Math.PI / 180;
    Object.assign(s.players[0], { x: 0, z: 0, fx: 1, fz: 0 });
    Object.assign(s.players[1], { x: 6 * Math.cos(r), z: 6 * Math.sin(r) });
    stepArena(s, [fire0, idle], 0.016);
    const b = s.bullets[0]; const len = Math.hypot(b.vx, b.vz);
    return { x: b.vx / len, z: b.vz / len, speed: len };
  };
  const a = dirOf(20);
  expect(a.x).toBeCloseTo(Math.cos(20 * Math.PI / 180), 5);
  expect(a.z).toBeCloseTo(Math.sin(20 * Math.PI / 180), 5);
  expect(a.speed).toBeCloseTo(ARENA.bulletSpeed, 5);
  const b = dirOf(40);
  expect(b.x).toBeCloseTo(1, 5); expect(b.z).toBeCloseTo(0, 5);
});
test('카운트다운 중 입력 무시', () => {
  const s = createArenaState(); const x0 = s.players[0].x;
  stepArena(s, [{ ...idle, mx: 1, fire: true, skill: true }, idle], 0.5);
  expect(s.players[0].x).toBe(x0); expect(s.bullets.length).toBe(0); expect(s.players[0].skillCd).toBe(0);
});
test('넉백은 경계를 넘지 않고 0.5m쯤 밀린다', () => {
  const s = setup(); s.players[1].x = 12 - 0.6;
  stepArena(s, [fire0, idle], 0.016);
  run(s, [idle, idle], 2);
  expect(s.players[1].hp).toBe(90);
  expect(s.players[1].x).toBeLessThanOrEqual(12 - 0.6 + 1e-6);
  const s2 = setup(); stepArena(s2, [fire0, idle], 0.016);
  runUntil(s2, 'hit'); run(s2, [idle, idle], 2);
  expect(s2.players[1].x - 3).toBeGreaterThan(0.3); expect(s2.players[1].x - 3).toBeLessThan(0.7);
  expect(Math.hypot(s2.players[1].kvx, s2.players[1].kvz)).toBeLessThan(0.01);
});
test('dash: 5m 돌진 + 무적', () => {
  const s = fight(createArenaState());
  stepArena(s, [{ ...idle, skill: true }, idle], 1 / 60);
  expect(s.players[0].invulT).toBeGreaterThan(0.18);
  expect(s.events.some((e) => e.type === 'skill' && e.who === 0)).toBe(true);
  stepArena(s, [{ ...idle, skill: true }, idle], 0.2);
  expect(s.players[0].x).toBeCloseTo(-3, 1);
});
test('dash는 벽을 넘지 못한다', () => {
  const s = setup({ walls: [{ x: 0, z: 0, hw: 0.5, hd: 3 }] });
  s.players[0].x = -1.5; s.players[1].x = 8;
  run(s, [{ ...idle, skill: true }, idle], 0.5);
  expect(s.players[0].x).toBeLessThanOrEqual(-1.1 + 1e-6);
});
test('무적 중에는 총알이 통과한다', () => {
  const s = setup(); s.players[1].invulT = 1;
  stepArena(s, [fire0, idle], 0.016);
  run(s, [idle, idle], 0.5);
  expect(s.players[1].hp).toBe(100);
});
test('heal은 최대 100, 쿨다운 6초', () => {
  const s = setup(); s.players[0].skill = 'heal'; s.players[0].hp = 50;
  const press = [{ ...idle, skill: true }, idle];
  stepArena(s, press, 0.016);
  expect(s.players[0].hp).toBe(80);
  expect(s.players[0].skillCd).toBeGreaterThan(5.9);
  stepArena(s, press, 0.016);
  expect(s.players[0].hp).toBe(80);
  run(s, [idle, idle], 6.1);
  expect(s.players[0].skillCd).toBe(0);
  stepArena(s, press, 0.016);
  expect(s.players[0].hp).toBe(100);
});
test('opts.skills로 스킬 지정, 기본은 dash', () => {
  expect(createArenaState().players.map((p) => p.skill)).toEqual(['dash', 'dash']);
  expect(createArenaState({ skills: ['heal', 'shield'] }).players.map((p) => p.skill)).toEqual(['heal', 'shield']);
});
test('상태는 JSON으로 그대로 직렬화된다', () => {
  const s = setup(); stepArena(s, [fire0, idle], 0.1);
  expect(JSON.parse(JSON.stringify(s))).toEqual(s);
});
test('봇: 6m보다 가까우면 멀어지고, 정면에 상대가 있으면 쏜다', () => {
  const s = fight(createArenaState());
  Object.assign(s.players[0], { x: 0, z: 0, fx: 1, fz: 0 }); s.players[1].x = 3; s.players[1].z = 0;
  const near = botInput(s, 0);
  expect(near.mx).toBeLessThan(0);
  Object.assign(s.players[1], { x: 6, z: 0 });
  expect(botInput(s, 0).fire).toBe(true);
  s.players[1].z = 6;
  expect(botInput(s, 0).fire).toBe(false);
  expect(Math.hypot(near.mx, near.mz)).toBeLessThanOrEqual(1 + 1e-9);
});
test('봇: 같은 상태면 같은 입력, 체력 40 미만이면 스킬', () => {
  const s = fight(createArenaState());
  expect(botInput(s, 1)).toEqual(botInput(s, 1));
  expect(botInput(s, 1).skill).toBe(false);
  s.players[1].hp = 30;
  expect(botInput(s, 1).skill).toBe(true);
  s.players[1].skillCd = 3;
  expect(botInput(s, 1).skill).toBe(false);
});
