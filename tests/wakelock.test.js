import { test, expect, vi } from 'vitest';
import { keepScreenOn } from '../src/kit/wakelock.js';

const flush = () => new Promise((r) => setTimeout(r, 0));

function fakeEnv({ supported = true, fail = false } = {}) {
  const locks = [];
  const listeners = new Set();
  const doc = {
    visibilityState: 'visible',
    addEventListener: (n, fn) => n === 'visibilitychange' && listeners.add(fn),
    removeEventListener: (n, fn) => n === 'visibilitychange' && listeners.delete(fn),
    show(state) {
      this.visibilityState = state;
      for (const fn of [...listeners]) fn();
    },
    listeners,
  };
  const request = vi.fn(async (type) => {
    if (fail) throw new Error('NotAllowedError');
    const lock = { type, released: false, release: vi.fn(async () => { lock.released = true; }) };
    locks.push(lock);
    return lock;
  });
  const nav = supported ? { wakeLock: { request } } : {};
  return { nav, doc, request, locks };
}

test('wakelock: 보이는 동안 화면 잠금 방지를 한 번 걸고, 풀면 놓는다', async () => {
  const { nav, doc, request, locks } = fakeEnv();
  const release = keepScreenOn({ nav, doc });
  await flush();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith('screen');
  release();
  expect(locks[0].release).toHaveBeenCalledTimes(1);
  expect(doc.listeners.size).toBe(0);
});

test('wakelock: 앱이 가려졌다 돌아오면 브라우저가 푼 잠금을 다시 건다', async () => {
  const { nav, doc, request, locks } = fakeEnv();
  const release = keepScreenOn({ nav, doc });
  await flush();
  locks[0].released = true;
  doc.show('hidden');
  doc.show('visible');
  await flush();
  expect(request).toHaveBeenCalledTimes(2);
  release();
  expect(locks[1].release).toHaveBeenCalledTimes(1);
});

test('wakelock: 지원하지 않거나 거절돼도 오류 없이 넘어간다', async () => {
  const none = fakeEnv({ supported: false });
  const r1 = keepScreenOn({ nav: none.nav, doc: none.doc });
  await flush();
  expect(() => r1()).not.toThrow();

  const denied = fakeEnv({ fail: true });
  const r2 = keepScreenOn({ nav: denied.nav, doc: denied.doc });
  await flush();
  expect(denied.request).toHaveBeenCalledTimes(1);
  expect(() => r2()).not.toThrow();

  expect(() => keepScreenOn({ nav: undefined, doc: undefined })()).not.toThrow();
});

test('wakelock: 잠금이 걸리기 전에 풀면 늦게 온 잠금도 바로 놓는다', async () => {
  const { nav, doc, locks } = fakeEnv();
  const release = keepScreenOn({ nav, doc });
  release();
  await flush();
  expect(locks).toHaveLength(1);
  expect(locks[0].release).toHaveBeenCalledTimes(1);
});
