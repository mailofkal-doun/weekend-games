import './ui.css';

/** 세로 화면이면 회전 안내가 필요하다. */
export function needsRotateHint(w, h) {
  return h > w;
}

function div(cls, html) {
  const d = document.createElement('div');
  d.className = cls;
  if (html !== undefined) d.innerHTML = html;
  return d;
}

/** 잠깐 떴다 사라지는 안내. 허브처럼 createUi 없이도 쓴다. cancel()은 바로 지운다. */
export function showToast(root, text, ms = 1500, onDone) {
  const t = div('wg-toast wg-big');
  t.textContent = text;
  root.append(t);
  const timer = setTimeout(() => {
    t.remove();
    onDone?.();
  }, ms);
  return {
    el: t,
    cancel() {
      clearTimeout(timer);
      t.remove();
    },
  };
}

export function createUi(root) {
  let shown = null;
  let hudEl = null;
  let disposed = false;
  const toasts = new Set();
  const timers = new Set();
  const sleep = (ms) => new Promise((r) => {
    const id = setTimeout(() => {
      timers.delete(id);
      r();
    }, ms);
    timers.add(id);
  });
  const rotate = div('wg-rotate wg-big', '가로로 돌려 주세요');
  root.append(rotate);
  const onResize = () => rotate.classList.toggle('on', needsRotateHint(window.innerWidth, window.innerHeight));
  window.addEventListener('resize', onResize);
  onResize();

  return {
    /** dispose 뒤(불러오는 중에 떠난 경우)에는 화면에 붙이지 않은 요소를 돌려준다 */
    show(html) {
      if (disposed) return div('wg-layer wg-show', html);
      this.hide();
      shown = div('wg-layer wg-show', html);
      root.append(shown);
      return shown;
    },
    hide() {
      shown?.remove();
      shown = null;
    },
    toast(text, ms = 1500) {
      if (disposed) return;
      const t = showToast(root, text, ms, () => toasts.delete(t));
      toasts.add(t);
    },
    async countdown(n = 3) {
      if (disposed) return;
      const c = div('wg-count wg-big');
      root.append(c);
      toasts.add({ cancel: () => c.remove() });
      for (let i = n; i >= 1; i--) {
        c.textContent = String(i);
        await sleep(1000);
      }
      c.textContent = '시작!';
      await sleep(700);
      c.remove();
    },
    /** innerHTML이므로 코드에 적힌 고정 문자열만 넘긴다. 바뀌는 값은 돌려받은 요소에 textContent로 쓴다. */
    hud(html) {
      if (disposed) return div('wg-hud', html);
      hudEl ??= root.appendChild(div('wg-hud'));
      hudEl.innerHTML = html;
      return hudEl;
    },
    dispose() {
      disposed = true;
      window.removeEventListener('resize', onResize);
      for (const id of timers) clearTimeout(id);
      timers.clear();
      for (const t of toasts) t.cancel();
      toasts.clear();
      rotate.remove();
      shown?.remove();
      hudEl?.remove();
    },
  };
}
