/**
 * 규칙: 화면과 상관없는 순수 함수만 둔다. 땅 가운데가 원점, 앞은 -z, 오른쪽은 +x.
 * 입력 {mx, mz, act}: mx·mz는 조이스틱(-1~1), act는 버튼을 누른 순간만 true.
 */

/** 아이들이 바꿔 달라고 할 값 */
export const TUNE = {
  speed: 6, // 달리는 빠르기(초당 m)
  time: 30, // 한 판 시간(초)
  coins: 8, // 땅에 놓이는 동전 수
  half: 14, // 땅 크기: 가운데에서 끝까지(m)
  pickRadius: 1.0, // 이만큼 가까이 가면 동전을 줍는다(m)
  hop: 1.2, // 점프 높이(m)
};

const HOP_GRAVITY = 25; // 점프한 뒤 끌어내리는 힘(m/s²)
const COIN_EDGE = 1; // 동전은 땅 끝에서 이만큼 안쪽에 놓는다(m)
const COIN_AWAY = 3; // 새 동전은 캐릭터에서 이만큼 떨어진 곳에 놓는다(m)

/** 0~1 난수. 같은 seed로 시작하면 늘 같은 순서로 나온다(mulberry32) */
function random(state) {
  state.seed = (state.seed + 0x6d2b79f5) | 0;
  let t = state.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function placeCoin(state) {
  const r = TUNE.half - COIN_EDGE;
  let coin;
  for (let i = 0; i < 20; i++) {
    coin = { x: (random(state) * 2 - 1) * r, z: (random(state) * 2 - 1) * r };
    if (Math.hypot(coin.x - state.x, coin.z - state.z) >= COIN_AWAY) break;
  }
  return coin;
}

/** 새 판. hopT는 점프가 끝나기까지 남은 시간(0이면 땅 위) */
export function createState(seed = 1) {
  const state = { seed, x: 0, z: 0, vx: 0, vz: 0, time: TUNE.time, score: 0, over: false, hopT: 0, coins: [] };
  for (let i = 0; i < TUNE.coins; i++) state.coins.push(placeCoin(state));
  return state;
}

/** 점프 한 번에 걸리는 시간(초) */
export function hopTime() {
  return 2 * Math.sqrt((2 * TUNE.hop) / HOP_GRAVITY);
}

/** 지금 점프 높이(m). 땅 위면 0. 그리기용이라 줍기·이동에는 영향이 없다 */
export function hopHeight(state) {
  if (!(state.hopT > 0)) return 0;
  const t = hopTime() - state.hopT;
  return Math.max(0, Math.sqrt(2 * HOP_GRAVITY * TUNE.hop) * t - (HOP_GRAVITY * t * t) / 2);
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** dt초 진행하고 이번에 생긴 일을 돌려준다: pick {x, z}(주운 자리), hop, land, end */
export function step(state, input, dt) {
  const events = [];
  if (!(dt > 0)) return events;
  if (state.hopT > 0) {
    state.hopT = Math.max(0, state.hopT - dt);
    if (state.hopT === 0) events.push({ type: 'land' });
  }
  if (state.over) return events;

  const len = Math.hypot(input.mx, input.mz);
  const k = len > 1 ? TUNE.speed / len : TUNE.speed;
  state.vx = input.mx * k;
  state.vz = input.mz * k;
  state.x = clamp(state.x + state.vx * dt, -TUNE.half, TUNE.half);
  state.z = clamp(state.z + state.vz * dt, -TUNE.half, TUNE.half);

  if (input.act && state.hopT === 0) {
    state.hopT = hopTime();
    events.push({ type: 'hop' });
  }

  state.coins.forEach((coin, i) => {
    if (Math.hypot(coin.x - state.x, coin.z - state.z) > TUNE.pickRadius) return;
    state.score++;
    events.push({ type: 'pick', x: coin.x, z: coin.z });
    state.coins[i] = placeCoin(state);
  });

  state.time = Math.max(0, state.time - dt);
  if (state.time === 0) {
    state.over = true;
    state.vx = 0;
    state.vz = 0;
    events.push({ type: 'end' });
  }
  return events;
}
