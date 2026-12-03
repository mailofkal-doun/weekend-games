const LAYER_CSS =
  'position:absolute;inset:0;touch-action:none;user-select:none;-webkit-user-select:none;' +
  '-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent';

function cancelEvent(pointerId) {
  if (typeof PointerEvent === 'function') return new PointerEvent('pointercancel', { pointerId });
  return Object.assign(new Event('pointercancel'), { pointerId });
}

/**
 * 게임 화면 전체를 덮는 터치 층. 조이스틱·버튼은 이 요소에 붙인다.
 * 길게 누르기 메뉴, 글자 선택, 스크롤·확대를 막고, 화면이 가려지거나 포커스를 잃으면
 * 누르고 있던 손가락마다 pointercancel을 보내 조이스틱과 버튼을 놓게 한다.
 */
export function createTouchLayer(parent, env = { doc: document, win: window }) {
  const { doc, win } = env;
  const el = doc.createElement('div');
  el.className = 'wg-touch';
  el.style.cssText = LAYER_CSS;
  parent.append(el);

  const active = new Set();
  const onDown = (e) => active.add(e.pointerId);
  const onEnd = (e) => active.delete(e.pointerId);
  const onMenu = (e) => e.preventDefault();

  function releaseAll() {
    for (const id of [...active]) el.dispatchEvent(cancelEvent(id));
    active.clear();
  }
  const onVisibility = () => {
    if (doc.visibilityState === 'hidden') releaseAll();
  };

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointerup', onEnd);
  el.addEventListener('pointercancel', onEnd);
  el.addEventListener('contextmenu', onMenu);
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('blur', releaseAll);

  return {
    el,
    releaseAll,
    dispose() {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onEnd);
      el.removeEventListener('pointercancel', onEnd);
      el.removeEventListener('contextmenu', onMenu);
      doc.removeEventListener('visibilitychange', onVisibility);
      win.removeEventListener('blur', releaseAll);
      active.clear();
      el.remove();
    },
  };
}
