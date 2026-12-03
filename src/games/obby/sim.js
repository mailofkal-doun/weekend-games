import { steerVelocity } from '../../kit/physics.js';
import { MOVE, OBBY, isHazard, piecePose } from './rules.js';

/**
 * 코스 조각을 물리 상자로 만들고 플레이어를 움직인다. 위험물은 상자를 만들지 않는다(닿으면 rules.js가 fall로 판정).
 * step(h, input, t): t는 이 조각이 끝나는 시각(state.clock + h). 움직이는 조각을 그 시각 자리로 옮긴 뒤 플레이어를 움직인다.
 */
export function createObbySim(physics, course, spawn) {
  const v3 = ([x, y, z]) => ({ x, y, z });
  const bodies = course.map((p) => (isHazard(p) ? null : physics.addBox(v3(p.pos), v3(p.half), {
    kinematic: Boolean(p.move || p.spin),
    rotY: p.rotY ?? 0,
  })));
  const moving = course.map((p, i) => i).filter((i) => bodies[i] && (course[i].move || course[i].spin));
  const ch = physics.createCharacter(spawn, OBBY.radius, OBBY.halfHeight, { gravity: MOVE.gravity, jumpSpeed: MOVE.jump });
  const vel = { x: 0, z: 0 };
  const target = { x: 0, z: 0 };
  const desired = { x: 0, y: 0, z: 0 };

  return {
    character: ch,
    vel,
    step(h, input, t) {
      for (const i of moving) {
        const p = piecePose(course[i], t);
        physics.setPose(bodies[i], p, p.rotY);
      }
      physics.step(h);
      const len = Math.hypot(input.mx, input.mz);
      const k = len > 1 ? MOVE.speed / len : MOVE.speed;
      target.x = input.mx * k;
      target.z = input.mz * k;
      steerVelocity(vel, target, ch.grounded ? MOVE.accel : MOVE.airAccel, h);
      if (input.jump) ch.jump();
      desired.x = vel.x * h;
      desired.z = vel.z * h;
      ch.move(desired, h);
    },
    respawn(p) {
      ch.teleport(p);
      vel.x = 0;
      vel.z = 0;
    },
    dispose() {
      ch.dispose();
    },
  };
}
