import { createJoystick, stickToMove } from '../../kit/input/joystick.js';
import { createButton } from '../../kit/input/button.js';
import { soloLayout } from '../../kit/input/layouts.js';
import { jumpRect } from '../../kit/input/platformer.js';

/** 왼쪽 조이스틱, 오른쪽 큰 버튼 하나. read()는 프레임마다 한 번 부른다: {mx, mz, act} (act는 누른 순간만 true) */
export function createControls(layer) {
  const region = () => soloLayout(window.innerWidth, window.innerHeight);
  const stick = createJoystick(layer, () => region().move);
  const button = createButton(layer, { label: '점프', getRect: () => jumpRect(region().act) });
  button.el.classList.add('big');
  return {
    read() {
      const { mx, mz } = stickToMove(stick.value);
      return { mx, mz, act: button.justPressed() };
    },
    dispose() {
      stick.dispose();
      button.dispose();
    },
  };
}
