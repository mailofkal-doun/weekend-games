/**
 * 규칙: 화면·물리와 상관없는 순수 함수만 둔다. 앞은 -z, 오른쪽은 +x.
 * 캐릭터 위치 p는 캡슐 가운데 {x, y, z}.
 */

/** 아이들이 바꿔 달라고 할 값 */
export const TUNE = {
  speed: 6, // 달리는 빠르기(초당 m)
  jump: 11, // 점프 힘(튀어 오르는 초속 m). 11이면 약 2m 높이
  fallY: -10, // 이 높이보다 떨어지면 출발점으로(m)
};

export const GRAVITY = 30; // 끌어내리는 힘(m/s²)
/** 캐릭터 캡슐: 반지름, 가운데 원통 높이의 절반(m) */
export const BODY = { radius: 0.35, halfHeight: 0.45 };
const STAND = BODY.halfHeight + BODY.radius;
const DEPTH = 1; // 발판 두께(m)

/** 발판: 가운데 x·z, 윗면 높이 top, 가로·세로 절반 hx·hz(m). 첫 발판에서 출발, goal 발판에 닿으면 골인 */
export const COURSE = [
  { model: 'blockLarge', x: 0, z: 0, top: 0, hx: 3, hz: 3 },
  { model: 'block', x: 0, z: -7.5, top: 0, hx: 2, hz: 2 },
  { model: 'block', x: 2.5, z: -13, top: 0.5, hx: 1.5, hz: 1.5 },
  { model: 'block', x: -1, z: -18.5, top: 1, hx: 1.5, hz: 1.5 },
  { model: 'block', x: 1, z: -24, top: 1.5, hx: 2, hz: 1.5 },
  { model: 'block', x: -1.5, z: -29.5, top: 2, hx: 1.5, hz: 1.5 },
  { model: 'blockLarge', x: 0, z: -35.5, top: 2, hx: 3, hz: 3, goal: true },
];
export const GOAL = COURSE.find((p) => p.goal);

/** 발판 상자(가운데, 반 크기). 물리와 화면이 같이 쓴다 */
export function padBox(pad) {
  return { pos: { x: pad.x, y: pad.top - DEPTH / 2, z: pad.z }, half: { x: pad.hx, y: DEPTH / 2, z: pad.hz } };
}

/** 출발 자리(캡슐 가운데): 출발 발판 뒤쪽 위 */
export function spawnPoint() {
  const start = COURSE[0];
  return { x: start.x, y: start.top + STAND + 0.1, z: start.z + start.hz - 1.5 };
}

/** p가 발판 위에 서 있거나 그 바로 위 공중에 있다 */
export function isOnTop(pad, p) {
  const feet = p.y - STAND - pad.top;
  return Math.abs(p.x - pad.x) <= pad.hx && Math.abs(p.z - pad.z) <= pad.hz && feet >= -0.3 && feet <= 1.5;
}

/** 높이 rise만큼 오르는 점프로 갈 수 있는 수평 거리(m). 못 오르는 높이면 0 */
export function jumpReach(rise) {
  const d = TUNE.jump * TUNE.jump - 2 * GRAVITY * rise;
  if (d < 0) return 0;
  return (TUNE.speed * (TUNE.jump + Math.sqrt(d))) / GRAVITY;
}

/** 두 발판 가장자리 사이 수평 거리(m) */
export function gapBetween(a, b) {
  const dx = Math.max(0, Math.abs(a.x - b.x) - a.hx - b.hx);
  const dz = Math.max(0, Math.abs(a.z - b.z) - a.hz - b.hz);
  return Math.hypot(dx, dz);
}

/** 새 판. 시계는 출발 발판을 벗어날 때 돌기 시작한다 */
export function createState() {
  return { time: 0, running: false, finished: false };
}

/**
 * dt초 진행. p는 이번 조각 뒤 캐릭터 위치. 생긴 일을 돌려준다:
 * start(출발 발판을 벗어남), fall(떨어짐: 부르는 쪽이 출발 자리로 옮긴다), goal(골인)
 */
export function step(state, p, dt) {
  const events = [];
  if (!(dt > 0) || state.finished) return events;
  const start = COURSE[0];
  if (!state.running && (Math.abs(p.x - start.x) > start.hx || Math.abs(p.z - start.z) > start.hz)) {
    state.running = true;
    events.push({ type: 'start' });
  }
  if (state.running) state.time += dt;
  if (p.y < TUNE.fallY) events.push({ type: 'fall' });
  else if (state.running && isOnTop(GOAL, p)) {
    state.finished = true;
    events.push({ type: 'goal' });
  }
  return events;
}
