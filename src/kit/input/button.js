import './input.css';
import { claimPointer } from './layouts.js';

const SIZE = 72;
const MARGIN = 12;

export function createButton(layer, opts) {
  const claim = { id: null };
  let edge = false;
  layer.style.touchAction = 'none';
  const el = document.createElement('div');
  el.className = 'wg-btn';
  el.textContent = opts.label;
  layer.append(el);

  // el: 쿨다운 숫자·흐림처럼 게임이 겉모습을 바꿀 때 쓴다
  const btn = {
    pressed: false,
    el,
    justPressed() {
      const r = edge;
      edge = false;
      return r;
    },
    dispose,
  };

  function place() {
    const r = opts.getRect();
    const cx = (r.x0 + r.x1) / 2;
    const bottom = r.y1 - MARGIN;
    el.style.left = `${cx}px`;
    el.style.top = `${Math.max(r.y0 + SIZE / 2, bottom - SIZE / 2)}px`;
  }
  place();

  function release() {
    claim.id = null;
    btn.pressed = false;
    el.classList.remove('down');
  }

  function onDown(e) {
    if (!claimPointer(claim, { pointerId: e.pointerId, x: e.clientX, y: e.clientY }, opts.getRect())) return;
    btn.pressed = true;
    edge = true;
    try { layer.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 */ }
    place();
    el.classList.add('down');
  }

  function onUp(e) {
    if (e.pointerId !== claim.id) return;
    try { layer.releasePointerCapture(e.pointerId); } catch { /* 무시 */ }
    release();
  }

  layer.addEventListener('pointerdown', onDown);
  layer.addEventListener('pointerup', onUp);
  layer.addEventListener('pointercancel', onUp);
  layer.addEventListener('lostpointercapture', onUp);
  window.addEventListener('resize', place);

  function dispose() {
    layer.removeEventListener('pointerdown', onDown);
    layer.removeEventListener('pointerup', onUp);
    layer.removeEventListener('pointercancel', onUp);
    layer.removeEventListener('lostpointercapture', onUp);
    window.removeEventListener('resize', place);
    if (claim.id !== null) {
      try { layer.releasePointerCapture(claim.id); } catch { /* 무시 */ }
    }
    release();
    el.remove();
  }

  return btn;
}
