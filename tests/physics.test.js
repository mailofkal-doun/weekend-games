import { test, expect } from 'vitest';
import { createPhysics, subSteps, createJumpTimer, steerVelocity, carryPoint } from '../src/kit/physics.js';

const v = (x, y, z) => ({ x, y, z });
const H = 1 / 60;
const R = 0.35;
const HH = 0.45;
// 캡슐 중심은 윗면에서 halfHeight + radius (+ KCC 간격 0.02) 위
const STAND = HH + R;

/** 게임이 조각마다 하는 순서: 움직이는 상자 자세 → physics.step → character.move */
function run(p, ch, steps, { desired = v(0, 0, 0), before } = {}) {
  for (let i = 0; i < steps; i++) {
    before?.(i);
    p.step(H);
    ch.move(desired, H);
  }
}

async function landOn(half = v(3, 0.5, 3), opts) {
  const p = await createPhysics();
  const box = p.addBox(v(0, -half.y, 0), half, opts);
  const ch = p.createCharacter(v(0, 2, 0), R, HH);
  run(p, ch, 60);
  return { p, box, ch };
}

test('subSteps: 큰 dt는 1/60 이하 같은 조각으로, 0·음수·NaN은 0조각', () => {
  const a = subSteps(0.1);
  expect(a.n).toBe(6);
  expect(a.h).toBeCloseTo(0.1 / 6, 9);
  expect(subSteps(1 / 60).n).toBe(1);
  const b = subSteps(0.02);
  expect(b.n).toBe(2);
  expect(b.h * b.n).toBeCloseTo(0.02, 9);
  for (const dt of [0, -1, NaN]) expect(subSteps(dt)).toEqual({ n: 0, h: 0 });
  // 몇 초가 튀어도 한 조각은 1/60을 넘지 않고, 조각 수도 제한된다
  const c = subSteps(5);
  expect(c.h).toBeLessThanOrEqual(1 / 60 + 1e-12);
  expect(c.n).toBeLessThanOrEqual(8);
});

test('jumpTimer: 땅에서 누르면 점프, 공중에서는 안 된다', () => {
  const j = createJumpTimer();
  expect(j.update(H, true, false)).toBe(false);
  expect(j.update(H, true, true)).toBe(true);
  // 점프 직후 공중에서 다시 눌러도(코요테 시간 안이라도) 두 번 점프는 없다
  expect(j.update(H, false, true)).toBe(false);
  for (let i = 0; i < 20; i++) expect(j.update(H, false, false)).toBe(false);
});

test('jumpTimer: 코요테 타임 0.1초', () => {
  const ok = createJumpTimer({ coyote: 0.1, buffer: 0.1 });
  ok.update(H, true, false);
  for (let t = 0; t < 0.08; t += H) ok.update(H, false, false);
  expect(ok.update(0.01, false, true)).toBe(true);

  const late = createJumpTimer({ coyote: 0.1, buffer: 0.1 });
  late.update(H, true, false);
  for (let t = 0; t < 0.12; t += H) late.update(H, false, false);
  expect(late.update(0.01, false, true)).toBe(false);
});

test('jumpTimer: 입력 버퍼 0.1초 (착지 직전에 누른 점프)', () => {
  const ok = createJumpTimer({ coyote: 0.1, buffer: 0.1 });
  ok.update(H, false, true);
  for (let i = 0; i < 4; i++) expect(ok.update(H, false, false)).toBe(false);
  expect(ok.update(H, true, false)).toBe(true);

  const late = createJumpTimer({ coyote: 0.1, buffer: 0.1 });
  late.update(H, false, true);
  for (let i = 0; i < 9; i++) late.update(H, false, false);
  expect(late.update(H, true, false)).toBe(false);
});

test('steerVelocity: 목표 속도로 가속하고 넘치지 않는다, 공중은 더 느리게', () => {
  const vel = { x: 0, z: 0 };
  steerVelocity(vel, { x: 6, z: 0 }, 40, H);
  expect(vel.x).toBeCloseTo(40 * H, 9);
  for (let i = 0; i < 30; i++) steerVelocity(vel, { x: 6, z: 0 }, 40, H);
  expect(vel.x).toBe(6);
  steerVelocity(vel, { x: 0, z: 0 }, 1e9, H);
  expect(vel).toEqual({ x: 0, z: 0 });
});

test('carryPoint: 이동은 그대로 더하고, y 회전은 중심 기준으로 돌린다', () => {
  const p = carryPoint({ x: 0, y: 0, z: 0, rotY: 0 }, { x: 1, y: 2, z: 0, rotY: 0 }, v(3, 1, 0));
  expect(p).toEqual({ x: 4, y: 3, z: 0 });
  // +90도: (1, 0, 0) → (0, 0, -1) (three.js와 같은 방향)
  const q = carryPoint({ x: 0, y: 0, z: 0, rotY: 0 }, { x: 0, y: 0, z: 0, rotY: Math.PI / 2 }, v(1, 0.5, 0));
  expect(q.x).toBeCloseTo(0, 9);
  expect(q.y).toBeCloseTo(0.5, 9);
  expect(q.z).toBeCloseTo(-1, 9);
});

test('상자 위에서 떨어뜨린 캐릭터는 1초 안에 grounded', async () => {
  const p = await createPhysics();
  p.addBox(v(0, -0.5, 0), v(3, 0.5, 3));
  const ch = p.createCharacter(v(0, 3, 0), R, HH);
  expect(ch.grounded).toBe(false);
  let t = 0;
  while (!ch.grounded && t < 1) {
    p.step(H);
    ch.move(v(0, 0, 0), H);
    t += H;
  }
  expect(ch.grounded).toBe(true);
  expect(t).toBeLessThan(1);
  expect(ch.position.y).toBeGreaterThan(STAND - 0.01);
  expect(ch.position.y).toBeLessThan(STAND + 0.05);
  expect(ch.landed).toBeGreaterThan(5);
  p.dispose();
});

test('dt가 커도(0.1초 프레임을 조각으로) 얇은 발판을 뚫지 않는다', async () => {
  const p = await createPhysics();
  p.addBox(v(0, -0.1, 0), v(2, 0.1, 2));
  const ch = p.createCharacter(v(0, 25, 0), R, HH);
  for (let frame = 0; frame < 60; frame++) {
    const { n, h } = subSteps(0.1);
    for (let i = 0; i < n; i++) {
      p.step(h);
      ch.move(v(0, 0, 0), h);
    }
  }
  expect(ch.grounded).toBe(true);
  expect(ch.position.y).toBeGreaterThan(STAND - 0.01);
  p.dispose();
});

test('점프: 높이는 jumpSpeed²/(2·gravity), 내려오면 다시 grounded', async () => {
  const { p, ch } = await landOn();
  const y0 = ch.position.y;
  ch.jump();
  let top = y0;
  let jumped = false;
  for (let i = 0; i < 120; i++) {
    p.step(H);
    ch.move(v(0, 0, 0), H);
    jumped ||= ch.jumped;
    top = Math.max(top, ch.position.y);
  }
  expect(jumped).toBe(true);
  expect(top - y0).toBeCloseTo((11 * 11) / (2 * 30), 1);
  expect(ch.grounded).toBe(true);
  p.dispose();
});

test('코요테 타임: 발판 끝에서 걸어 나간 직후 누른 점프도 된다', async () => {
  const { p, ch } = await landOn(v(1, 0.5, 1));
  let left = -1;
  for (let i = 0; i < 120 && left < 0; i++) {
    p.step(H);
    ch.move(v(4 * H, 0, 0), H);
    if (!ch.grounded) left = i;
  }
  expect(left).toBeGreaterThan(0);
  ch.jump();
  p.step(H);
  ch.move(v(4 * H, 0, 0), H);
  expect(ch.jumped).toBe(true);
  expect(ch.vy).toBeGreaterThan(5);
  p.dispose();
});

test('경사 45도 제한: 30도 비탈은 오르고 60도 비탈은 못 오른다', async () => {
  for (const [deg, climbs] of [[30, true], [60, false]]) {
    const p = await createPhysics();
    p.addBox(v(0, -0.5, 0), v(20, 0.5, 20));
    const a = (deg * Math.PI) / 180;
    // x = 3에서 시작해 +x로 올라가는 비탈(길이 8, z축 기준 회전)
    const ramp = p.R.ColliderDesc.cuboid(4, 0.1, 3)
      .setTranslation(3 + 4 * Math.cos(a), 4 * Math.sin(a), 0)
      .setRotation({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) });
    p.world.createCollider(ramp);
    const ch = p.createCharacter(v(0, STAND + 0.05, 0), R, HH);
    run(p, ch, 30);
    run(p, ch, 150, { desired: v(4 * H, 0, 0) });
    if (climbs) expect(ch.position.y).toBeGreaterThan(STAND + 1.5);
    else expect(ch.position.y).toBeLessThan(STAND + 0.6);
    p.dispose();
  }
});

test('계단 0.3m: 0.25m 턱은 걸어서 오르고 0.5m 턱은 막힌다', async () => {
  for (const [h, climbs] of [[0.25, true], [0.5, false]]) {
    const p = await createPhysics();
    p.addBox(v(0, -0.5, 0), v(20, 0.5, 20));
    p.addBox(v(5, h / 2, 0), v(3, h / 2, 3));
    const ch = p.createCharacter(v(0, STAND + 0.05, 0), R, HH);
    run(p, ch, 30);
    run(p, ch, 90, { desired: v(4 * H, 0, 0) });
    if (climbs) {
      expect(ch.position.x).toBeGreaterThan(3);
      expect(ch.position.y).toBeGreaterThan(STAND + h - 0.05);
    } else {
      expect(ch.position.x).toBeLessThan(2);
    }
    p.dispose();
  }
});

test('움직이는(kinematic) 상자: 서 있으면 같이 가고, 그 위를 걸어도 멈칫하지 않는다', async () => {
  const { p, box, ch } = await landOn(v(4, 0.5, 4), { kinematic: true });
  expect(ch.grounded).toBe(true);
  let t = 0;
  const boxX = () => 2 * Math.sin(1.5 * t);
  const move = () => {
    t += H;
    p.setPose(box, v(boxX(), -0.5, 0));
  };
  const rel0 = ch.position.x - boxX();
  let drift = 0;
  let airborne = 0;
  for (let i = 0; i < 360; i++) {
    move();
    p.step(H);
    ch.move(v(0, 0, 0), H);
    drift = Math.max(drift, Math.abs(ch.position.x - boxX() - rel0));
    if (!ch.grounded) airborne++;
  }
  expect(drift).toBeLessThan(0.02);
  expect(airborne).toBe(0);

  // 움직이는 상자 위에서 2m/s로 1초 걸으면 상자에 대해 2m 간다(막혀서 멈추지 않는다)
  const startRel = ch.position.x - boxX();
  let stalls = 0;
  for (let i = 0; i < 60; i++) {
    const before = ch.position.x - boxX();
    move();
    p.step(H);
    ch.move(v(2 * H, 0, 0), H);
    if (ch.position.x - boxX() - before < 1e-4) stalls++;
  }
  expect(ch.position.x - boxX() - startRel).toBeCloseTo(2, 1);
  expect(stalls).toBeLessThan(3);
  p.dispose();
});

test('위아래로 움직이는 상자(엘리베이터)에 서 있어도 파묻히거나 떠오르지 않는다', async () => {
  const { p, box, ch } = await landOn(v(2, 0.5, 2), { kinematic: true });
  let t = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < 360; i++) {
    t += H;
    const y = -0.5 + 1.5 * Math.sin(1.2 * t);
    p.setPose(box, v(0, y, 0));
    p.step(H);
    ch.move(v(0, 0, 0), H);
    const gap = ch.position.y - (y + 0.5);
    lo = Math.min(lo, gap);
    hi = Math.max(hi, gap);
  }
  expect(lo).toBeGreaterThan(STAND - 0.06);
  expect(hi).toBeLessThan(STAND + 0.1);
  p.dispose();
});

test('도는 상자 위에 서 있으면 같이 돈다', async () => {
  const p = await createPhysics();
  const disc = p.addBox(v(0, -0.5, 0), v(4, 0.5, 4), { kinematic: true });
  const ch = p.createCharacter(v(2, 2, 0), R, HH);
  run(p, ch, 60);
  let t = 0;
  // 0.5 rad/s로 π초 → +90도: (2, 0)이 (0, -2) 쪽으로
  run(p, ch, Math.round(Math.PI / H), {
    before: () => {
      t += H;
      p.setPose(disc, v(0, -0.5, 0), 0.5 * t);
    },
  });
  expect(ch.position.x).toBeCloseTo(0, 0);
  expect(ch.position.z).toBeCloseTo(-2, 0);
  expect(ch.grounded).toBe(true);
  p.dispose();
});

test('도는 막대가 서 있는 캐릭터를 밀어낸다(관통하지 않는다)', async () => {
  const p = await createPhysics();
  p.addBox(v(0, -0.5, 0), v(10, 0.5, 10));
  const bar = p.addBox(v(0, 0.55, 0), v(3, 0.2, 0.2), { kinematic: true });
  const ch = p.createCharacter(v(2, STAND + 0.05, -1.2), R, HH);
  run(p, ch, 30);
  const start = { ...ch.position };
  let t = 0;
  let deepest = 0;
  for (let i = 0; i < 180; i++) {
    t += H;
    const a = 1.5 * t;
    p.setPose(bar, v(0, 0.55, 0), a);
    p.step(H);
    ch.move(v(0, 0, 0), H);
    // 막대 좌표계에서 캐릭터가 막대 두께 안으로 얼마나 들어갔나
    const lz = ch.position.x * Math.sin(a) + ch.position.z * Math.cos(a);
    const lx = ch.position.x * Math.cos(a) - ch.position.z * Math.sin(a);
    if (Math.abs(lx) < 3) deepest = Math.max(deepest, 0.2 + R - Math.abs(lz));
  }
  expect(Math.hypot(ch.position.x - start.x, ch.position.z - start.z)).toBeGreaterThan(1);
  expect(deepest).toBeLessThan(0.15);
  p.dispose();
});

test('teleport: 위치를 옮기고 낙하 속도를 지운다', async () => {
  const { p, ch } = await landOn();
  ch.jump();
  run(p, ch, 10);
  ch.teleport(v(1, 3, -2));
  expect(ch.position).toEqual({ x: 1, y: 3, z: -2 });
  expect(ch.vy).toBe(0);
  expect(ch.grounded).toBe(false);
  p.dispose();
});

test('dispose 뒤 다시 만들어도 된다(wasm은 한 번만 받는다)', async () => {
  const a = await createPhysics();
  a.dispose();
  a.dispose();
  const b = await createPhysics();
  expect(b.R).toBe(a.R);
  b.dispose();
});
