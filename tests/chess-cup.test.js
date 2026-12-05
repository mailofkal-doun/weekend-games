import { test, expect, vi } from 'vitest';
import {
  ANIMALS, CUP_RULES, CUP_CLOCKS, createCup, matchPlayers, playableMatches, setWinner, undoLast,
  champion, roundName, saveCup, loadCup, clearCup,
} from '../src/games/chess/cup.js';
import { showCup } from '../src/games/chess/cup-ui.js';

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
const newCup = (seed = 1) => createCup({ rules: 'standard', clock: 5, rng: seeded(seed) });
/** 모든 경기에서 첫 번째 선수가 이긴 대진표 */
function played(cup) {
  while (playableMatches(cup).length) cup = setWinner(cup, playableMatches(cup)[0], 0);
  return cup;
}

test('동물 8마리, 규칙·시간 목록', () => {
  expect(ANIMALS).toHaveLength(8);
  expect(ANIMALS.map((a) => a.name)).toEqual(['사자', '호랑이', '토끼', '여우', '펭귄', '곰', '판다', '부엉이']);
  expect(Object.keys(CUP_RULES)).toEqual(['standard', 'easy', 'item']);
  expect(CUP_CLOCKS).toEqual([0, 3, 5, 10]);
});

test('createCup: 같은 rng면 같은 순서, 8마리 순열, 처음 상태', () => {
  const a = newCup(7);
  const b = newCup(7);
  expect(a.order).toEqual(b.order);
  expect([...a.order].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  expect(a).toMatchObject({ v: 1, rules: 'standard', clock: 5, log: [] });
  expect(a.results).toEqual(new Array(7).fill(null));
  // rng가 항상 0이면 Fisher-Yates 결과는 정해져 있다: [1,2,3,4,5,6,7,0]
  expect(createCup({ rules: 'easy', clock: 0, rng: () => 0 }).order).toEqual([1, 2, 3, 4, 5, 6, 7, 0]);
  // rng가 1 가까이여도 범위를 넘지 않는다
  const hi = createCup({ rules: 'easy', clock: 0, rng: () => 0.999999 });
  expect([...hi.order].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  expect(() => createCup({ rules: 'x', clock: 0 })).toThrow();
  expect(() => createCup({ rules: 'easy', clock: 4 })).toThrow();
});

test('matchPlayers: 8강은 순서대로, 이후는 앞 경기 승자', () => {
  let c = newCup();
  const o = c.order;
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
  expect(champion(done)).toBe(done.order[0]);
  expect(roundName(0)).toBe('8강');
  expect(roundName(3)).toBe('8강');
  expect(roundName(4)).toBe('4강');
  expect(roundName(5)).toBe('4강');
  expect(roundName(6)).toBe('결승');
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
  let d = played(newCup(3));
  const store = fakeStorage();
  while (d.log.length) {
    d = undoLast(d);
    saveCup(d, store);
    expect(loadCup(store)).toEqual(d);
  }
  expect(d.results).toEqual(new Array(7).fill(null));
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
  const full = played(newCup());
  saveCup(full, store);
  expect(loadCup(store)).toEqual(full);
});

test('loadCup: 이상한 값은 모두 null', () => {
  const good = setWinner(setWinner(setWinner(newCup(), 0, 0), 1, 0), 4, 1);
  const put = (v) => fakeStorage({ [KEY]: typeof v === 'string' ? v : JSON.stringify(v) });
  const bad = (patch) => expect(loadCup(put({ ...good, ...patch }))).toBe(null);
  expect(loadCup(put(good))).toEqual(good);
  expect(loadCup(fakeStorage())).toBe(null);
  expect(loadCup(put('{not json'))).toBe(null);
  expect(loadCup(put('null'))).toBe(null);
  expect(loadCup(put('[]'))).toBe(null);
  expect(loadCup(put('7'))).toBe(null);
  bad({ v: 2 });
  bad({ v: undefined });
  bad({ rules: 'hard' });
  bad({ rules: '__proto__' });
  bad({ rules: undefined });
  bad({ clock: 7 });
  bad({ clock: '5' });
  bad({ order: [0, 1, 2, 3, 4, 5, 6, 6] });
  bad({ order: [0, 1, 2, 3, 4, 5, 6] });
  bad({ order: [0, 1, 2, 3, 4, 5, 6, 8] });
  bad({ order: [0, 1, 2, 3, 4, 5, 6, '7'] });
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
            nodes.set(sel, {
              textContent: '',
              disabled: false,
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
          const sel = act === 'match' ? `[data-m="${data.m}"]` : null;
          const b = { disabled: sel ? this.node(sel).disabled : false, dataset: { act, ...data } };
          if (act === 'undo') b.disabled = this.node('[data-act="undo"]').disabled;
          for (const h of [...handlers]) h({ target: { closest: () => b } });
        },
        text: (sel) => nodes.get(sel)?.textContent,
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

const L = (i) => `${ANIMALS[i].emoji} ${ANIMALS[i].name}`;

test('화면: 저장이 없으면 설정 화면, 추첨하면 저장하고 대진표', () => {
  const ui = fakeUi();
  const store = fakeStorage();
  const onExit = vi.fn();
  showCup(ui, { onExit, storage: store, rng: seeded(9) });
  const s = ui.current;
  expect(s.html).toContain('토너먼트');
  expect(s.html).not.toMatch(/<input|<textarea|contenteditable/i);
  expect(s.has('[data-act="rule"][data-key="standard"]', 'ghost')).toBe(false);
  expect(s.has('[data-act="rule"][data-key="item"]', 'ghost')).toBe(true);
  s.press('rule', { key: 'item' });
  s.press('clock', { key: '5' });
  expect(s.has('[data-act="rule"][data-key="item"]', 'ghost')).toBe(false);
  expect(s.has('[data-act="rule"][data-key="standard"]', 'ghost')).toBe(true);
  expect(s.has('[data-act="clock"][data-key="5"]', 'ghost')).toBe(false);
  s.press('draw');
  const saved = loadCup(store);
  expect(saved).toMatchObject({ rules: 'item', clock: 5 });
  expect(saved.order).toEqual(createCup({ rules: 'item', clock: 5, rng: seeded(9) }).order);
  const b = ui.current;
  expect(b.html).toContain('cp-board');
  expect(b.text('.cp-info')).toBe('아이템 모드 · 한 사람 5분 — 경기하는 폰도 똑같이 맞춰요');
  expect(b.text('[data-p="0-0"]')).toBe(L(saved.order[0]));
  expect(b.text('[data-p="4-0"]')).toBe('?');
  expect(b.node('[data-m="0"]').disabled).toBe(false);
  expect(b.node('[data-m="4"]').disabled).toBe(true);
  expect(b.node('[data-act="undo"]').disabled).toBe(true);
  b.press('exit');
  expect(onExit).toHaveBeenCalledTimes(1);
});

test('화면: 설정에서 허브로, 시간 제한 없음 문구', () => {
  const ui = fakeUi();
  const onExit = vi.fn();
  showCup(ui, { onExit, storage: fakeStorage(), rng: seeded(2) });
  ui.current.press('exit');
  expect(onExit).toHaveBeenCalledTimes(1);
  ui.current.press('draw');
  expect(ui.current.text('.cp-info')).toBe('정식 규칙 · 시간 제한 없음 — 경기하는 폰도 똑같이 맞춰요');
});

test('화면: 경기 눌러 승자 고르기, 취소, 토스트, 저장, 되돌리기', () => {
  const ui = fakeUi();
  const store = fakeStorage();
  saveCup(newCup(4), store);
  const c = loadCup(store);
  showCup(ui, { onExit() {}, storage: store });
  const b = ui.current;
  expect(b.html).toContain('cp-board');
  b.press('match', { m: '4' }); // 선수 미정: 버튼이 꺼져 있어 무시
  expect(ui.current).toBe(b);
  b.press('match', { m: '1' });
  const p = ui.current;
  expect(p.text('.cp-ask')).toBe('8강 누가 이겼나요?');
  expect(p.text('[data-side="0"]')).toBe(L(c.order[2]));
  expect(p.text('[data-side="1"]')).toBe(L(c.order[3]));
  p.press('cancel');
  expect(ui.current.html).toContain('cp-board');
  expect(loadCup(store).log).toEqual([]);

  ui.current.press('match', { m: '1' });
  ui.current.press('pick', { side: '1' });
  expect(ui.toasts).toEqual([`${L(c.order[3])} 승리!`]);
  expect(loadCup(store).results[1]).toBe(1);
  const b2 = ui.current;
  expect(b2.has('[data-p="1-1"]', 'win')).toBe(true);
  expect(b2.has('[data-p="1-0"]', 'lose')).toBe(true);
  expect(b2.node('[data-m="1"]').disabled).toBe(true);
  expect(b2.node('[data-act="undo"]').disabled).toBe(false);
  // 4강 자리는 앞 경기가 끝난 쪽부터 보인다
  expect(b2.text('[data-p="4-1"]')).toBe(L(c.order[3]));
  expect(b2.text('[data-p="4-0"]')).toBe('?');
  b2.press('undo');
  expect(loadCup(store).log).toEqual([]);
  expect(ui.current.text('[data-p="4-1"]')).toBe('?');
  expect(ui.current.node('[data-act="undo"]').disabled).toBe(true);
});

test('화면: 결승이 끝나면 우승 화면, 대진표 보기, 다시 열면 우승 화면', () => {
  const ui = fakeUi();
  const store = fakeStorage();
  saveCup(setWinner(setWinner(setWinner(setWinner(setWinner(setWinner(newCup(6), 0, 0), 1, 0), 2, 0), 3, 0), 4, 0), 5, 0), store);
  const c = loadCup(store);
  const h = showCup(ui, { onExit() {}, storage: store });
  ui.current.press('match', { m: '6' });
  expect(ui.current.text('.cp-ask')).toBe('결승 누가 이겼나요?');
  ui.current.press('pick', { side: '0' });
  const champ = ui.current;
  expect(champ.html).toContain('우승!');
  expect(champ.text('.cp-bigemoji')).toBe(ANIMALS[c.order[0]].emoji);
  expect(champ.text('.cp-champname')).toBe(ANIMALS[c.order[0]].name);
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
  const store = fakeStorage();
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

test('화면: 소리 호출, 소리가 던져도 동작, dispose 뒤에는 반응 없음', () => {
  const ui = fakeUi();
  const store = fakeStorage();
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
  showCup(ui, { onExit() {}, storage: throwing(), rng: seeded(3) });
  ui.current.press('draw');
  ui.current.press('match', { m: '0' });
  ui.current.press('pick', { side: '0' });
  expect(ui.toasts[0]).toMatch(/승리! \(저장 안 됨\)$/);
});
