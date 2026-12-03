import { test, expect } from 'vitest';
import { createPresence, sendDue, lerpPose, readPose, round2 } from '../src/kit/net/presence.js';

function fakeRoom() {
  const handlers = new Set();
  return {
    sent: [],
    send(msg) {
      this.sent.push(msg);
    },
    onMessage(fn) {
      handlers.add(fn);
      return () => handlers.delete(fn);
    },
    deliver(msg) {
      for (const fn of handlers) fn(msg);
    },
    get listeners() {
      return handlers.size;
    },
  };
}

const pose = (x, extra) => ({ x, y: 1, z: 2 * x, ry: 0, anim: 'walk', ...extra });

test('sendDue: 처음은 바로, 그다음은 1/hz초가 지나야', () => {
  expect(sendDue(null, 0, 15)).toBe(true);
  expect(sendDue(0, 50, 15)).toBe(false);
  expect(sendDue(0, 67, 15)).toBe(true);
  expect(sendDue(1000, 1099, 10)).toBe(false);
  expect(sendDue(1000, 1100, 10)).toBe(true);
});

test('sendSelf: 60fps로 불러도 1초에 hz번을 넘지 않고, 숫자는 소수 둘째 자리까지', () => {
  const room = fakeRoom();
  const p = createPresence(room, { hz: 15 });
  for (let i = 0; i < 60; i++) {
    p.sendSelf({ x: 1.23456, y: -0.016, z: 3.14159, ry: 2.71828, anim: 'idle' });
    p.update(1 / 60);
  }
  expect(room.sent.length).toBeLessThanOrEqual(15);
  expect(room.sent.length).toBeGreaterThanOrEqual(12);
  expect(room.sent[0]).toEqual({ t: 'pos', x: 1.23, y: -0.02, z: 3.14, ry: 2.72, anim: 'idle' });
  expect(round2(0.125)).toBe(0.13);

  // 1ms마다 불러도 1초에 15번
  const room2 = fakeRoom();
  const q = createPresence(room2, { hz: 15 });
  for (let i = 0; i < 1000; i++) {
    q.sendSelf(pose(0));
    q.update(0.001);
  }
  expect(room2.sent.length).toBe(15);
});

test('others: 받은 자세 쪽으로 100ms에 걸쳐 옮겨 가고, 처음 받은 자세는 바로 보인다', () => {
  const room = fakeRoom();
  const p = createPresence(room);
  expect(p.others()).toBe(null);
  room.deliver({ t: 'pos', ...pose(0) });
  expect(p.others()).toEqual(pose(0));
  p.update(0.05);
  room.deliver({ t: 'pos', ...pose(10, { anim: 'sprint' }) });
  expect(p.others().x).toBeCloseTo(0, 6);
  expect(p.others().anim).toBe('sprint');
  p.update(0.05);
  expect(p.others().x).toBeCloseTo(5, 6);
  expect(p.others().z).toBeCloseTo(10, 6);
  p.update(0.05);
  expect(p.others().x).toBeCloseTo(10, 6);
  p.update(0.5);
  expect(p.others().x).toBeCloseTo(10, 6);
});

test('others: 도중에 새 자세가 오면 지금 보이는 자리에서 이어서 옮긴다(튀지 않음)', () => {
  const room = fakeRoom();
  const p = createPresence(room);
  room.deliver({ t: 'pos', ...pose(0) });
  room.deliver({ t: 'pos', ...pose(10) });
  p.update(0.05);
  expect(p.others().x).toBeCloseTo(5, 6);
  room.deliver({ t: 'pos', ...pose(20) });
  expect(p.others().x).toBeCloseTo(5, 6);
  p.update(0.05);
  expect(p.others().x).toBeCloseTo(12.5, 6);
});

test('lerpPose: 방향은 짧은 쪽으로 돈다', () => {
  const a = { x: 0, y: 0, z: 0, ry: 3, anim: 'idle' };
  const b = { x: 0, y: 0, z: 0, ry: -3, anim: 'walk' };
  const mid = lerpPose(a, b, 0.5);
  expect(Math.abs(Math.atan2(Math.sin(mid.ry), Math.cos(mid.ry)))).toBeCloseTo(Math.PI, 6);
  expect(mid.anim).toBe('walk');
});

test('others: 3초 넘게 pos가 없으면 null, 다시 오면 그 자리에 바로 보인다', () => {
  const room = fakeRoom();
  const p = createPresence(room);
  room.deliver({ t: 'pos', ...pose(1) });
  p.update(2.9);
  expect(p.others()).not.toBe(null);
  p.update(0.2);
  expect(p.others()).toBe(null);
  room.deliver({ t: 'pos', ...pose(30) });
  expect(p.others().x).toBe(30);
});

test('readPose: 숫자가 아니거나 유한하지 않으면 버리고, 동작 이름은 짧은 문자열만', () => {
  expect(readPose({ t: 'pos', ...pose(1) })).toEqual(pose(1));
  expect(readPose({ t: 'pos', ...pose(1), x: NaN })).toBe(null);
  expect(readPose({ t: 'pos', ...pose(1), y: Infinity })).toBe(null);
  expect(readPose({ t: 'pos', ...pose(1), z: '3' })).toBe(null);
  expect(readPose({ t: 'pos', ...pose(1), ry: null })).toBe(null);
  expect(readPose({ t: 'pos', x: 1, y: 1, z: 1 })).toBe(null);
  expect(readPose({ t: 'pos', ...pose(1), anim: { a: 1 } }).anim).toBe('');
  expect(readPose({ t: 'pos', ...pose(1), anim: 'x'.repeat(40) }).anim).toBe('');

  const room = fakeRoom();
  const p = createPresence(room);
  room.deliver({ t: 'pos', ...pose(1), x: 'boom' });
  room.deliver({ t: 'finish', time: 3 });
  expect(p.others()).toBe(null);
});

test('dispose: 방 메시지 구독을 끊는다', () => {
  const room = fakeRoom();
  const p = createPresence(room);
  expect(room.listeners).toBe(1);
  p.dispose();
  expect(room.listeners).toBe(0);
  room.deliver({ t: 'pos', ...pose(1) });
  expect(p.others()).toBe(null);
});
