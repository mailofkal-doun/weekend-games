import './input.css';
import { claimPointer } from './layouts.js';

const RADIUS = 56;

/** 카메라가 -z 쪽을 보고 있을 때(아레나 위에서 보기, 3인칭 따라가기): 화면 오른쪽 = +x, 화면 위 = -z */
export function stickToMove(v) {
  return { mx: v.x, mz: v.y };
}

export function joystickVector(dx, dy, radius, deadzone = 0.15) {
  const len = Math.hypot(dx, dy);
  const mag = Math.min(1, len / radius);
  if (len === 0 || mag < deadzone) return { x: 0, y: 0 };
  return { x: (dx / len) * mag, y: (dy / len) * mag };
}

/** 누르기 전 조이스틱 받침을 흐리게 보여 줄 자리: 이동 영역의 아래쪽, 바깥에서 엄지가 닿는 곳 */
export function idleSpot(r) {
  const w = r.x1 - r.x0;
  const h = r.y1 - r.y0;
  return { x: r.x0 + Math.min(w / 2, 150), y: r.y1 - Math.min(h / 2, 110) };
}

export function createJoystick(layer, getRegion) {
  const claim = { id: null };
  let ox = 0;
  let oy = 0;
  const joy = { value: { x: 0, y: 0 }, active: false, dispose };

  layer.style.touchAction = 'none';
  const base = document.createElement('div');
  base.className = 'wg-joy-base';
  const knob = document.createElement('div');
  knob.className = 'wg-joy-knob';
  base.append(knob);
  layer.append(base);

  function showIdle() {
    const p = idleSpot(getRegion());
    base.style.left = `${p.x}px`;
    base.style.top = `${p.y}px`;
    knob.style.transform = 'translate(-50%, -50%)';
    base.classList.add('idle');
  }
  const onResize = () => {
    if (!joy.active) showIdle();
  };
  showIdle();

  function release() {
    claim.id = null;
    joy.active = false;
    joy.value = { x: 0, y: 0 };
    base.classList.remove('on');
    showIdle();
  }

  function onDown(e) {
    if (!claimPointer(claim, { pointerId: e.pointerId, x: e.clientX, y: e.clientY }, getRegion())) return;
    ox = e.clientX;
    oy = e.clientY;
    joy.active = true;
    try { layer.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 */ }
    base.style.left = `${ox}px`;
    base.style.top = `${oy}px`;
    knob.style.transform = 'translate(-50%, -50%)';
    base.classList.remove('idle');
    base.classList.add('on');
  }

  function onMove(e) {
    if (e.pointerId !== claim.id) return;
    const dx = e.clientX - ox;
    const dy = e.clientY - oy;
    joy.value = joystickVector(dx, dy, RADIUS);
    const len = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, RADIUS / len);
    knob.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
  }

  function onUp(e) {
    if (e.pointerId !== claim.id) return;
    try { layer.releasePointerCapture(e.pointerId); } catch { /* 무시 */ }
    release();
  }

  layer.addEventListener('pointerdown', onDown);
  layer.addEventListener('pointermove', onMove);
  layer.addEventListener('pointerup', onUp);
  layer.addEventListener('pointercancel', onUp);
  layer.addEventListener('lostpointercapture', onUp);
  window.addEventListener('resize', onResize);

  function dispose() {
    layer.removeEventListener('pointerdown', onDown);
    layer.removeEventListener('pointermove', onMove);
    layer.removeEventListener('pointerup', onUp);
    layer.removeEventListener('pointercancel', onUp);
    layer.removeEventListener('lostpointercapture', onUp);
    window.removeEventListener('resize', onResize);
    if (claim.id !== null) {
      try { layer.releasePointerCapture(claim.id); } catch { /* 무시 */ }
    }
    release();
    base.remove();
  }

  return joy;
}
