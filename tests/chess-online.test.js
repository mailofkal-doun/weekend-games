import { test, expect } from 'vitest';
import { createChessLink, readSetup, readMove, readItem } from '../src/games/chess/online.js';
import { decode, encode } from '../src/kit/net/protocol.js';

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
  };
}

test('setup: 규칙·시간·시드·색만 받는다', () => {
  expect(readSetup({ rules: 'item', clock: 5, seed: 123, hostColor: 'b' })).toEqual({ rules: 'item', clock: 5, seed: 123, hostColor: 'b' });
  expect(readSetup({ rules: 'nope', clock: 5, seed: 1, hostColor: 'w' })).toBeNull();
  expect(readSetup({ rules: 'easy', clock: 4, seed: 1, hostColor: 'w' })).toBeNull();
  expect(readSetup({ rules: 'easy', clock: 0, seed: -1, hostColor: 'w' })).toBeNull();
  expect(readSetup({ rules: 'easy', clock: 0, seed: 1.5, hostColor: 'w' })).toBeNull();
  expect(readSetup({ rules: 'easy', clock: 0, seed: 1, hostColor: 'x' })).toBeNull();
  expect(readSetup(null)).toBeNull();
});

test('move: 칸 0~63 정수, 승진은 QRBN, 남은 시간은 0~10분으로 자른다', () => {
  expect(readMove({ from: 12, to: 28 })).toEqual({ move: { from: 12, to: 28 }, left: null });
  expect(readMove({ from: 52, to: 60, promo: 'N', left: 99999999 })).toEqual({ move: { from: 52, to: 60, promo: 'N' }, left: 600000 });
  expect(readMove({ from: 12, to: 64 })).toBeNull();
  expect(readMove({ from: '12', to: 28 })).toBeNull();
  expect(readMove({ from: 12, to: 28, promo: 'K' })).toBeNull();
  expect(readMove({ from: 12, to: 28, left: -5 }).left).toBe(0);
});

test('item: 아이템마다 필요한 값만, 모르는 아이템은 버린다', () => {
  expect(readItem({ item: 'again', sq: 3 })).toEqual({ item: 'again' });
  expect(readItem({ item: 'shield', sq: 10 })).toEqual({ item: 'shield', sq: 10 });
  expect(readItem({ item: 'shield' })).toBeNull();
  expect(readItem({ item: 'revive', id: 5, sq: 1 })).toEqual({ item: 'revive', id: 5, sq: 1 });
  expect(readItem({ item: 'revive', id: 'x', sq: 1 })).toBeNull();
  expect(readItem({ item: 'swap', a: 1, b: 60 })).toEqual({ item: 'swap', a: 1, b: 60 });
  expect(readItem({ item: 'swap', a: 1 })).toBeNull();
  expect(readItem({ item: 'bomb' })).toBeNull();
});

test('체스 메시지 종류는 프로토콜이 통과시킨다', () => {
  for (const t of ['ready', 'setup', 'move', 'item', 'resign', 'timeup']) {
    expect(decode(encode({ t }))).toEqual({ t });
  }
});

test('링크: 방장은 ready·수·아이템·기권·시간 끝을 받고 setup은 무시한다', () => {
  const room = fakeRoom('host');
  const got = [];
  const link = createChessLink(room, {
    onReady: () => got.push('ready'),
    onSetup: () => got.push('setup'),
    onMove: (m, left) => got.push(['move', m, left]),
    onItem: (a) => got.push(['item', a]),
    onResign: () => got.push('resign'),
    onTimeup: () => got.push('timeup'),
  });
  expect(link.host).toBe(true);
  room.deliver({ t: 'ready' });
  room.deliver({ t: 'setup', rules: 'easy', clock: 0, seed: 1, hostColor: 'w' });
  room.deliver({ t: 'move', from: 12, to: 28, left: 1000 });
  room.deliver({ t: 'move', from: 99, to: 28 });
  room.deliver({ t: 'item', item: 'again' });
  room.deliver({ t: 'resign' });
  room.deliver({ t: 'timeup' });
  expect(got).toEqual(['ready', ['move', { from: 12, to: 28 }, 1000], ['item', { item: 'again' }], 'resign', 'timeup']);
  link.dispose();
  expect(room.listeners).toBe(0);
});

test('링크: 손님은 setup을 받고 ready는 무시한다. 보내는 모양', () => {
  const room = fakeRoom('guest');
  const got = [];
  const link = createChessLink(room, { onReady: () => got.push('ready'), onSetup: (s) => got.push(s) });
  room.deliver({ t: 'ready' });
  room.deliver({ t: 'setup', rules: 'standard', clock: 3, seed: 9, hostColor: 'w' });
  expect(got).toEqual([{ rules: 'standard', clock: 3, seed: 9, hostColor: 'w' }]);
  link.sendReady();
  link.sendMove({ from: 52, to: 60, promo: 'Q', id: 7, capture: 3 }, 1234.6);
  link.sendMove({ from: 1, to: 18 }, null);
  link.sendItem({ item: 'swap', a: 1, b: 2 });
  link.sendResign();
  link.sendTimeup();
  expect(room.sent).toEqual([
    { t: 'ready' },
    { t: 'move', from: 52, to: 60, promo: 'Q', left: 1235 },
    { t: 'move', from: 1, to: 18 },
    { t: 'item', item: 'swap', a: 1, b: 2 },
    { t: 'resign' },
    { t: 'timeup' },
  ]);
});
