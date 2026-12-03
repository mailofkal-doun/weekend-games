/**
 * 장애물 코스 규칙. 화면·물리와 상관없는 순수 함수만 둔다.
 * 조각(Piece): {model, pos: [x, y, z] 상자 가운데, half: [hx, hy, hz], rotY?, move?: {axis, amp, period}, spin? (rad/s),
 *               checkpoint?, goal?, deco? (아치처럼 길이 아닌 조각)}
 */

/** 플레이어 캡슐 크기, 떨어짐 판정 높이, 다시 태어나는 연출 시간(초) */
export const OBBY = { radius: 0.35, halfHeight: 0.45, fallY: -10, respawnTime: 0.8 };

/** 달리기 6m/s, 점프 초속 11m/s, 중력 30m/s² → 점프 높이 2.02m, 평지 최대 거리 4.4m */
export const MOVE = { speed: 6, accel: 40, airAccel: 20, jump: 11, gravity: 30 };

const HAZARDS = ['saw', 'spikes'];
const FADE_OUT = 0.3;
const FADE_HOLD = 0.1;
const SPAWN_LIFT = 0.1;
const STAND = OBBY.halfHeight + OBBY.radius;

export const isHazard = (piece) => HAZARDS.includes(piece.model);
export const topOf = (piece) => piece.pos[1] + piece.half[1];

export function platformOffset(move, t) {
  return move.amp * Math.sin((2 * Math.PI * t) / move.period);
}

/** 시각 t에서 조각의 가운데와 y 회전 */
export function piecePose(piece, t) {
  const p = { x: piece.pos[0], y: piece.pos[1], z: piece.pos[2], rotY: (piece.rotY ?? 0) + (piece.spin ?? 0) * t };
  if (piece.move) p[piece.move.axis] += platformOffset(piece.move, t);
  return p;
}

/** 출발선: 출발 조각(코스 첫 조각) 앞 끝에서 1m 안쪽. 이 선을 -z 쪽으로 넘으면 시계가 돈다 */
export function startLineZ(course) {
  const s = course[0];
  return s.pos[2] - s.half[2] + 1;
}

function spawnAbove(piece, dz = 0) {
  return { x: piece.pos[0], y: topOf(piece) + STAND + SPAWN_LIFT, z: piece.pos[2] + dz };
}

/** 높이 rise만큼 오르는 점프로 갈 수 있는 수평 거리(m). 못 오르는 높이면 0 */
export function jumpReach(rise) {
  const { jump, gravity, speed } = MOVE;
  const d = jump * jump - 2 * gravity * rise;
  if (d < 0) return 0;
  return (speed * (jump + Math.sqrt(d))) / gravity;
}

/** 조각 좌표계로 옮긴 플레이어 위치 */
function local(piece, p, t) {
  const c = piecePose(piece, t);
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  const cos = Math.cos(c.rotY);
  const sin = Math.sin(c.rotY);
  return { x: dx * cos - dz * sin, y: p.y - c.y, z: dx * sin + dz * cos };
}

/** 플레이어(캡슐 가운데 p)가 조각 윗면 위에 서 있거나 그 바로 위 공중에 있다 */
export function isOnTop(piece, p, t) {
  const l = local(piece, p, t);
  const [hx, hy, hz] = piece.half;
  const feet = l.y - STAND - hy;
  return Math.abs(l.x) <= hx && Math.abs(l.z) <= hz && feet >= -0.3 && feet <= 1.5;
}

/** 캡슐(세로 선분 + 반지름)이 위험물 상자에 닿았다 */
export function touchesHazard(piece, p, t) {
  const l = local(piece, p, t);
  const [hx, hy, hz] = piece.half;
  const dx = Math.max(0, Math.abs(l.x) - hx);
  const dz = Math.max(0, Math.abs(l.z) - hz);
  const dy = Math.max(0, Math.abs(l.y) - hy - OBBY.halfHeight);
  return Math.hypot(dx, dy, dz) < OBBY.radius;
}

export function createObbyState(course) {
  const start = course[0];
  return {
    time: 0,
    running: false,
    finished: false,
    checkpoint: 0,
    respawn: spawnAbove(start, start.half[2] - 1.5),
    // 움직이는 조각이 쓰는 시계(초). 출발 전에도, 다시 하기를 해도 계속 간다
    clock: 0,
    // 떨어진 뒤 다시 태어나기까지 남은 시간. 이 동안은 판정을 하지 않는다
    fallT: 0,
  };
}

/**
 * 한 조각(dt초)을 진행한다. player는 캡슐 가운데. 이벤트 목록을 돌려준다.
 * checkpoint 이벤트의 index는 몇 번째 체크포인트인지(1부터), fall의 index는 닿은 위험물 조각 번호(아래로 떨어지면 없음).
 */
export function obbyStep(state, player, dt, course) {
  const events = [];
  if (!(dt > 0)) return events;
  state.clock += dt;
  if (state.running && !state.finished) state.time += dt;
  if (state.fallT > 0) {
    state.fallT = Math.max(0, state.fallT - dt);
    return events;
  }
  if (state.finished) return events;
  const t = state.clock;

  if (!state.running && player.z < startLineZ(course)) {
    state.running = true;
    events.push({ type: 'start' });
  }

  let fall = player.y < OBBY.fallY ? { type: 'fall' } : null;
  for (let i = 0; i < course.length && !fall; i++) {
    if (isHazard(course[i]) && touchesHazard(course[i], player, t)) fall = { type: 'fall', index: i };
  }
  if (fall) {
    state.fallT = OBBY.respawnTime;
    events.push(fall);
    return events;
  }

  let n = 0;
  for (const piece of course) {
    if (!piece.checkpoint) continue;
    n++;
    if (n > state.checkpoint && isOnTop(piece, player, t)) {
      state.checkpoint = n;
      state.respawn = spawnAbove(piece);
      events.push({ type: 'checkpoint', index: n });
    }
  }

  const goal = course.find((p) => p.goal);
  if (state.running && goal && isOnTop(goal, player, t)) {
    state.finished = true;
    events.push({ type: 'finish' });
  }
  return events;
}

/**
 * 떨어진 뒤 화면 어둡기(0~1). fallT는 남은 시간. 0.3초 어두워지고, 0.1초 그대로, 남은 시간 동안 밝아진다.
 * teleport는 완전히 어두워진 뒤부터 true(그때 한 번 옮긴다).
 */
export function respawnFade(fallT) {
  if (!(fallT > 0)) return { dark: 0, teleport: false };
  const T = OBBY.respawnTime;
  const e = Math.max(0, T - fallT);
  if (e < FADE_OUT) return { dark: e / FADE_OUT, teleport: false };
  if (e < FADE_OUT + FADE_HOLD) return { dark: 1, teleport: true };
  return { dark: Math.max(0, 1 - (e - FADE_OUT - FADE_HOLD) / (T - FADE_OUT - FADE_HOLD)), teleport: true };
}
