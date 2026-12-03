import { test, expect } from 'vitest';
import { formatTime, recordResult, createHud } from '../src/games/obby/hud.js';

test('formatTime: 분:초.10분의1초, 0.1초 아래는 버린다', () => {
  expect(formatTime(0)).toBe('0:00.0');
  expect(formatTime(42.34)).toBe('0:42.3');
  expect(formatTime(59.99)).toBe('0:59.9');
  expect(formatTime(65.25)).toBe('1:05.2');
  expect(formatTime(600)).toBe('10:00.0');
  expect(formatTime(-1)).toBe('0:00.0');
  expect(formatTime(NaN)).toBe('0:00.0');
});

test('recordResult: 처음 골인과 더 빠른 기록은 신기록, 느리면 아님', () => {
  const saved = [];
  const save = (v) => {
    saved.push(v);
    return true;
  };
  expect(recordResult(61.27, null, save)).toEqual({ shown: 61.2, record: true, best: 61.2 });
  expect(recordResult(70, 61.2, () => false)).toEqual({ shown: 70, record: false, best: 61.2 });
  expect(recordResult(55.55, 61.2, save)).toEqual({ shown: 55.5, record: true, best: 55.5 });
  expect(saved).toEqual([61.2, 55.5]);
});

test('recordResult: 저장이 실패하거나 예외가 나도 멈추지 않고 신기록은 보여 준다', () => {
  expect(recordResult(50, 60, () => false)).toEqual({ shown: 50, record: true, best: 50 });
  expect(recordResult(50, 60, () => {
    throw new Error('quota');
  })).toEqual({ shown: 50, record: true, best: 50 });
});

test('createHud.hideBanner: 가운데 배너를 숨긴다(각자 폰 결과·기다림 화면 뒤에 남지 않게)', () => {
  const classes = () => {
    const s = new Set();
    return { add: (c) => s.add(c), remove: (c) => s.delete(c), has: (c) => s.has(c) };
  };
  const nodes = {};
  const el = {
    classList: classes(),
    querySelector: (sel) => (nodes[sel] ??= { classList: classes(), style: {}, textContent: '', offsetWidth: 0 }),
    replaceChildren() {},
  };
  const hud = createHud({ hud: () => el }, { sound: {}, best: null, save() {} });
  hud.banner('골인!');
  expect(nodes['.ob-center'].classList.has('off')).toBe(false);
  hud.hideBanner();
  expect(nodes['.ob-center'].classList.has('off')).toBe(true);
});
