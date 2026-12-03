import { test, expect, vi, afterEach } from 'vitest';
import { createSound, wireUnlock } from '../src/kit/sound.js';

test('AudioContext가 없는 node 환경에서도 예외 없음', async () => {
  const snd = createSound();
  expect(() => snd.play('없는소리')).not.toThrow();
  expect(() => snd.unlock()).not.toThrow();
  await expect(snd.load('a', 'x.ogg')).resolves.toBeUndefined();
  expect(snd.muted).toBe(false);
});

const origAC = globalThis.AudioContext;
afterEach(() => {
  if (origAC === undefined) delete globalThis.AudioContext;
  else globalThis.AudioContext = origAC;
});

function fakeAC(flip) {
  const resume = vi.fn(function () {
    if (flip) this.state = 'running';
    return Promise.resolve();
  });
  globalThis.AudioContext = class {
    state = 'suspended';
    resume = resume;
  };
  return resume;
}

test('wireUnlock: running이면 다시 깨우지 않고, 다시 suspended가 되면 다음 터치에서 다시 깨운다', () => {
  const resume = fakeAC(true);
  const snd = createSound();
  const target = new EventTarget();
  wireUnlock(snd, target);
  expect(snd.state).toBe('none');
  target.dispatchEvent(new Event('pointerup'));
  expect(snd.state).toBe('running');
  expect(resume).toHaveBeenCalledTimes(1);
  target.dispatchEvent(new Event('pointerup'));
  target.dispatchEvent(new Event('touchend'));
  expect(resume).toHaveBeenCalledTimes(1);

  // 전화·다른 앱에 다녀오면 브라우저가 다시 멈춘다
  const ctx = resume.mock.contexts[0];
  ctx.state = 'suspended';
  target.dispatchEvent(new Event('pointerup'));
  expect(resume).toHaveBeenCalledTimes(2);
  expect(snd.state).toBe('running');
});

test('wireUnlock: 아직 suspended면 리스너가 남아 다시 시도한다', () => {
  const resume = fakeAC(false);
  const snd = createSound();
  const target = new EventTarget();
  wireUnlock(snd, target);
  target.dispatchEvent(new Event('touchend'));
  target.dispatchEvent(new Event('keydown'));
  expect(snd.state).toBe('suspended');
  expect(resume).toHaveBeenCalledTimes(2);
});
