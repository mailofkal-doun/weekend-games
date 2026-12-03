import { test, expect, vi, afterEach } from 'vitest';
import { needsRotateHint } from '../src/kit/ui.js';
import { BASE } from '../src/config.js';
import { assetUrl } from '../src/kit/assets.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('세로 화면이면 회전 안내', () => {
  expect(needsRotateHint(412, 915)).toBe(true);
  expect(needsRotateHint(915, 412)).toBe(false);
  expect(needsRotateHint(500, 500)).toBe(false);
});
test('assetUrl은 슬래시를 겹치지 않는다', () => {
  expect(assetUrl('models/a.glb')).toBe(`${BASE}assets/models/a.glb`);
  expect(assetUrl('/models/a.glb')).toBe(`${BASE}assets/models/a.glb`);
});

test('dispose: 남은 토스트를 지우고 타이머도 정리한다, hud는 요소를 돌려준다', async () => {
  vi.useFakeTimers();
  const made = [];
  vi.stubGlobal('document', {
    createElement() {
      const el = {
        className: '', style: {}, textContent: '', innerHTML: '', removed: false,
        classList: { toggle() {} },
        remove() { this.removed = true; },
      };
      made.push(el);
      return el;
    },
  });
  vi.stubGlobal('window', { innerWidth: 915, innerHeight: 412, addEventListener() {}, removeEventListener() {} });
  const { createUi } = await import('../src/kit/ui.js');
  const root = { append() {}, appendChild(el) { return el; } };
  const ui = createUi(root);
  ui.toast('안녕', 1500);
  const hud = ui.hud('<b></b>');
  expect(hud).toBeDefined();
  expect(hud.innerHTML).toBe('<b></b>');
  ui.dispose();
  expect(made.every((el) => el.removed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

function fakeDom() {
  const made = [];
  vi.stubGlobal('document', {
    createElement() {
      const el = {
        className: '', style: {}, textContent: '', innerHTML: '', removed: false,
        classList: { toggle() {} },
        remove() { this.removed = true; },
      };
      made.push(el);
      return el;
    },
  });
  vi.stubGlobal('window', { innerWidth: 915, innerHeight: 412, addEventListener() {}, removeEventListener() {} });
  const attached = [];
  const root = { append(...els) { attached.push(...els); }, appendChild(el) { attached.push(el); return el; } };
  return { made, attached, root };
}

test('dispose 뒤 show()와 hud()는 #ui에 붙이지 않은 요소를 돌려준다(불러오는 중 떠난 경우)', async () => {
  const { attached, root } = fakeDom();
  const { createUi } = await import('../src/kit/ui.js');
  const ui = createUi(root);
  ui.dispose();
  const before = attached.length;
  const box = ui.show('<p></p>');
  const hud = ui.hud('<b></b>');
  expect(box).toBeDefined();
  expect(hud.innerHTML).toBe('<b></b>');
  expect(attached.length).toBe(before);
  expect(() => ui.hide()).not.toThrow();
});
