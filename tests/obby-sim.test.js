import { test, expect } from 'vitest';
import { createPhysics, subSteps } from '../src/kit/physics.js';
import { createObbySim } from '../src/games/obby/sim.js';
import { COURSE } from '../src/games/obby/course.js';
import { MOVE, OBBY, createObbyState, obbyStep, piecePose, respawnFade, topOf } from '../src/games/obby/rules.js';

const H = 1 / 60;
const idle = { mx: 0, mz: 0, jump: false };

async function setup() {
  const physics = await createPhysics();
  const state = createObbyState(COURSE);
  const sim = createObbySim(physics, COURSE, state.respawn);
  const step = (input = idle, h = H) => {
    sim.step(h, input, state.clock + h);
    return obbyStep(state, sim.character.position, h, COURSE);
  };
  return { physics, state, sim, step };
}

test('출발 조각 위에서 1초 안에 서고, 앞으로 밀면 약 6m/s로 -z로 가며 출발 이벤트', async () => {
  const { physics, sim, step } = await setup();
  for (let i = 0; i < 60; i++) step();
  expect(sim.character.grounded).toBe(true);
  const z0 = sim.character.position.z;
  const evs = [];
  for (let i = 0; i < 60; i++) evs.push(...step({ mx: 0, mz: -1, jump: false }));
  expect(z0 - sim.character.position.z).toBeGreaterThan(MOVE.speed * 0.85);
  expect(z0 - sim.character.position.z).toBeLessThan(MOVE.speed * 1.01);
  expect(evs.map((e) => e.type)).toContain('start');
  physics.dispose();
});

test('움직이는 발판 위에 서 있으면 같이 움직인다', async () => {
  const { physics, state, sim, step } = await setup();
  const i = COURSE.findIndex((p) => p.move);
  const piece = COURSE[i];
  const at = () => piecePose(piece, state.clock);
  sim.respawn({ x: at().x, y: topOf(piece) + OBBY.halfHeight + OBBY.radius + 0.1, z: piece.pos[2] });
  for (let k = 0; k < 30; k++) step();
  const rel0 = sim.character.position.x - at().x;
  let drift = 0;
  for (let k = 0; k < 360; k++) {
    step();
    drift = Math.max(drift, Math.abs(sim.character.position.x - at().x - rel0));
  }
  expect(drift).toBeLessThan(0.02);
  expect(sim.character.grounded).toBe(true);
  physics.dispose();
});

test('dt 0.1초 프레임만 와도(조각으로 나눠) 발판을 뚫지 않고, 떨어지면 fall 한 번 뒤 출발 조각으로 돌아온다', async () => {
  const { physics, state, sim, step } = await setup();
  for (let f = 0; f < 30; f++) {
    const { n, h } = subSteps(0.1);
    for (let k = 0; k < n; k++) step(idle, h);
  }
  expect(sim.character.grounded).toBe(true);
  expect(sim.character.position.y).toBeGreaterThan(topOf(COURSE[0]));
  // 옆으로 걸어 떨어진다. 떨어지면 손을 떼고, 가장 어두울 때 다시 태어난다(index.js와 같은 순서)
  const evs = [];
  let moved = false;
  for (let f = 0; f < 50; f++) {
    const { n, h } = subSteps(0.1);
    for (let k = 0; k < n; k++) {
      const input = evs.length ? idle : { mx: 1, mz: 0, jump: false };
      evs.push(...step(input, h));
      if (respawnFade(state.fallT).teleport && !moved) {
        sim.respawn(state.respawn);
        moved = true;
      }
    }
  }
  expect(evs.map((e) => e.type)).toEqual(['fall']);
  expect(moved).toBe(true);
  expect(sim.character.grounded).toBe(true);
  expect(sim.character.position.y).toBeGreaterThan(topOf(COURSE[0]));
  physics.dispose();
});
