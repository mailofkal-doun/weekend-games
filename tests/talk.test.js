import { test, expect, vi, beforeAll, afterAll } from 'vitest';
import { PHRASES, EMOJIS, SAYINGS, SEND_GAP, SHOW_GAP, readSay, readWho, createTalk } from '../src/kit/net/talk.js';
import { playerOf } from '../src/kit/players.js';

// node에는 DOM이 없어 talk.js가 쓰는 만큼만 흉내 낸다
function fakeEl() {
  const cls = new Set();
  const el = {
    children: [],
    dataset: {},
    textContent: '',
    removed: false,
    listeners: {},
    get className() {
      return [...cls].join(' ');
    },
    set className(v) {
      cls.clear();
      for (const c of String(v).split(/\s+/).filter(Boolean)) cls.add(c);
    },
    classList: {
      add: (c) => cls.add(c),
      remove: (c) => cls.delete(c),
      toggle: (c, on = !cls.has(c)) => (on ? cls.add(c) : cls.delete(c)),
      contains: (c) => cls.has(c),
    },
    set innerHTML(html) {
      el.children = [...html.matchAll(/class="([^"]+)"/g)].map((m) => {
        const c = fakeEl();
        c.className = m[1];
        return c;
      });
    },
    append: (...n) => el.children.push(...n),
    replaceChildren: (...n) => {
      el.children = n;
    },
    remove: () => {
      el.removed = true;
    },
    addEventListener: (t, fn) => (el.listeners[t] ??= []).push(fn),
    removeEventListener: (t, fn) => {
      el.listeners[t] = (el.listeners[t] ?? []).filter((f) => f !== fn);
    },
    querySelector: (sel) => el.children.find((c) => c.classList.contains(sel.slice(1))) ?? null,
    closest: (sel) => (sel === '[data-i]' && 'i' in el.dataset ? el : null),
    text: () => (el.children.length ? el.children.map((c) => c.text()).join(' ') : el.textContent),
  };
  return el;
}

beforeAll(() => {
  globalThis.document = { createElement: fakeEl };
});
afterAll(() => {
  delete globalThis.document;
});

function fakeRoom() {
  const handlers = new Set();
  return {
    send: vi.fn(),
    onMessage(fn) {
      handlers.add(fn);
      return () => handlers.delete(fn);
    },
    get(msg) {
      for (const fn of [...handlers]) fn(msg);
    },
    handlers,
  };
}

function setup(me = playerOf(0, 0)) {
  const root = fakeEl();
  const room = fakeRoom();
  let t = 10000;
  const talk = createTalk(root, room, { me, now: () => t });
  const [wrap, bubble] = root.children;
  const [btn, panel] = wrap.children;
  const buttons = panel.children.flatMap((box) => box.children);
  const tap = (i) => panel.listeners.click[0]({ stopPropagation() {}, target: buttons[i] });
  return { root, room, talk, wrap, bubble, btn, panel, buttons, tap, wait: (ms) => (t += ms) };
}

test('정해진 문구 8개와 이모지 6개만 있다', () => {
  expect(PHRASES).toHaveLength(8);
  expect(EMOJIS).toHaveLength(6);
  expect(SAYINGS).toEqual([...PHRASES, ...EMOJIS]);
});

test('readSay: 목록 안의 번호만 글자로 바꾼다', () => {
  expect(readSay({ t: 'say', i: 0 })).toBe(PHRASES[0]);
  expect(readSay({ t: 'say', i: SAYINGS.length - 1 })).toBe(EMOJIS[EMOJIS.length - 1]);
  for (const i of [-1, SAYINGS.length, 1.5, '1', null, undefined, 'hi']) expect(readSay({ t: 'say', i })).toBe(null);
  expect(readSay(null)).toBe(null);
});

test('readWho: 동물·색 번호만 받는다', () => {
  expect(readWho({ t: 'who', a: 3, c: 2 })).toEqual(playerOf(3, 2));
  expect(readWho({ t: 'who', a: 99, c: 0 })).toBe(null);
  expect(readWho({ t: 'who', a: '나비', c: 0 })).toBe(null);
  expect(readWho(undefined)).toBe(null);
});

test('시작하면 내 별명 번호를 보내고, 친구 인사에는 한 번만 답한다', () => {
  const { room, talk } = setup(playerOf(2, 1));
  expect(room.send).toHaveBeenCalledWith({ t: 'who', a: 2, c: 1 });
  room.get({ t: 'who', a: 5, c: 3 });
  room.get({ t: 'who', a: 5, c: 3 });
  expect(talk.friend()).toEqual(playerOf(5, 3));
  expect(room.send).toHaveBeenCalledTimes(2);
  room.get({ t: 'who', a: 99, c: 99 });
  expect(talk.friend()).toEqual(playerOf(5, 3));
});

test('별명이 없으면 인사를 보내지 않는다', () => {
  const { room } = setup(null);
  room.get({ t: 'who', a: 1, c: 1 });
  expect(room.send).not.toHaveBeenCalled();
});

test(`보내기: 번호만 보내고 내 말풍선을 띄운다. ${SEND_GAP}ms 안에 또 누르면 무시`, () => {
  const { room, bubble, buttons, tap, wait } = setup();
  room.send.mockClear();
  expect(buttons).toHaveLength(SAYINGS.length);
  tap(2);
  expect(room.send).toHaveBeenCalledWith({ t: 'say', i: 2 });
  expect(bubble.classList.contains('off')).toBe(false);
  expect(bubble.classList.contains('mine')).toBe(true);
  expect(bubble.text()).toContain(PHRASES[2]);
  tap(3);
  expect(room.send).toHaveBeenCalledTimes(1);
  wait(SEND_GAP);
  tap(9);
  expect(room.send).toHaveBeenLastCalledWith({ t: 'say', i: 9 });
});

test(`받기: 친구 별명과 문구를 띄우고, 모르는 번호와 ${SHOW_GAP}ms 안의 연속 메시지는 무시`, () => {
  const { room, bubble, wait } = setup();
  room.get({ t: 'say', i: 99 });
  expect(bubble.classList.contains('off')).toBe(true);
  room.get({ t: 'say', i: 0 });
  expect(bubble.text()).toBe(`친구 ${PHRASES[0]}`);
  room.get({ t: 'who', a: 1, c: 4 });
  room.get({ t: 'say', i: 1 });
  expect(bubble.text()).toBe(`친구 ${PHRASES[0]}`);
  wait(SHOW_GAP);
  room.get({ t: 'say', i: 1 });
  const f = playerOf(1, 4);
  expect(bubble.text()).toBe(`${f.emoji} ${f.name} ${PHRASES[1]}`);
  expect(bubble.classList.contains('mine')).toBe(false);
});

test('dispose: 화면에서 지우고 더 듣지 않는다', () => {
  const { room, wrap, bubble, talk } = setup();
  expect(room.handlers.size).toBe(1);
  talk.dispose();
  expect(wrap.removed && bubble.removed).toBe(true);
  expect(room.handlers.size).toBe(0);
});
