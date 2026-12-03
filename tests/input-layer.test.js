import { test, expect } from 'vitest';
import { createTouchLayer } from '../src/kit/input/layer.js';

function fakeEnv() {
  const doc = new EventTarget();
  doc.visibilityState = 'visible';
  doc.createElement = () => {
    const el = new EventTarget();
    el.style = {};
    el.removed = false;
    el.remove = () => { el.removed = true; };
    return el;
  };
  const win = new EventTarget();
  const parent = { children: [], append(el) { this.children.push(el); } };
  return { doc, win, parent };
}

const ptr = (type, pointerId) => Object.assign(new Event(type), { pointerId });

function setup() {
  const env = fakeEnv();
  const layer = createTouchLayer(env.parent, { doc: env.doc, win: env.win });
  const cancelled = [];
  layer.el.addEventListener('pointercancel', (e) => cancelled.push(e.pointerId));
  return { ...env, layer, cancelled };
}

test('길게 눌러도 메뉴가 뜨지 않고 글자 선택·스크롤이 막힌다', () => {
  const { layer, parent } = setup();
  expect(parent.children).toContain(layer.el);
  const ev = new Event('contextmenu', { cancelable: true });
  layer.el.dispatchEvent(ev);
  expect(ev.defaultPrevented).toBe(true);
  expect(layer.el.style.cssText).toMatch(/touch-action:\s*none/);
  expect(layer.el.style.cssText).toMatch(/user-select:\s*none/);
});

test('화면이 가려지면 잡고 있던 손가락을 모두 놓는다', () => {
  const { layer, doc, cancelled } = setup();
  layer.el.dispatchEvent(ptr('pointerdown', 1));
  layer.el.dispatchEvent(ptr('pointerdown', 2));
  layer.el.dispatchEvent(ptr('pointerup', 2));
  doc.visibilityState = 'hidden';
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(cancelled).toEqual([1]);
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(cancelled).toEqual([1]);
});

test('창이 포커스를 잃어도 놓는다, 보이는 상태 변화는 무시', () => {
  const { layer, doc, win, cancelled } = setup();
  layer.el.dispatchEvent(ptr('pointerdown', 7));
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(cancelled).toEqual([]);
  win.dispatchEvent(new Event('blur'));
  expect(cancelled).toEqual([7]);
});

test('dispose: 층을 지우고 더는 반응하지 않는다', () => {
  const { layer, doc, cancelled } = setup();
  layer.el.dispatchEvent(ptr('pointerdown', 3));
  layer.dispose();
  expect(layer.el.removed).toBe(true);
  doc.visibilityState = 'hidden';
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(cancelled).toEqual([]);
  const ev = new Event('contextmenu', { cancelable: true });
  layer.el.dispatchEvent(ev);
  expect(ev.defaultPrevented).toBe(false);
});
