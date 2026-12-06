import { test, expect, vi } from 'vitest';
import {
  CUP_RULES, CUP_CLOCKS, createCup, slotOf, isBye, matchPlayers, playableMatches, setWinner, undoLast,
  champion, roundName, saveCup, loadCup, clearCup, cupSideOf, cupPlayers,
} from '../src/games/chess/cup.js';
import { showCup } from '../src/games/chess/cup-ui.js';
import { playerOf, playerById } from '../src/kit/players.js';

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function fakeStorage(init = {}) {
  const data = { ...init };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}
const throwing = () => {
  const boom = () => {
    throw new Error('boom');
  };
  return { getItem: boom, setItem: boom, removeItem: boom };
};

const KEY = 'wg:chess:cup';
const PKEY = 'wg:players';
/** 별명 번호 8개("동물.색") */
const I = [[0, 0], [6, 4], [1, 2], [4, 3], [2, 5], [5, 1], [3, 0], [7, 2]].map(([a, c]) => playerOf(a, c).id);
/** 이 별명들이 허브에 있는 폰 */
const withPlayers = (ids, init = {}) => fakeStorage({ [PKEY]: JSON.stringify({ v: 1, list: ids, me: ids[0] ?? null }), ...init });
/** 읽기는 되고 쓰기만 안 되는 폰 */
function readOnly(ids) {
  const s = withPlayers(ids);
  return {
    ...s,
    setItem: () => {
      throw new Error('full');
    },
  };
}
const newCup = (seed = 1, ids = I) => createCup({ rules: 'standard', clock: 5, ids, rng: seeded(seed) });
/** rng가 항상 0이면 Fisher-Yates로 섞은 순서는 한 칸씩 당긴 [1, 2, …, n-1, 0]이다 */
const zero = (n) => createCup({ rules: 'easy', clock: 0, ids: I.slice(0, n), rng: () => 0 });
/** 모든 경기에서 첫 번째 선수가 이긴 대진표 */
function played(cup) {
  while (playableMatches(cup).length) cup = setWinner(cup, playableMatches(cup)[0], 0);
  return cup;
}

test('규칙·시간 목록', () => {
  expect(Object.keys(CUP_RULES)).toEqual(['standard', 'easy', 'item']);
  expect(CUP_CLOCKS).toEqual([0, 3, 5, 10]);
});

test('createCup: 같은 rng면 같은 대진, 8명은 빈자리 없이 8강', () => {
  const a = newCup(7);
  expect(a.slots).toEqual(newCup(7).slots);
  expect([...a.slots].sort()).toEqual([...I].sort());
  expect(a).toMatchObject({ v: 2, rules: 'standard', clock: 5, size: 8, log: [] });
  expect(a.results).toEqual(new Array(7).fill(null));
  expect(zero(8).slots).toEqual([1, 2, 3, 4, 5, 6, 7, 0].map((i) => I[i]));
  // rng가 1 가까이여도 범위를 넘지 않는다
  const hi = createCup({ rules: 'easy', clock: 0, ids: I, rng: () => 0.999999 });
  expect([...hi.slots].sort()).toEqual([...I].sort());
});

test('createCup: 4명 이하는 4강, 5~7명은 8강. 빈자리(부전승)끼리는 붙지 않는다', () => {
  expect(zero(2)).toMatchObject({ size: 4, slots: [I[1], null, I[0], null] });
  expect(zero(3)).toMatchObject({ size: 4, slots: [I[1], null, I[2], I[0]] });
  expect(zero(4)).toMatchObject({ size: 4, slots: [I[1], I[2], I[3], I[0]] });
  expect(zero(4).results).toEqual([null, null, null]);
  expect(zero(5)).toMatchObject({ size: 8, slots: [I[1], null, I[2], null, I[3], null, I[4], I[0]] });
  expect(zero(6)).toMatchObject({ size: 8, slots: [I[1], null, I[2], I[3], I[4], null, I[5], I[0]] });
  expect(zero(7)).toMatchObject({ size: 8, slots: [I[1], null, I[2], I[3], I[4], I[5], I[6], I[0]] });
  for (let n = 2; n <= 8; n++) {
    for (let seed = 1; seed <= 20; seed++) {
      const c = newCup(seed, I.slice(0, n));
      for (let m = 0; m < c.size / 2; m++) expect(c.slots[2 * m] !== null || c.slots[2 * m + 1] !== null).toBe(true);
      expect(c.slots.filter((s) => s !== null).sort()).toEqual(I.slice(0, n).sort());
    }
  }
});

test('createCup: 사람 수·별명·규칙·시간이 틀리면 오류', () => {
  const make = (patch) => () => createCup({ rules: 'standard', clock: 0, ids: I.slice(0, 4), ...patch });
  expect(make({})).not.toThrow();
  expect(make({ ids: I.slice(0, 1) })).toThrow();
  expect(make({ ids: [...I, playerOf(8, 0).id] })).toThrow();
  expect(make({ ids: [I[0], I[0], I[1]] })).toThrow();
  expect(make({ ids: [I[0], '9.9'] })).toThrow();
  expect(make({ ids: [I[0], '01.0'] })).toThrow();
  expect(make({ ids: [I[0], 7] })).toThrow();
  expect(make({ ids: 'x' })).toThrow();
  expect(make({ rules: 'x' })).toThrow();
  expect(make({ clock: 4 })).toThrow();
});

test('부전승: 상대 없는 경기는 두지 않고 바로 올라간다', () => {
  const c = zero(5); // [I1,-] [I2,-] [I3,-] [I4,I0]
  expect(isBye(c, 0)).toBe(true);
  expect(isBye(c, 3)).toBe(false);
  expect(isBye(c, 4)).toBe(false);
  expect(slotOf(c, 0, 0)).toBe(I[1]);
  expect(slotOf(c, 0, 1)).toBe(null);
  expect(matchPlayers(c, 0)).toBe(null);
  expect(matchPlayers(c, 3)).toEqual([I[4], I[0]]);
  expect(matchPlayers(c, 4)).toEqual([I[1], I[2]]);
  expect(slotOf(c, 5, 0)).toBe(I[3]);
  expect(slotOf(c, 5, 1)).toBe(null);
  expect(matchPlayers(c, 5)).toBe(null);
  expect(playableMatches(c)).toEqual([3, 4]);
  expect(() => setWinner(c, 0, 0)).toThrow();
  const c2 = setWinner(c, 3, 1);
  expect(matchPlayers(c2, 5)).toEqual([I[3], I[0]]);
  expect(playableMatches(c2)).toEqual([4, 5]);
  const done = played(c);
  expect(done.log).toEqual([3, 4, 5, 6]);
  expect(champion(done)).toBe(I[1]);
  // 2명이면 바로 결승
  const two = zero(2);
  expect(playableMatches(two)).toEqual([2]);
  expect(matchPlayers(two, 2)).toEqual([I[1], I[0]]);
  expect(champion(two)).toBe(null);
  expect(champion(setWinner(two, 2, 1))).toBe(I[0]);
});

test('matchPlayers: 첫 판은 자리 순서대로, 이후는 앞 경기 승자', () => {
  let c = newCup();
  const o = c.slots;
  expect(matchPlayers(c, 0)).toEqual([o[0], o[1]]);
  expect(matchPlayers(c, 3)).toEqual([o[6], o[7]]);
  expect(matchPlayers(c, 4)).toBe(null);
  expect(matchPlayers(c, 6)).toBe(null);
  expect(matchPlayers(c, 7)).toBe(null);
  expect(matchPlayers(c, -1)).toBe(null);
  c = setWinner(c, 0, 1);
  expect(matchPlayers(c, 4)).toBe(null);
  c = setWinner(c, 1, 0);
  expect(matchPlayers(c, 4)).toEqual([o[1], o[2]]);
  c = setWinner(c, 2, 0);
  c = setWinner(c, 3, 1);
  expect(matchPlayers(c, 5)).toEqual([o[4], o[7]]);
  c = setWinner(c, 4, 0);
  c = setWinner(c, 5, 1);
  expect(matchPlayers(c, 6)).toEqual([o[1], o[7]]);
});

test('roundName: 대진표 크기에 따라 8강·4강·결승', () => {
  const c8 = newCup();
  expect([0, 1, 2, 3, 4, 5, 6].map((m) => roundName(c8, m))).toEqual(['8강', '8강', '8강', '8강', '4강', '4강', '결승']);
  const c4 = zero(4);
  expect([0, 1, 2].map((m) => roundName(c4, m))).toEqual(['4강', '4강', '결승']);
});

test('setWinner: 우승까지 진행, 원본은 바뀌지 않는다', () => {
  const c0 = newCup();
  expect(playableMatches(c0)).toEqual([0, 1, 2, 3]);
  expect(champion(c0)).toBe(null);
  const c1 = setWinner(c0, 2, 1);
  expect(c0.results[2]).toBe(null);
  expect(c0.log).toEqual([]);
  expect(c1.results[2]).toBe(1);
  expect(c1.log).toEqual([2]);
  expect(playableMatches(c1)).toEqual([0, 1, 3]);
  const done = played(c0);
  expect(done.log).toHaveLength(7);
  expect(playableMatches(done)).toEqual([]);
  expect(champion(done)).toBe(done.slots[0]);
  const four = played(zero(4));
  expect(four.log).toEqual([0, 1, 2]);
  expect(champion(four)).toBe(I[1]);
});

test('setWinner: 선수 미정·이미 끝난 경기·범위 밖·잘못된 편은 오류', () => {
  const c = newCup();
  expect(() => setWinner(c, 4, 0)).toThrow();
  expect(() => setWinner(c, 6, 0)).toThrow();
  expect(() => setWinner(c, 7, 0)).toThrow();
  expect(() => setWinner(c, -1, 0)).toThrow();
  expect(() => setWinner(c, 0.5, 0)).toThrow();
  expect(() => setWinner(c, 0, 2)).toThrow();
  expect(() => setWinner(c, 0, '0')).toThrow();
  expect(() => setWinner(c, 0, null)).toThrow();
  const c1 = setWinner(c, 0, 0);
  expect(() => setWinner(c1, 0, 1)).toThrow();
  expect(() => setWinner(zero(4), 3, 0)).toThrow();
});

test('undoLast: 반대 순서로 되돌리고 뒤 경기가 어긋나지 않는다', () => {
  expect(undoLast(newCup()).log).toEqual([]);
  let c = newCup();
  c = setWinner(c, 0, 0);
  c = setWinner(c, 1, 1);
  c = setWinner(c, 4, 0);
  c = undoLast(c);
  expect(c.log).toEqual([0, 1]);
  expect(c.results[4]).toBe(null);
  expect(playableMatches(c)).toEqual([2, 3, 4]);
  c = undoLast(c);
  expect(c.results[1]).toBe(null);
  expect(matchPlayers(c, 4)).toBe(null);
  expect(playableMatches(c)).toEqual([1, 2, 3]);
  // 끝까지 간 뒤 하나씩 되돌리면 항상 저장·불러오기를 통과하는 상태다
  for (const start of [newCup(3), zero(5), zero(3)]) {
    let d = played(start);
    const store = fakeStorage();
    while (d.log.length) {
      d = undoLast(d);
      saveCup(d, store);
      expect(loadCup(store)).toEqual(d);
    }
    expect(d).toEqual(start);
  }
});

test('저장·불러오기 왕복, clearCup', () => {
  const store = fakeStorage();
  const c = setWinner(setWinner(newCup(5), 0, 1), 3, 0);
  expect(saveCup(c, store)).toBe(true);
  expect(Object.keys(store.data)).toEqual([KEY]);
  expect(loadCup(store)).toEqual(c);
  expect(loadCup(fakeStorage(), null)).toBe(null);
  clearCup(store);
  expect(loadCup(store)).toBe(null);
  for (const full of [played(newCup()), played(zero(5)), zero(2), played(zero(2))]) {
    saveCup(full, store);
    expect(loadCup(store)).toEqual(full);
  }
});

test('loadCup: 이상한 값은 모두 null', () => {
  const good = setWinner(setWinner(setWinner(newCup(), 0, 0), 1, 0), 4, 1);
  const put = (v) => fakeStorage({ [KEY]: typeof v === 'string' ? v : JSON.stringify(v) });
  const bad = (patch, base = good) => expect(loadCup(put({ ...base, ...patch }))).toBe(null);
  expect(loadCup(put(good))).toEqual(good);
  expect(loadCup(fakeStorage())).toBe(null);
  expect(loadCup(put('{not json'))).toBe(null);
  expect(loadCup(put('null'))).toBe(null);
  expect(loadCup(put('[]'))).toBe(null);
  expect(loadCup(put('7'))).toBe(null);
  // 예전(0.1.2) 동물 대진표
  expect(loadCup(put({ v: 1, rules: 'standard', clock: 5, order: [0, 1, 2, 3, 4, 5, 6, 7], results: new Array(7).fill(null), log: [] }))).toBe(null);
  bad({ v: 1 });
  bad({ v: undefined });
  bad({ rules: 'hard' });
  bad({ rules: '__proto__' });
  bad({ rules: undefined });
  bad({ clock: 7 });
  bad({ clock: '5' });
  bad({ size: 4 });
  bad({ size: 6 });
  bad({ size: '8' });
  bad({ slots: [...good.slots.slice(0, 7), good.slots[0]] });
  bad({ slots: good.slots.slice(0, 7) });
  bad({ slots: [...good.slots.slice(0, 7), '9.9'] });
  bad({ slots: [...good.slots.slice(0, 7), '01.0'] });
  bad({ slots: [...good.slots.slice(0, 7), 7] });
  bad({ results: good.results.slice(0, 6) });
  bad({ results: [...good.results, null] });
  bad({ results: [0, 0, null, null, 2, null, null] });
  bad({ results: [0, 0, null, null, 'a', null, null] });
  // 결승이 끝났는데 4강이 비어 있음
  bad({ results: [0, 0, 0, 0, null, null, 0], log: [0, 1, 2, 3, 6] });
  bad({ results: [null, 0, null, null, 1, null, null], log: [1, 4] });
  // 기록과 결과가 안 맞음
  bad({ log: [0, 1] });
  bad({ log: [0, 1, 4, 4] });
  bad({ log: [0, 1, 3] });
  bad({ log: [0, 1, 9] });
  bad({ log: [4, 0, 1] });
  bad({ log: 'x' });
  // 부전승
  const five = zero(5);
  expect(loadCup(put(five))).toEqual(five);
  bad({ results: [0, null, null, null, null, null, null], log: [0] }, five);
  bad({ slots: [null, null, I[2], null, I[3], null, I[4], I[0]] }, five);
  // 4명이 8강에, 5명이 4강에 있으면 안 된다
  bad({ slots: [I[0], null, I[1], null, I[2], null, I[3], null] }, five);
  const four = zero(4);
  expect(loadCup(put(four))).toEqual(four);
  bad({ size: 8 }, four);
  bad({ results: new Array(7).fill(null) }, four);
  bad({ slots: [I[0], I[1], null, null] }, four);
  // 빈자리가 흰색 쪽에 있어도 경기마다 한 명씩이면 괜찮다
  const flip = { ...zero(2), slots: [I[1], null, null, I[0]] };
  expect(loadCup(put(flip))).toEqual(flip);
});

test('cupSideOf: 흰색이 첫 자리. 비기면 남은 말 점수가 높은 쪽, 점수도 같으면 null', () => {
  expect(cupSideOf({ winner: 'w', reason: 'checkmate' }, { w: 0, b: 9 })).toBe(0);
  expect(cupSideOf({ winner: 'b', reason: 'resign' }, { w: 9, b: 0 })).toBe(1);
  expect(cupSideOf({ winner: null, reason: 'stalemate' }, { w: 10, b: 7 })).toBe(0);
  expect(cupSideOf({ winner: null, reason: 'fifty' }, { w: 3, b: 7 })).toBe(1);
  expect(cupSideOf({ winner: null, reason: 'repetition' }, { w: 5, b: 5 })).toBe(null);
  expect(cupSideOf(null, { w: 5, b: 1 })).toBe(null);
});

test('cupPlayers: 별명 번호를 지금 있는 별명으로, 허브에서 지운 별명은 null(랭킹에 안 넣음)', () => {
  const list = [playerOf(0, 0), playerOf(6, 4)];
  expect(cupPlayers([I[1], I[2]], list)).toEqual([list[1], null]);
  expect(cupPlayers([I[0], I[1]], [])).toEqual([null, null]);
});

test('저장소가 오류를 던지면 불러오기 null, 저장 false', () => {
  expect(loadCup(throwing())).toBe(null);
  expect(saveCup(newCup(), throwing())).toBe(false);
  expect(() => clearCup(throwing())).not.toThrow();
  expect(saveCup(newCup(), undefined)).toBe(false);
  expect(loadCup(undefined)).toBe(null);
});

// ---- 화면 ----

/** room-ui 시험과 같은 방식의 가짜 화면. press(act, data)로 버튼을 누른다 */
function fakeUi() {
  const ui = {
    screens: [],
    toasts: [],
    hidden: 0,
    get current() {
      return this.screens.at(-1);
    },
    show(html) {
      const nodes = new Map();
      const handlers = new Set();
      const box = {
        html,
        handlers,
        node(sel) {
          if (!nodes.has(sel)) {
            const cls = new Set();
            const props = {};
            nodes.set(sel, {
              textContent: '',
              disabled: false,
              style: {
                props,
                setProperty(k, v) {
                  props[k] = v;
                },
              },
              classList: {
                toggle(n, on) {
                  if (on === undefined ? !cls.has(n) : on) cls.add(n);
                  else cls.delete(n);
                },
                contains: (n) => cls.has(n),
              },
            });
          }
          return nodes.get(sel);
        },
        querySelector(sel) {
          return this.node(sel);
        },
        addEventListener(ev, fn) {
          if (ev === 'click') handlers.add(fn);
        },
        removeEventListener(ev, fn) {
          if (ev === 'click') handlers.delete(fn);
        },
        press(act, data = {}) {
          // 화면 HTML에 그 버튼이 없으면 누를 수 없다
          if (!html.includes(`data-act="${act}"`)) throw new Error(`no button ${act}`);
          if (act === 'who' && !html.includes(`data-id="${data.id}"`)) throw new Error(`no chip ${data.id}`);
          const sel = act === 'match' ? `[data-m="${data.m}"]` : act === 'who' ? `[data-id="${data.id}"]` : `[data-act="${act}"]`;
          const b = { disabled: this.node(sel).disabled, dataset: { act, ...data } };
          for (const h of [...handlers]) h({ target: { closest: () => b } });
        },
        text: (sel) => nodes.get(sel)?.textContent,
        color: (sel) => nodes.get(sel)?.style.props['--cp-color'],
        has: (sel, cls) => nodes.get(sel)?.classList.contains(cls) ?? false,
      };
      this.screens.push(box);
      return box;
    },
    hide() {
      this.hidden++;
    },
    toast(t) {
      this.toasts.push(t);
    },
  };
  return ui;
}

const L = (id) => `${playerById(id).emoji} ${playerById(id).name}`;

test('화면 설정: 이 폰 별명이 칩으로 나오고 처음엔 모두 참가, 2명 미만이면 추첨 못 함', () => {
  const ui = fakeUi();
  const store = withPlayers(I.slice(0, 3));
  const onExit = vi.fn();
  showCup(ui, { onExit, storage: store, rng: seeded(9) });
  const s = ui.current;
  expect(s.html).toContain('토너먼트');
  expect(s.html).not.toMatch(/<input|<textarea|contenteditable/i);
  for (const id of I.slice(0, 3)) {
    expect(s.html).toContain(`data-id="${id}"`);
    expect(s.text(`[data-id="${id}"]`)).toBe(L(id));
    expect(s.color(`[data-id="${id}"]`)).toBe(playerById(id).color);
    expect(s.has(`[data-id="${id}"]`, 'on')).toBe(true);
  }
  expect(s.text('.cp-count')).toBe('참가 3명');
  expect(s.node('[data-act="draw"]').disabled).toBe(false);
  s.press('who', { id: I[1] });
  expect(s.has(`[data-id="${I[1]}"]`, 'on')).toBe(false);
  expect(s.text('.cp-count')).toBe('참가 2명');
  s.press('who', { id: I[0] });
  expect(s.text('.cp-count')).toBe('참가 1명 · 2명 이상 골라요');
  expect(s.node('[data-act="draw"]').disabled).toBe(true);
  s.press('draw');
  expect(ui.current).toBe(s);
  expect(loadCup(store)).toBe(null);
  s.press('who', { id: I[1] });
  expect(s.node('[data-act="draw"]').disabled).toBe(false);

  expect(s.has('[data-act="rule"][data-key="standard"]', 'ghost')).toBe(false);
  expect(s.has('[data-act="rule"][data-key="item"]', 'ghost')).toBe(true);
  s.press('rule', { key: 'item' });
  s.press('clock', { key: '5' });
  expect(s.has('[data-act="rule"][data-key="item"]', 'ghost')).toBe(false);
  expect(s.has('[data-act="rule"][data-key="standard"]', 'ghost')).toBe(true);
  expect(s.has('[data-act="clock"][data-key="5"]', 'ghost')).toBe(false);
  s.press('draw');
  // 참가자는 허브 별명 순서로 넘긴다
  expect(loadCup(store)).toEqual(createCup({ rules: 'item', clock: 5, ids: [I[1], I[2]], rng: seeded(9) }));
  const b = ui.current;
  expect(b.html).toContain('cp-board');
  expect(b.text('.cp-info')).toBe('아이템 모드 · 한 사람 5분 — 노란 칸을 눌러 경기해요');
  b.press('exit');
  expect(onExit).toHaveBeenCalledTimes(1);
});

test('화면 설정: 별명이 2개 미만이면 만들라고 안내, 9명째는 못 고른다, 허브로', () => {
  for (const store of [withPlayers([I[0]]), fakeStorage()]) {
    const ui = fakeUi();
    showCup(ui, { onExit() {}, storage: store });
    expect(ui.current.text('.cp-count')).toBe('허브 오른쪽 위에서 별명을 2개 이상 만들어요');
    expect(ui.current.node('[data-act="draw"]').disabled).toBe(true);
  }
  const ten = [...I, playerOf(8, 0).id, playerOf(9, 1).id];
  const ui = fakeUi();
  const onExit = vi.fn();
  showCup(ui, { onExit, storage: withPlayers(ten) });
  const s = ui.current;
  // 9명 이상이면 처음엔 아무도 안 고른 상태
  expect(s.text('.cp-count')).toBe('참가 0명 · 2명 이상 골라요');
  for (const id of ten.slice(0, 8)) s.press('who', { id });
  expect(s.text('.cp-count')).toBe('참가 8명');
  s.press('who', { id: ten[8] });
  expect(s.has(`[data-id="${ten[8]}"]`, 'on')).toBe(false);
  expect(ui.toasts).toEqual(['8명까지 할 수 있어요']);
  expect(s.text('.cp-count')).toBe('참가 8명');
  s.press('exit');
  expect(onExit).toHaveBeenCalledTimes(1);
});

test('화면 대진표: 5명이면 8강, 부전승 칸은 누를 수 없고 바로 올라간다, 별명 색', () => {
  const ui = fakeUi();
  const store = withPlayers(I.slice(0, 5));
  saveCup(zero(5), store); // [I1,-] [I2,-] [I3,-] [I4,I0]
  showCup(ui, { onExit() {}, storage: store });
  const b = ui.current;
  expect(b.html).toContain('8강');
  expect(b.text('.cp-info')).toBe('이지 모드 · 시간 제한 없음 — 노란 칸을 눌러 경기해요');
  expect(b.text('[data-p="0-0"]')).toBe(L(I[1]));
  expect(b.color('[data-p="0-0"]')).toBe(playerById(I[1]).color);
  expect(b.text('[data-p="0-1"]')).toBe('부전승');
  expect(b.color('[data-p="0-1"]')).toBeUndefined();
  expect(b.has('[data-p="0-0"]', 'win')).toBe(true);
  expect(b.has('[data-p="0-1"]', 'lose')).toBe(true);
  expect(b.node('[data-m="0"]').disabled).toBe(true);
  expect(b.node('[data-m="3"]').disabled).toBe(false);
  expect(b.node('[data-m="4"]').disabled).toBe(false);
  expect(b.has('[data-m="4"]', 'on')).toBe(true);
  expect(b.text('[data-p="4-0"]')).toBe(L(I[1]));
  expect(b.text('[data-p="4-1"]')).toBe(L(I[2]));
  expect(b.has('[data-p="4-0"]', 'win')).toBe(false);
  expect(b.text('[data-p="5-0"]')).toBe(L(I[3]));
  expect(b.text('[data-p="5-1"]')).toBe('?');
  expect(b.has('[data-p="5-1"]', 'lose')).toBe(false);
  expect(b.node('[data-m="5"]').disabled).toBe(true);
});

test('화면 대진표: 4명 이하면 4강부터', () => {
  const ui = fakeUi();
  const store = withPlayers(I.slice(0, 3));
  saveCup(zero(3), store); // [I1,-] [I2,I0]
  showCup(ui, { onExit() {}, storage: store });
  const b = ui.current;
  expect(b.html).not.toContain('8강');
  expect(b.html).toContain('data-m="2"');
  expect(b.html).not.toContain('data-m="3"');
  expect(b.node('[data-m="0"]').disabled).toBe(true);
  expect(b.node('[data-m="1"]').disabled).toBe(false);
  expect(b.text('[data-p="2-0"]')).toBe(L(I[1]));
  expect(b.text('[data-p="2-1"]')).toBe('?');
  b.press('match', { m: '1' });
  expect(ui.current.text('.cp-ask')).toBe('4강 경기');
  ui.current.press('pick', { side: '1' });
  ui.current.press('match', { m: '2' });
  expect(ui.current.text('.cp-ask')).toBe('결승 경기');
  expect(ui.current.text('.cp-sides')).toBe(`흰색 ${L(I[1])} · 검은색 ${L(I[0])}`);
});

test('화면: 경기 눌러 승자 고르기, 취소, 토스트, 저장, 되돌리기', () => {
  const ui = fakeUi();
  const store = withPlayers(I);
  saveCup(newCup(4), store);
  const c = loadCup(store);
  showCup(ui, { onExit() {}, storage: store });
  const b = ui.current;
  expect(b.html).toContain('cp-board');
  b.press('match', { m: '4' }); // 선수 미정: 버튼이 꺼져 있어 무시
  expect(ui.current).toBe(b);
  b.press('match', { m: '1' });
  const p = ui.current;
  expect(p.text('.cp-ask')).toBe('8강 경기');
  expect(p.text('[data-side="0"]')).toBe(L(c.slots[2]));
  expect(p.color('[data-side="0"]')).toBe(playerById(c.slots[2]).color);
  expect(p.text('[data-side="1"]')).toBe(L(c.slots[3]));
  p.press('cancel');
  expect(ui.current.html).toContain('cp-board');
  expect(loadCup(store).log).toEqual([]);

  ui.current.press('match', { m: '1' });
  ui.current.press('pick', { side: '1' });
  expect(ui.toasts).toEqual([`${L(c.slots[3])} 승리!`]);
  expect(loadCup(store).results[1]).toBe(1);
  const b2 = ui.current;
  expect(b2.has('[data-p="1-1"]', 'win')).toBe(true);
  expect(b2.has('[data-p="1-0"]', 'lose')).toBe(true);
  expect(b2.node('[data-m="1"]').disabled).toBe(true);
  expect(b2.node('[data-act="undo"]').disabled).toBe(false);
  // 4강 자리는 앞 경기가 끝난 쪽부터 보인다
  expect(b2.text('[data-p="4-1"]')).toBe(L(c.slots[3]));
  expect(b2.text('[data-p="4-0"]')).toBe('?');
  b2.press('undo');
  expect(loadCup(store).log).toEqual([]);
  expect(ui.current.text('[data-p="4-1"]')).toBe('?');
  expect(ui.current.node('[data-act="undo"]').disabled).toBe(true);
});

test('화면: 이 폰에서 두기 → onPlay(별명 번호), record는 저장만, open으로 대진표', () => {
  const ui = fakeUi();
  const store = withPlayers(I);
  saveCup(newCup(4), store);
  const c = loadCup(store);
  const onPlay = vi.fn();
  const h = showCup(ui, { onExit() {}, storage: store, onPlay });
  ui.current.press('match', { m: '2' });
  const p = ui.current;
  expect(p.text('.cp-ask')).toBe('8강 경기');
  expect(p.text('.cp-sides')).toBe(`흰색 ${L(c.slots[4])} · 검은색 ${L(c.slots[5])}`);
  p.press('play');
  expect(onPlay).toHaveBeenCalledWith(2, [c.slots[4], c.slots[5]], { rules: 'standard', clock: 5 });
  // 체스판으로 넘어간 뒤에는 대진표 화면이 반응하지 않는다
  expect(p.handlers.size).toBe(0);
  expect(loadCup(store).log).toEqual([]);
  expect(h.record(2, 1)).toEqual({ saved: true, champion: null });
  expect(loadCup(store).results[2]).toBe(1);
  expect(ui.current).toBe(p);
  // 이미 끝난 경기·범위 밖은 기록하지 않는다
  expect(h.record(2, 0)).toBe(null);
  expect(h.record(9, 0)).toBe(null);
  expect(loadCup(store).results[2]).toBe(1);
  h.open();
  const b = ui.current;
  expect(b.html).toContain('cp-board');
  expect(b.has('[data-p="2-1"]', 'win')).toBe(true);
  expect(b.node('[data-m="2"]').disabled).toBe(true);
});

test('화면: 결승을 이 폰에서 이기면 open은 우승 화면, 저장 실패도 알려 준다', () => {
  const ui = fakeUi();
  const store = withPlayers(I);
  saveCup(setWinner(setWinner(setWinner(setWinner(setWinner(setWinner(newCup(6), 0, 0), 1, 0), 2, 0), 3, 0), 4, 0), 5, 0), store);
  const c = loadCup(store);
  const finalists = matchPlayers(c, 6);
  const onPlay = vi.fn();
  const h = showCup(ui, { onExit() {}, storage: store, onPlay });
  ui.current.press('match', { m: '6' });
  ui.current.press('play');
  expect(onPlay).toHaveBeenCalledWith(6, finalists, { rules: 'standard', clock: 5 });
  expect(h.record(6, 1)).toEqual({ saved: true, champion: finalists[1] });
  h.open();
  expect(ui.current.html).toContain('우승!');
  expect(ui.current.text('.cp-bigemoji')).toBe(playerById(finalists[1]).emoji);
  expect(ui.current.text('.cp-champname')).toBe(playerById(finalists[1]).name);
  expect(ui.current.color('.cp-champname')).toBe(playerById(finalists[1]).color);

  const ui2 = fakeUi();
  const h2 = showCup(ui2, { onExit() {}, storage: readOnly(I.slice(0, 2)), rng: seeded(3), onPlay });
  ui2.current.press('draw');
  ui2.current.press('match', { m: '2' });
  ui2.current.press('play');
  expect(h2.record(2, 0)).toEqual({ saved: false, champion: expect.any(String) });
});

test('화면: 결승이 끝나면 우승 화면, 대진표 보기, 다시 열면 우승 화면', () => {
  const ui = fakeUi();
  const store = withPlayers(I);
  saveCup(setWinner(setWinner(setWinner(setWinner(setWinner(setWinner(newCup(6), 0, 0), 1, 0), 2, 0), 3, 0), 4, 0), 5, 0), store);
  const c = loadCup(store);
  const h = showCup(ui, { onExit() {}, storage: store });
  ui.current.press('match', { m: '6' });
  expect(ui.current.text('.cp-ask')).toBe('결승 경기');
  ui.current.press('pick', { side: '0' });
  const champ = ui.current;
  expect(champ.html).toContain('우승!');
  expect(champ.text('.cp-bigemoji')).toBe(playerById(c.slots[0]).emoji);
  expect(champ.text('.cp-champname')).toBe(playerById(c.slots[0]).name);
  champ.press('bracket');
  expect(ui.current.html).toContain('cp-board');
  expect(ui.current.node('[data-m="6"]').disabled).toBe(true);
  h.dispose();

  const ui2 = fakeUi();
  showCup(ui2, { onExit() {}, storage: store });
  expect(ui2.current.html).toContain('우승!');
});

test('화면: 새 토너먼트는 확인을 거친다(아니요는 원래 화면, 예는 지우고 설정)', () => {
  const ui = fakeUi();
  const store = withPlayers(I);
  saveCup(newCup(8), store);
  showCup(ui, { onExit() {}, storage: store });
  ui.current.press('again');
  expect(ui.current.html).toContain('지금 대진표를 지우고 새로 할까요?');
  ui.current.press('no');
  expect(ui.current.html).toContain('cp-board');
  expect(loadCup(store)).not.toBe(null);
  ui.current.press('again');
  ui.current.press('yes');
  expect(store.data[KEY]).toBeUndefined();
  expect(ui.current.html).toContain('추첨하기');
});

test('화면: 예전 동물 대진표가 남아 있으면 설정부터', () => {
  const ui = fakeUi();
  const old = { v: 1, rules: 'standard', clock: 5, order: [0, 1, 2, 3, 4, 5, 6, 7], results: new Array(7).fill(null), log: [] };
  showCup(ui, { onExit() {}, storage: withPlayers(I.slice(0, 2), { [KEY]: JSON.stringify(old) }) });
  expect(ui.current.html).toContain('추첨하기');
  expect(ui.current.text('.cp-count')).toBe('참가 2명');
});

test('화면: 소리 호출, 소리가 던져도 동작, dispose 뒤에는 반응 없음', () => {
  const ui = fakeUi();
  const store = withPlayers(I.slice(0, 2));
  const sound = { play: vi.fn(() => { throw new Error('x'); }) };
  const onExit = vi.fn();
  const h = showCup(ui, { onExit, sound, storage: store, rng: seeded(1) });
  ui.current.press('draw');
  expect(sound.play).toHaveBeenCalledWith('chess-click');
  const b = ui.current;
  h.dispose();
  expect(b.handlers.size).toBe(0);
  expect(ui.hidden).toBe(1);
  b.press('exit');
  expect(onExit).not.toHaveBeenCalled();
});

test('화면: 저장소가 안 되면 승리 토스트에 알린다', () => {
  const ui = fakeUi();
  showCup(ui, { onExit() {}, storage: readOnly(I.slice(0, 4)), rng: seeded(3) });
  ui.current.press('draw');
  ui.current.press('match', { m: '0' });
  ui.current.press('pick', { side: '0' });
  expect(ui.toasts[0]).toMatch(/승리! \(저장 안 됨\)$/);
});
