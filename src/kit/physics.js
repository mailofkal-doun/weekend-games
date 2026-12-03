/**
 * Rapier 물리와 캐릭터 이동. wasm이 든 rapier는 createPhysics()를 처음 부를 때 받는다(쓰는 게임 청크에만 들어간다).
 *
 * 한 조각(sub-step)마다 게임이 할 순서:
 *   1. 움직이는 상자마다 setPose(body, pos, rotY)
 *   2. physics.step(h)
 *   3. character.move(desired, h)
 * 큰 dt는 subSteps(dt)로 1/60초 이하 조각으로 나눠서 돌린다.
 */

export const MAX_STEP = 1 / 60;
const MAX_STEPS = 8;
// KCC가 캐릭터와 주변 사이에 두는 틈(m)
const OFFSET = 0.02;

/** dt를 max 이하의 같은 크기 조각으로 나눈다. 몇 초가 튀어도 MAX_STEPS 조각까지만 돌리고 나머지는 버린다. */
export function subSteps(dt, max = MAX_STEP) {
  if (!(dt > 0)) return { n: 0, h: 0 };
  const total = Math.min(dt, max * MAX_STEPS);
  const n = Math.max(1, Math.ceil(total / max - 1e-9));
  return { n, h: total / n };
}

/**
 * 코요테 타임(발판을 떠난 직후 coyote초 동안 점프 허용)과 입력 버퍼(땅에 닿기 buffer초 전에 누른 점프 기억).
 * update(dt, grounded, pressed): grounded는 이번 조각 시작 때 상태, pressed는 이번 조각에 새로 눌렀는지. 점프할 차례면 true.
 */
export function createJumpTimer({ coyote = 0.1, buffer = 0.1 } = {}) {
  let sinceGround = Infinity;
  let sincePress = Infinity;
  return {
    update(dt, grounded, pressed) {
      sinceGround = grounded ? 0 : sinceGround + dt;
      sincePress = pressed ? 0 : sincePress + dt;
      if (sincePress > buffer || sinceGround > coyote) return false;
      sincePress = Infinity;
      sinceGround = Infinity;
      return true;
    },
    reset() {
      sinceGround = Infinity;
      sincePress = Infinity;
    },
  };
}

/** 수평 속도 vel({x, z})을 target 쪽으로 초당 accel만큼 바꾼다(넘치지 않음). */
export function steerVelocity(vel, target, accel, dt) {
  const dx = target.x - vel.x;
  const dz = target.z - vel.z;
  const len = Math.hypot(dx, dz);
  const max = accel * dt;
  if (len <= max) {
    vel.x = target.x;
    vel.z = target.z;
  } else {
    vel.x += (dx / len) * max;
    vel.z += (dz / len) * max;
  }
  return vel;
}

/** 자세 from → to({x, y, z, rotY})로 움직인 물체에 붙어 있던 점 p의 새 위치. 회전은 y축(three.js와 같은 방향). */
export function carryPoint(from, to, p) {
  const a = to.rotY - from.rotY;
  const rx = p.x - from.x;
  const rz = p.z - from.z;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: to.x + rx * c + rz * s, y: to.y + (p.y - from.y), z: to.z - rx * s + rz * c };
}

let rapierLoading = null;
function loadRapier() {
  rapierLoading ??= import('@dimforge/rapier3d-compat').then(async (mod) => {
    const R = mod.default ?? mod;
    await R.init();
    return R;
  });
  rapierLoading.catch(() => {
    rapierLoading = null;
  });
  return rapierLoading;
}

const yQuat = (rotY) => ({ x: 0, y: Math.sin(rotY / 2), z: 0, w: Math.cos(rotY / 2) });
const pose = (p, rotY) => ({ x: p.x, y: p.y, z: p.z, rotY });

/**
 * @returns {Promise<{R, world, step(dt), addBox(pos, half, opts?), setPose(body, pos, rotY?), createCharacter(pos, radius, halfHeight, opts?), dispose()}>}
 */
export async function createPhysics() {
  const R = await loadRapier();
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  // 코드가 옮기는 상자: body 핸들 → {body, from, to, cur}
  const movers = new Map();
  let disposed = false;

  /**
   * 상자 하나. kinematic이면 게임이 setPose로 옮기는 상자다.
   * Rapier 0.21의 KinematicCharacterController는 kinematicPositionBased 몸체 위를 걸을 때 거의 매 조각 멈춘다
   * (멈춰 있는 몸체에서도 600조각 중 561번). 그래서 몸체 종류는 fixed로 두고 setTranslation/setRotation으로 옮기며,
   * 올라탄 캐릭터를 같이 옮기는 일과 미는 일은 이 파일이 직접 한다.
   */
  function addBox(pos, half, { kinematic = false, rotY = 0 } = {}) {
    const body = world.createRigidBody(
      R.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y, pos.z).setRotation(yQuat(rotY)),
    );
    world.createCollider(R.ColliderDesc.cuboid(half.x, half.y, half.z), body);
    if (kinematic) {
      const p = pose(pos, rotY);
      movers.set(body.handle, { body, from: p, to: p, cur: p });
    }
    return body;
  }

  function setPose(body, pos, rotY) {
    const m = movers.get(body.handle);
    if (!m) return;
    m.cur = pose(pos, rotY ?? m.cur.rotY);
    body.setTranslation(pos, true);
    body.setRotation(yQuat(m.cur.rotY), true);
  }

  function step(dt) {
    if (disposed || !(dt > 0)) return;
    for (const m of movers.values()) {
      m.from = m.to;
      m.to = m.cur;
    }
    world.timestep = dt;
    world.step();
  }

  const moverOf = (collider) => {
    const body = collider?.parent();
    return body ? movers.get(body.handle) ?? null : null;
  };

  /**
   * KinematicCharacterController 캐릭터. 경사 maxSlope(45도), 계단 stepHeight(0.3m), 바닥 붙기, 중력, 점프(코요테·버퍼),
   * 움직이는 상자 위에 타기, 움직이는 상자에 밀리기.
   * position은 캡슐 가운데. move(desired, dt)의 desired는 이번 조각에 가고 싶은 수평 거리(m).
   */
  function createCharacter(pos, radius, halfHeight, opts = {}) {
    const {
      gravity = 30,
      jumpSpeed = 11,
      maxFall = 25,
      coyote = 0.1,
      buffer = 0.1,
      maxSlope = Math.PI / 4,
      stepHeight = 0.3,
      snap = 0.3,
    } = opts;
    const collider = world.createCollider(
      R.ColliderDesc.capsule(halfHeight, radius).setTranslation(pos.x, pos.y, pos.z),
    );
    const kcc = world.createCharacterController(OFFSET);
    kcc.setUp({ x: 0, y: 1, z: 0 });
    kcc.setMaxSlopeClimbAngle(maxSlope);
    kcc.setMinSlopeSlideAngle(maxSlope);
    kcc.enableAutostep(stepHeight, radius * 0.5, false);
    kcc.enableSnapToGround(snap);
    kcc.setSlideEnabled(true);
    const probe = new R.Ball(radius * 0.9);
    const shape = new R.Capsule(halfHeight, radius);
    const noRot = { x: 0, y: 0, z: 0, w: 1 };
    const down = { x: 0, y: -1, z: 0 };
    const timer = createJumpTimer({ coyote, buffer });
    let pressed = false;
    let ground = null;
    let gone = false;

    const ch = {
      position: { x: pos.x, y: pos.y, z: pos.z },
      velocity: { x: 0, y: 0, z: 0 },
      vy: 0,
      grounded: false,
      /** 이번 조각에 점프했는지 */
      jumped: false,
      /** 이번 조각에 땅에 닿았으면 그때 낙하 속도(m/s), 아니면 0 */
      landed: 0,
      /** 이번 조각에 움직이는 상자에 밀렸는지 */
      pushed: false,
      jump() {
        pressed = true;
      },
      move,
      teleport(p) {
        if (gone) return;
        collider.setTranslation(p);
        ch.position.x = p.x;
        ch.position.y = p.y;
        ch.position.z = p.z;
        ch.vy = 0;
        ch.velocity.x = ch.velocity.y = ch.velocity.z = 0;
        ch.grounded = false;
        ground = null;
        pressed = false;
        timer.reset();
      },
      dispose() {
        if (gone) return;
        gone = true;
        if (disposed) return;
        world.removeCharacterController(kcc);
        world.removeCollider(collider, false);
      },
    };

    function findGround() {
      const t = collider.translation();
      const at = { x: t.x, y: t.y - halfHeight, z: t.z };
      const hit = world.castShape(at, noRot, down, probe, 0, radius * 0.1 + OFFSET + 0.1, true, undefined, undefined, collider);
      return hit ? moverOf(hit.collider) : null;
    }

    /** 이번 조각에 움직인 상자(밟고 있는 것 빼고)가 캐릭터를 파고들었으면 그 상자가 그 점을 옮긴 만큼 민다 */
    function pushFrom(t) {
      let px = 0;
      let pz = 0;
      world.intersectionsWithShape(t, noRot, shape, (other) => {
        const m = moverOf(other);
        if (m && m !== ground && m.from !== m.to) {
          const q = carryPoint(m.from, m.to, t);
          px += q.x - t.x;
          pz += q.z - t.z;
        }
        return true;
      }, undefined, undefined, collider);
      return { x: px, z: pz };
    }

    function move(desired, dt) {
      if (gone || disposed || !(dt > 0)) return;
      ch.jumped = false;
      ch.landed = 0;
      const wasGrounded = ch.grounded;
      let t = collider.translation();

      // 1. 밟고 있던 상자가 움직였으면 같이 옮긴다(충돌 검사 없이)
      if (ground && ground.from !== ground.to) {
        const q = carryPoint(ground.from, ground.to, t);
        collider.setTranslation(q);
        t = q;
      }

      // 2. 점프, 중력. 조각 안의 이동은 처음·끝 속도의 평균이라 조각 크기와 상관없이 같은 포물선을 그린다
      let v0 = ch.vy;
      if (timer.update(dt, wasGrounded, pressed)) {
        v0 = jumpSpeed;
        ch.vy = jumpSpeed - gravity * dt;
        ch.jumped = true;
      } else if (wasGrounded) {
        // 땅에 있을 때 아래로 미는 값을 넣으면 KCC가 가끔 수평 이동까지 막는다. 붙어 있기는 snap이 맡는다
        v0 = 0;
        ch.vy = 0;
      } else {
        ch.vy = Math.max(-maxFall, ch.vy - gravity * dt);
      }
      pressed = false;
      const fallSpeed = -ch.vy;
      const dy = ((v0 + ch.vy) / 2) * dt;

      // 3. 밀림 + 원하는 이동을 KCC로 (벽·발판에 막힘, 경사·계단 처리)
      const push = pushFrom(t);
      ch.pushed = push.x !== 0 || push.z !== 0;
      const want = { x: desired.x + push.x, y: (desired.y ?? 0) + dy, z: desired.z + push.z };
      kcc.computeColliderMovement(collider, want);
      const m = kcc.computedMovement();
      const next = { x: t.x + m.x, y: t.y + m.y, z: t.z + m.z };
      collider.setTranslation(next);

      // 머리를 박으면 올라가던 속도를 지운다
      if (ch.vy > 0 && want.y > 1e-6 && m.y < want.y * 0.5) ch.vy = 0;
      ch.grounded = ch.vy <= 0 && kcc.computedGrounded();
      if (ch.grounded && !wasGrounded) ch.landed = Math.max(0, fallSpeed);
      ground = ch.grounded ? findGround() : null;

      ch.velocity.x = m.x / dt;
      ch.velocity.y = m.y / dt;
      ch.velocity.z = m.z / dt;
      ch.position.x = next.x;
      ch.position.y = next.y;
      ch.position.z = next.z;
    }

    return ch;
  }

  return {
    R,
    world,
    step,
    addBox,
    setPose,
    createCharacter,
    dispose() {
      if (disposed) return;
      disposed = true;
      movers.clear();
      world.free();
    },
  };
}
