import { test, expect, vi } from 'vitest';
import { cleanOpts, loadOpts, saveOpts, rowsFor, menuHtml, showMenu, DEFAULT_OPTS } from '../src/games/chess/menu.js';

function fakeStorage(init = {}) {
  const data = { ...init };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

test('모드별 메뉴 줄: 혼자는 컴퓨터·내 색, 둘이는 시간·판 돌리기, 각자 폰 손님은 말 모양만', () => {
  expect(rowsFor('solo')).toEqual(['rules', 'style', 'level', 'color']);
  expect(rowsFor('local2p')).toEqual(['rules', 'style', 'clock', 'turn']);
  expect(rowsFor('online', 'host')).toEqual(['rules', 'style', 'clock']);
  expect(rowsFor('online', 'guest')).toEqual(['style']);
});

test('저장된 값 중 모르는 값은 기본값으로 돌린다', () => {
  expect(cleanOpts(null)).toEqual(DEFAULT_OPTS);
  expect(cleanOpts({ rules: 'item', style: 'robot', clock: 7, level: 'god', turn: false })).toEqual({
    ...DEFAULT_OPTS,
    rules: 'item',
    style: 'robot',
    turn: false,
  });
});

test('저장·불러오기, 깨진 값이나 저장소 오류에도 기본값', () => {
  const st = fakeStorage();
  expect(saveOpts({ ...DEFAULT_OPTS, rules: 'easy' }, st)).toBe(true);
  expect(loadOpts(st).rules).toBe('easy');
  expect(loadOpts(fakeStorage({ 'wg:chess:opts': '{not json' }))).toEqual(DEFAULT_OPTS);
  const broken = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
  expect(loadOpts(broken)).toEqual(DEFAULT_OPTS);
  expect(saveOpts(DEFAULT_OPTS, broken)).toBe(false);
});

test('메뉴 HTML에는 입력칸이 없고, 손님 메뉴에는 시작 버튼이 없다', () => {
  for (const mode of ['solo', 'local2p', 'online']) {
    expect(menuHtml(mode)).not.toMatch(/<input|<textarea|contenteditable/);
  }
  expect(menuHtml('online', 'host')).toContain('data-act="start"');
  expect(menuHtml('online', 'guest')).not.toContain('data-act="start"');
  expect(menuHtml('online', 'guest')).toContain('친구가 규칙을 고르면');
});

test('고르면 저장하고 onChange, 시작!은 고른 값으로 onStart', () => {
  const st = fakeStorage();
  let onClick = null;
  const box = {
    classList: { add() {} },
    querySelectorAll: () => [],
    addEventListener: (ev, fn) => {
      onClick = fn;
    },
  };
  const ui = { show: vi.fn(() => box) };
  const onStart = vi.fn();
  const onChange = vi.fn();
  const onExit = vi.fn();
  showMenu(ui, { mode: 'solo', storage: st, onStart, onChange, onExit });
  const press = (dataset) => onClick({ target: { closest: () => ({ dataset }) } });
  press({ act: 'opt', key: 'rules', i: '2' });
  press({ act: 'opt', key: 'style', i: '1' });
  press({ act: 'opt', key: 'style', i: '9' });
  expect(onChange).toHaveBeenCalledTimes(2);
  expect(loadOpts(st)).toMatchObject({ rules: 'item', style: 'animal' });
  press({ act: 'start' });
  expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ rules: 'item', style: 'animal' }));
  press({ act: 'hub' });
  expect(onExit).toHaveBeenCalled();
});
