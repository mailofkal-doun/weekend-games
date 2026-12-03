/**
 * 3인칭 따라가는 카메라. 방향은 고정(항상 -z를 본다)이라 조이스틱 위 = -z, 오른쪽 = +x가 그대로 맞는다(input/joystick.js stickToMove).
 * 위치는 매 프레임 새로 정해서 쓰므로 juice.shake가 더한 흔들림이 쌓이지 않는다.
 */
export const FOLLOW = { back: 6, up: 3, lookUp: 1, lookAhead: 3, stiffness: 7 };

/** 목표(캐릭터 가운데) 기준 카메라 자리와 보는 점 */
export function followPose(target, opts = {}) {
  const o = { ...FOLLOW, ...opts };
  return {
    pos: { x: target.x, y: target.y + o.up, z: target.z + o.back },
    look: { x: target.x, y: target.y + o.lookUp, z: target.z - o.lookAhead },
  };
}

export function createFollowCamera(camera, opts = {}) {
  const o = { ...FOLLOW, ...opts };
  const pos = { x: 0, y: 0, z: 0 };
  const look = { x: 0, y: 0, z: 0 };

  function apply() {
    camera.position.set(pos.x, pos.y, pos.z);
    camera.lookAt(look.x, look.y, look.z);
  }

  return {
    /** 그 자리로 바로(처음, 다시 태어날 때) */
    snap(target) {
      const f = followPose(target, o);
      Object.assign(pos, f.pos);
      Object.assign(look, f.look);
      apply();
    },
    /** 1 - e^(-k·dt)만큼 다가간다. dt가 커도 1을 넘지 않아 지나치지 않는다 */
    update(target, dt) {
      const f = followPose(target, o);
      const k = dt > 0 ? 1 - Math.exp(-o.stiffness * dt) : 0;
      for (const key of ['x', 'y', 'z']) {
        pos[key] += (f.pos[key] - pos[key]) * k;
        look[key] += (f.look[key] - look[key]) * k;
      }
      apply();
    },
  };
}
