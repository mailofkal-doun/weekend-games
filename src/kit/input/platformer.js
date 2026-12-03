import { createJoystick, stickToMove } from './joystick.js';
import { createButton } from './button.js';
import { soloLayout } from './layouts.js';

const JUMP_W = 220;

/** 점프 버튼 영역: 오른쪽 조작 영역의 오른쪽 끝. 버튼(96px)이 화면 아래에 붙지 않게 아래를 14px 띄운다 */
export function jumpRect(act) {
  const w = act.x1 - act.x0;
  return { x0: act.x1 - Math.min(JUMP_W, w), y0: act.y0, x1: act.x1, y1: act.y1 - 14 };
}

/** 점프는 누른 순간만 true(꾹 눌러도 한 번) */
export function readPlatformer(pad) {
  const { mx, mz } = stickToMove(pad.stick.value);
  return { mx, mz, jump: pad.jump.justPressed() };
}

/** 혼자 하기 배치: 왼쪽 조이스틱, 오른쪽 큰 "점프" 버튼. read()는 프레임마다 한 번 부른다 */
export function createPlatformerPad(layer) {
  const region = () => soloLayout(window.innerWidth, window.innerHeight);
  const stick = createJoystick(layer, () => region().move);
  const jump = createButton(layer, { label: '점프', getRect: () => jumpRect(region().act) });
  jump.el.classList.add('big');
  return {
    read: () => readPlatformer({ stick, jump }),
    dispose() {
      stick.dispose();
      jump.dispose();
    },
  };
}
