import { ARENA } from './rules.js';

/**
 * 엄폐물. 규칙(총알·이동 판정)과 화면(상자 모델)이 같은 목록을 쓴다. x를 뒤집은 짝이 항상 있다.
 * 두 시작점 사이 z=0 줄은 비워 둔다(컴퓨터는 벽을 피하지 않고 상대에게 곧장 온다).
 */
export const WALLS = [
  { x: 0, z: -3, hw: 1, hd: 0.5 },
  { x: 0, z: 3, hw: 1, hd: 0.5 },
  { x: -4.5, z: -4, hw: 1.5, hd: 0.5 },
  { x: 4.5, z: -4, hw: 1.5, hd: 0.5 },
  { x: -4.5, z: 4, hw: 1.5, hd: 0.5 },
  { x: 4.5, z: 4, hw: 1.5, hd: 0.5 },
];

/** 상자 높이(m). 총열 높이(characters.js GUN_Y ≈ 2.3)보다 높아야 총알이 상자 옆면에서 멈춰 보인다. */
export const WALL_HEIGHT = 2.5;

/** 울타리 선(경기장 경계 바로 바깥) */
export const FENCE = { halfW: ARENA.halfW + 0.4, halfD: ARENA.halfD + 0.4 };

/** 경기장이 올라앉은 떠 있는 섬 */
export const ISLAND = { halfW: ARENA.halfW + 3, halfD: ARENA.halfD + 3 };

/** 울타리 밖 장식. 카메라 아래쪽(z가 큰 쪽)은 화면 밖이라 위쪽과 양옆에 둔다. */
export const DECOR = [
  { kind: 'tree', x: -13.8, z: -9.3, rot: 0.4, s: 2.2 },
  { kind: 'tree', x: 13.6, z: -9.0, rot: 2.1, s: 1.9 },
  { kind: 'tree', x: -13.9, z: 4.6, rot: 1.2, s: 1.8 },
  { kind: 'tree', x: 13.8, z: 6.0, rot: 3.0, s: 2.1 },
  { kind: 'flowers', x: -13.4, z: -3.4, rot: 0.3, s: 2 },
  { kind: 'flowers', x: 13.5, z: -1.6, rot: 1.9, s: 2 },
  { kind: 'flowers', x: -6.8, z: -10, rot: 0.9, s: 2 },
  { kind: 'flowers', x: 5.6, z: -10.1, rot: 2.6, s: 2 },
  { kind: 'flowers', x: 13.4, z: 2.6, rot: 0.1, s: 1.8 },
  { kind: 'rocks', x: -13.5, z: 0.6, rot: 0.7, s: 2 },
  { kind: 'rocks', x: 13.7, z: -5.2, rot: 2.2, s: 1.8 },
  { kind: 'rocks', x: 1.8, z: -10.2, rot: 1.4, s: 1.7 },
  { kind: 'rocks', x: -13.6, z: 8.2, rot: 2.8, s: 1.6 },
];
