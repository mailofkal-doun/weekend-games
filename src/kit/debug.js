/** URL에 debug=1이 있을 때만 FPS, draw call, 삼각형 수를 구석에 표시한다. 해시 뒤 쿼리(#/play/x/solo?debug=1)도 본다. */
export function isDebug(loc = location) {
  const hashQuery = String(loc.hash || '').split('?')[1] || '';
  return [loc.search, hashQuery].some((q) => new URLSearchParams(q).get('debug') === '1');
}

export function createDebugOverlay(renderer) {
  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;left:4px;top:4px;z-index:9999;padding:4px 6px;background:rgba(27,35,64,.8);' +
    'color:#fff;font:11px/1.3 monospace;pointer-events:none;white-space:pre';
  document.body.append(box);
  let fps = 60;
  let last = performance.now();
  let lastShown = 0;
  return {
    tick(now = performance.now()) {
      const dt = now - last;
      last = now;
      if (dt > 0) fps += (1000 / dt - fps) * 0.1;
      if (now - lastShown < 250) return;
      lastShown = now;
      const r = renderer.info.render;
      box.textContent = `fps ${fps.toFixed(0)}\ncalls ${r.calls}\ntris ${r.triangles}`;
    },
    dispose() {
      box.remove();
    },
  };
}
