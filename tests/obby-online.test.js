import { test, expect, vi } from 'vitest';
import {
  createObbyRace,
  courseBounds,
  clampPose,
  readFinishTime,
  raceRank,
  spawnShift,
} from '../src/games/obby/online.js';
import { COURSE } from '../src/games/obby/course.js';
import { OBBY } from '../src/games/obby/rules.js';

function fakeRoom(role) {
  const handlers = new Set();
  return {
    role,
    sent: [],
    send(msg) {
      this.sent.push(msg);
    },
    onMessage(fn) {
      handlers.add(fn);
      return () => handlers.delete(fn);
    },
    deliver(msg) {
      for (const fn of [...handlers]) fn(msg);
    },
    get listeners() {
      return handlers.size;
    },
    types() {
      return this.sent.map((m) => m.t).filter((t) => t !== 'pos');
    },
  };
}

function fakeUi() {
  return {
    screens: [],
    countdown: vi.fn(),
    hide: vi.fn(),
    get current() {
      return this.screens.at(-1);
    },
    show(html) {
      const nodes = new Map();
      let onClick = null;
      const box = {
        html,
        querySelector(sel) {
          if (!nodes.has(sel)) nodes.set(sel, { textContent: '' });
          return nodes.get(sel);
        },
        addEventListener(ev, fn) {
          onClick = fn;
        },
        press(act) {
          onClick({ target: { closest: () => ({ dataset: { act } }) } });
        },
        text(sel) {
          return nodes.get(sel)?.textContent;
        },
      };
      this.screens.push(box);
      return box;
    },
  };
}

function setup(role) {
  const room = fakeRoom(role);
  const ui = fakeUi();
  const ghost = { update: vi.fn() };
  const onRestart = vi.fn();
  const onExit = vi.fn();
  const sound = { play: vi.fn() };
  const race = createObbyRace(room, { ui, sound, ghost, course: COURSE, onRestart, onExit });
  return { room, ui, ghost, onRestart, onExit, race };
}

const me = { x: 1, y: 1, z: 2, ry: 0, anim: 'idle' };
const friendPos = (x = 0) => ({ t: 'pos', x, y: 1, z: 0, ry: 0, anim: 'walk' });
const run = (race, sec, step = 1 / 30) => {
  for (let t = 0; t < sec - 1e-9; t += step) race.update(step, me);
};

test('spawnShift: 방장은 왼쪽, 손님은 오른쪽에서 출발(겹치지 않게)', () => {
  expect(spawnShift('host')).toBeLessThan(0);
  expect(spawnShift('guest')).toBeGreaterThan(0);
  expect(spawnShift('host')).toBe(-spawnShift('guest'));
});

test('courseBounds: 모든 조각을 담고, 아래는 떨어짐 높이까지', () => {
  const b = courseBounds(COURSE);
  for (const p of COURSE) {
    for (const k of [0, 1, 2]) {
      const axis = 'xyz'[k];
      expect(p.pos[k] - p.half[k]).toBeGreaterThanOrEqual(b.min[axis]);
      expect(p.pos[k] + p.half[k]).toBeLessThanOrEqual(b.max[axis]);
    }
  }
  expect(b.min.y).toBeLessThanOrEqual(OBBY.fallY);
});

test('clampPose: 범위 밖 숫자는 코스 안으로, 숫자가 아니면 null, 방향은 -π~π', () => {
  const b = courseBounds(COURSE);
  const p = clampPose({ x: 1e9, y: -1e9, z: 1e9, ry: 7, anim: 'walk' }, b);
  expect(p).toEqual({ x: b.max.x, y: b.min.y, z: b.max.z, ry: expect.closeTo(7 - 2 * Math.PI, 9), anim: 'walk' });
  expect(clampPose({ x: 1, y: 2, z: -3, ry: 0.5, anim: 'idle' }, b)).toEqual({ x: 1, y: 2, z: -3, ry: 0.5, anim: 'idle' });
  expect(clampPose({ x: NaN, y: 0, z: 0, ry: 0 }, b)).toBe(null);
  expect(clampPose({ x: '1', y: 0, z: 0, ry: 0 }, b)).toBe(null);
  expect(clampPose(null, b)).toBe(null);
});

test('readFinishTime: 유한한 숫자만, 0~3600초로 자른다', () => {
  expect(readFinishTime({ t: 'finish', time: 42.5 })).toBe(42.5);
  expect(readFinishTime({ t: 'finish', time: -5 })).toBe(0);
  expect(readFinishTime({ t: 'finish', time: 1e9 })).toBe(3600);
  expect(readFinishTime({ t: 'finish', time: NaN })).toBe(null);
  expect(readFinishTime({ t: 'finish', time: '42' })).toBe(null);
  expect(readFinishTime({ t: 'finish' })).toBe(null);
});

test('raceRank: 더 빠르거나 같으면 1등, 친구 기록이 없으면 1등', () => {
  expect(raceRank(40, 41)).toBe(1);
  expect(raceRank(41, 40)).toBe(2);
  expect(raceRank(40, 40)).toBe(1);
  expect(raceRank(40, null)).toBe(1);
});

test('방장: 친구 위치가 처음 오면 start를 보내고 3초 카운트다운 뒤에 풀린다', () => {
  const { room, ui, ghost, onRestart, race } = setup('host');
  expect(ui.current.html).toContain('친구를 기다리는 중');
  expect(race.locked()).toBe(true);
  run(race, 1);
  expect(room.types()).toEqual([]);
  expect(room.sent.filter((m) => m.t === 'pos').length).toBeGreaterThan(5);
  expect(ghost.update).toHaveBeenLastCalledWith(expect.any(Number), null);

  room.deliver(friendPos(2));
  race.update(1 / 30, me);
  expect(room.types()).toEqual(['start']);
  expect(onRestart).toHaveBeenCalledTimes(1);
  expect(ui.countdown).toHaveBeenCalledWith(3);
  expect(ghost.update).toHaveBeenLastCalledWith(expect.any(Number), expect.objectContaining({ x: 2, anim: 'walk' }));
  run(race, 2.9);
  expect(race.locked()).toBe(true);
  run(race, 0.2);
  expect(race.locked()).toBe(false);
  // 친구 위치가 계속 와도 start는 한 번
  room.deliver(friendPos(3));
  run(race, 0.5);
  expect(room.types()).toEqual(['start']);
});

test('방장: 골인하면 finish를 보내고, 친구가 아직이면 기다렸다가 둘 다 들어오면 순위와 두 시간', () => {
  const { room, ui, onRestart, onExit, race } = setup('host');
  room.deliver(friendPos());
  run(race, 3.1);
  // 시간은 반올림하지 않고 보낸다: 양쪽이 같은 두 수를 비교해야 순위가 엇갈리지 않는다
  race.finish(41.234);
  expect(room.sent.at(-1)).toEqual({ t: 'finish', time: 41.234 });
  room.deliver(friendPos());
  expect(race.showResult()).toBe(false);
  expect(ui.current.html).toContain('친구가 골인하길 기다려요');
  room.deliver({ t: 'finish', time: 40 });
  expect(race.showResult()).toBe(true);
  const box = ui.current;
  expect(box.text('.wg-title')).toBe('2등');
  expect(box.text('.ob-time')).toBe('나 0:41.2');
  expect(box.text('.ob-record')).toBe('친구 0:40.0');
  expect(box.html).toContain('data-act="again"');

  box.press('again');
  expect(room.types()).toEqual(['start', 'finish', 'start']);
  expect(onRestart).toHaveBeenCalledTimes(2);
  expect(race.locked()).toBe(true);
  box.press('hub');
  expect(onExit).toHaveBeenCalledTimes(1);
});

test('손님: start를 받으면 시작, 카운트다운 중 start·출발 전 finish·이상한 시간은 무시', () => {
  const { room, ui, onRestart, race } = setup('guest');
  room.deliver({ t: 'finish', time: 10 });
  room.deliver({ t: 'start' });
  expect(onRestart).toHaveBeenCalledTimes(1);
  expect(ui.countdown).toHaveBeenCalledTimes(1);
  room.deliver({ t: 'start' });
  expect(onRestart).toHaveBeenCalledTimes(1);
  room.deliver(friendPos());
  run(race, 3.1);
  expect(race.locked()).toBe(false);
  room.deliver({ t: 'finish', time: 'fast' });
  room.deliver({ t: 'finish', time: Infinity });
  race.finish(50);
  room.deliver(friendPos());
  expect(race.showResult()).toBe(false);
  room.deliver({ t: 'finish', time: 55 });
  expect(race.showResult()).toBe(true);
  expect(ui.current.text('.wg-title')).toBe('1등!');
  expect(ui.current.text('.ob-record')).toBe('친구 0:55.0');
  // 손님은 다시 하기 버튼이 없고(방장이 시작), 눌러도 아무것도 보내지 않는다
  expect(ui.current.html).not.toContain('data-act="again"');
  ui.current.press('again');
  expect(room.types()).toEqual(['finish']);
});

test('친구를 기다리는 첫 화면에도 허브로 버튼이 있고 누르면 나간다', () => {
  const { ui, onExit, race } = setup('host');
  const wait = ui.current;
  expect(wait.html).toContain('친구를 기다리는 중');
  expect(wait.html).toContain('data-act="hub"');
  expect(race.locked()).toBe(true);
  wait.press('hub');
  expect(onExit).toHaveBeenCalledTimes(1);
});

test('친구 골인을 기다리는 화면에도 허브로 버튼이 있고 누르면 나간다', () => {
  const { room, ui, onExit, race } = setup('guest');
  room.deliver({ t: 'start' });
  room.deliver(friendPos());
  run(race, 3.1);
  race.finish(30);
  room.deliver(friendPos());
  expect(race.showResult()).toBe(false);
  const wait = ui.current;
  expect(wait.html).toContain('친구가 골인하길 기다려요');
  expect(wait.html).toContain('data-act="hub"');
  // 기다리는 동안 다시 불러도 화면을 새로 띄우지 않는다
  expect(race.showResult()).toBe(false);
  expect(ui.current).toBe(wait);
  wait.press('hub');
  expect(onExit).toHaveBeenCalledTimes(1);
});

test('친구 위치가 3초 넘게 끊기면 기다리지 않고 결과(친구 기록 없음), 나중에 finish가 오면 다시 그린다', () => {
  const { room, ui, race } = setup('guest');
  room.deliver({ t: 'start' });
  room.deliver(friendPos());
  run(race, 3.1);
  race.finish(30);
  run(race, 3.1);
  expect(race.showResult()).toBe(true);
  expect(ui.current.text('.wg-title')).toBe('1등!');
  expect(ui.current.text('.ob-record')).toBe('친구 기록 없음');
  room.deliver({ t: 'finish', time: 20 });
  expect(ui.current.text('.wg-title')).toBe('2등');
  expect(ui.current.text('.ob-record')).toBe('친구 0:20.0');
});

test('받은 위치는 코스 범위로 잘라서 유령에 넘기고, dispose는 구독을 끊는다', () => {
  const { room, ghost, race } = setup('guest');
  const b = courseBounds(COURSE);
  room.deliver({ t: 'pos', x: 1e6, y: 1, z: -1e6, ry: 0, anim: 'walk' });
  race.update(1 / 30, me);
  expect(ghost.update).toHaveBeenLastCalledWith(expect.any(Number), expect.objectContaining({ x: b.max.x, z: b.min.z }));
  // 진행(start·finish)과 위치(presence) 두 구독
  expect(room.listeners).toBe(2);
  race.dispose();
  expect(room.listeners).toBe(0);
});
