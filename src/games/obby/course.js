/**
 * 견본 코스. 앞은 -z. 한 줄이 조각 하나(rules.js의 Piece). 길은 위에서 아래 순서로 밟는다.
 * 이웃 발판 사이 틈은 tests/obby-course.test.js가 점프 수치로 확인한다(가장 넓은 틈 2.5m, 평지 최대 4.4m의 57%).
 */

/** 윗면 높이 top으로 발판 조각을 만든다. hy는 두께의 절반 */
const pad = (model, x, top, z, hx, hz, hy, extra) => ({ model, pos: [x, top - hy, z], half: [hx, hy, hz], ...extra });

export const COURSE = [
  pad('blockLarge', 0, 0, 0, 3, 4, 0.8), // 0 출발
  pad('blockLarge', 0, 0, -7.5, 2.5, 2, 0.8),
  pad('block', 1.5, 0.5, -13, 1.5, 1.5, 0.8),
  pad('block', -1, 1, -18, 1.5, 1.5, 0.8),
  pad('blockLarge', 0, 1, -24, 3, 3, 0.8, { checkpoint: true }),
  pad('blockMoving', 0, 1, -30.5, 1.5, 1.5, 0.25, { move: { axis: 'x', amp: 2.5, period: 4 } }),
  pad('blockLarge', 0, 1, -37, 3, 3, 0.8),
  // 6번 발판 위를 도는 막대: 바닥에서 0.35~0.75m 높이라 점프로 넘는다. 부딪히면 밀린다
  { model: 'sweeper', pos: [0, 1.55, -37], half: [2.8, 0.2, 0.2], spin: 1.4 },
  pad('block', 0, 1.5, -44, 1.5, 1.5, 0.8),
  pad('blockLarge', 0, 2, -50.5, 3.5, 3.5, 0.8, { goal: true }),
  // 골 아치(지나가는 길은 아님)
  { model: 'block', pos: [-3.1, 3.4, -52], half: [0.4, 1.4, 0.4], deco: true },
  { model: 'block', pos: [3.1, 3.4, -52], half: [0.4, 1.4, 0.4], deco: true },
  { model: 'block', pos: [0, 5.1, -52], half: [3.5, 0.3, 0.4], deco: true },
];

/** 그림자를 드리우지 않는 장식. y는 놓을 윗면 높이, s는 크기 배율 */
export const DECOR = [
  { model: 'tree', x: -2.3, y: 0, z: 3, rot: 0.4, s: 1.4 },
  { model: 'flowers', x: 2.2, y: 0, z: 2.6, rot: 1.1, s: 1.6 },
  { model: 'flowers', x: -2.2, y: 1, z: -21.8, rot: 2.3, s: 1.4 },
  { model: 'rocks', x: 2.3, y: 1, z: -26.3, rot: 0.7, s: 1.3 },
  { model: 'tree', x: 2.6, y: 2, z: -47.8, rot: 2.6, s: 1.3 },
  { model: 'flowers', x: -2.6, y: 2, z: -47.6, rot: 0.2, s: 1.5 },
];
