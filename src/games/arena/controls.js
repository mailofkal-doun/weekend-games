import { createJoystick, stickToMove } from '../../kit/input/joystick.js';
import { createButton } from '../../kit/input/button.js';
import { soloLayout, splitLayout } from '../../kit/input/layouts.js';

export const SKILL_LABEL = { dash: '대시', shield: '방패', heal: '회복' };

// 카메라가 (0, 18, 12)에서 원점을 보므로 화면 오른쪽 = +x, 화면 아래 = +z
export { stickToMove };

/** 발사는 꾹 누르면 계속, 한 프레임 안의 짧은 탭도 놓치지 않는다. 스킬은 누른 순간만. */
export function readInput(pad) {
  const { mx, mz } = stickToMove(pad.stick.value);
  const tap = pad.fire.justPressed();
  return { mx, mz, fire: pad.fire.pressed || tap, skill: pad.skill.justPressed() };
}

const WIDE = 300;

const FIRE_H = 90;

/**
 * act 영역을 발사·스킬 두 칸으로 나눈다. 버튼은 칸의 가로 가운데, 칸 아래 끝에서 48px 위에 놓인다(button.js).
 * 넓으면(혼자 하기) 발사는 오른쪽 끝, 스킬은 그 왼쪽 조금 위.
 * 좁으면(둘이 하기) 발사는 맨 아래, 스킬은 바로 위. 둘 다 화면 아래쪽이고 위쪽 절반은 비워 가운데 싸움터를 가리지 않는다.
 */
export function actionRects(act) {
  const w = act.x1 - act.x0;
  const h = act.y1 - act.y0;
  if (w >= WIDE) {
    const fx0 = act.x1 - Math.min(190, w / 2);
    const sx0 = Math.max(act.x0, fx0 - 150);
    return {
      fire: { x0: fx0, y0: act.y0, x1: act.x1, y1: act.y1 },
      skill: { x0: sx0, y0: act.y0, x1: fx0, y1: act.y1 - Math.min(60, h * 0.2) },
    };
  }
  const fireTop = act.y1 - FIRE_H;
  return {
    fire: { x0: act.x0, y0: fireTop, x1: act.x1, y1: act.y1 },
    skill: { x0: act.x0, y0: Math.max(act.y0, Math.min(act.y0 + h * 0.5, fireTop - 76)), x1: act.x1, y1: fireTop },
  };
}

function createPad(layer, region, skillLabel, small) {
  const stick = createJoystick(layer, () => region().move);
  const fire = createButton(layer, { label: '발사', getRect: () => actionRects(region().act).fire });
  const skill = createButton(layer, { label: skillLabel, getRect: () => actionRects(region().act).skill });
  if (small) for (const b of [fire, skill]) b.el.classList.add('small');
  let shown = 0;
  return {
    read: () => readInput({ stick, fire, skill }),
    /** 쿨다운 중이면 흐리게 하고 남은 초를 보여 준다. 다시 쓸 수 있게 되면 한 번 튄다. */
    setCooldown(cd) {
      const n = cd > 0 ? Math.ceil(cd) : 0;
      if (n === shown) return;
      const wasCool = shown > 0;
      shown = n;
      skill.el.textContent = n > 0 ? String(n) : skillLabel;
      skill.el.classList.toggle('cool', n > 0);
      if (n === 0 && wasCool) {
        skill.el.classList.remove('ready');
        void skill.el.offsetWidth;
        skill.el.classList.add('ready');
      }
    },
    dispose() {
      stick.dispose();
      fire.dispose();
      skill.dispose();
    },
  };
}

/**
 * solo: 왼쪽 이동, 오른쪽 버튼. local2p: 왼쪽 절반 1P, 오른쪽 절반 2P(이동이 바깥쪽이라 좌우가 거울처럼 놓인다).
 * local2p 버튼은 화면을 덜 가리게 작게(60px) 그린다.
 */
export function createPads(layer, mode, skills) {
  const size = () => [window.innerWidth, window.innerHeight];
  const solo = mode === 'solo';
  const regions = solo
    ? [() => soloLayout(...size())]
    : [() => splitLayout(...size()).p1, () => splitLayout(...size()).p2];
  return regions.map((region, i) => createPad(layer, region, SKILL_LABEL[skills[i]] ?? '스킬', !solo));
}
