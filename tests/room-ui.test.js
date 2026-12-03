import { test, expect, vi } from 'vitest';
import { openRoom, pressKey } from '../src/hub/room-ui.js';

/** ui.show(html)는 가짜 화면을 돌려준다. press(act, key)로 그 화면의 버튼을 누른다 */
function fakeUi() {
  const ui = {
    screens: [],
    toasts: [],
    get current() {
      return this.screens.at(-1);
    },
    show(html) {
      const nodes = new Map();
      let onClick = null;
      const box = {
        html,
        querySelector(sel) {
          if (!nodes.has(sel)) nodes.set(sel, { textContent: '', disabled: false });
          return nodes.get(sel);
        },
        addEventListener(ev, fn) {
          if (ev === 'click') onClick = fn;
        },
        press(act, key) {
          const b = { disabled: false, dataset: { act, key } };
          onClick({ target: { closest: () => b } });
        },
        text(sel) {
          return nodes.get(sel)?.textContent;
        },
      };
      this.screens.push(box);
      return box;
    },
    hide() {},
    toast(text) {
      this.toasts.push(text);
    },
  };
  return ui;
}

function fakeRoom(role = 'host') {
  const closers = new Set();
  return {
    role,
    closed: false,
    close: vi.fn(function close() {
      this.closed = true;
    }),
    onClose(fn) {
      closers.add(fn);
      return () => closers.delete(fn);
    },
    drop(reason) {
      for (const fn of [...closers]) fn(reason);
    },
    get closers() {
      return closers.size;
    },
  };
}

const err = (reason) => Object.assign(new Error(reason), { reason });
const flush = () => new Promise((r) => setTimeout(r, 0));

/** hostRoom을 부르면 그 인자를 남기고, 테스트가 resolve/reject할 수 있게 둔다 */
function fakeNet() {
  const net = {
    hosts: [],
    joins: [],
    hostRoom: (opts) => new Promise((resolve, reject) => net.hosts.push({ opts, resolve, reject })),
    joinRoom: (code, opts) => new Promise((resolve, reject) => net.joins.push({ code, opts, resolve, reject })),
  };
  return net;
}

const open = (ui, net, extra = {}) => openRoom(ui, { appVersion: '0.1.3', net, ...extra });

test('pressKey: 숫자는 4자리까지, del은 하나 지우기, 다른 값은 무시', () => {
  expect(pressKey('', '0')).toBe('0');
  expect(pressKey('042', '0')).toBe('0420');
  expect(pressKey('0420', '9')).toBe('0420');
  expect(pressKey('042', 'del')).toBe('04');
  expect(pressKey('', 'del')).toBe('');
  expect(pressKey('04', 'x')).toBe('04');
  expect(pressKey('04', '12')).toBe('04');
  expect(pressKey('04', undefined)).toBe('04');
});

test('화면에는 글자 입력칸이 없고 HTML은 고정 문자열이다', async () => {
  const ui = fakeUi();
  const net = fakeNet();
  const p = open(ui, net);
  ui.current.press('join');
  ui.current.press('back');
  expect(await p).toBe(null);
  for (const s of ui.screens) {
    expect(s.html).not.toMatch(/<input|<textarea|contenteditable/i);
  }
});

test('방 만들기: 코드를 크게 보여 주고, 들어오려 하면 수락/거절을 묻고, 수락하면 그 방을 돌려준다', async () => {
  const ui = fakeUi();
  const net = fakeNet();
  const p = open(ui, net);
  expect(ui.current.html).toContain('방 만들기');
  expect(ui.current.html).toContain('들어가기');
  ui.current.press('host');
  expect(net.hosts).toHaveLength(1);
  expect(net.hosts[0].opts.appVersion).toBe('0.1.3');
  const room = fakeRoom();
  net.hosts[0].resolve({ code: '0420', room });
  await flush();
  expect(ui.current.html).toContain('친구에게 이 숫자를 알려 주세요');
  expect(ui.current.text('.rm-code')).toBe('0420');
  expect(ui.current.html).toContain('이 화면을 켜 둔 채로 기다려요');

  // 거절하면 다시 코드 화면
  const no = net.hosts[0].opts.onJoinRequest();
  expect(ui.current.html).toContain('친구가 들어오려고 해요');
  ui.current.press('decline');
  expect(await no).toBe(false);
  expect(ui.current.text('.rm-code')).toBe('0420');

  const yes = net.hosts[0].opts.onJoinRequest();
  ui.current.press('accept');
  expect(await yes).toBe(true);
  expect(await p).toBe(room);
  expect(room.close).not.toHaveBeenCalled();
  expect(room.closers).toBe(0);
});

test('방장: 버전이 다른 손님을 돌려보내면 다시 열라는 안내를 띄우고 코드 화면에서 계속 기다린다', async () => {
  const ui = fakeUi();
  const net = fakeNet();
  const p = open(ui, net);
  ui.current.press('host');
  const room = fakeRoom();
  net.hosts[0].resolve({ code: '0420', room });
  await flush();
  const codeScreen = ui.current;
  net.hosts[0].opts.onRefuse('version');
  expect(ui.toasts).toEqual(['친구 앱 버전이 달라요. 둘 다 앱을 완전히 닫았다가 다시 열어 주세요']);
  expect(ui.current).toBe(codeScreen);
  expect(room.close).not.toHaveBeenCalled();
  // 다른 이유는 알리지 않는다
  net.hosts[0].opts.onRefuse('malformed');
  expect(ui.toasts).toHaveLength(1);
  // 맞는 손님은 그대로 받는다
  const yes = net.hosts[0].opts.onJoinRequest({ signal: new AbortController().signal });
  ui.current.press('accept');
  expect(await yes).toBe(true);
  expect(await p).toBe(room);
});

test('방장: 수락 화면에서 손님이 나가면 안내하고 코드 화면으로, 다음 손님을 다시 묻는다', async () => {
  const ui = fakeUi();
  const net = fakeNet();
  const p = open(ui, net);
  ui.current.press('host');
  const room = fakeRoom();
  net.hosts[0].resolve({ code: '0420', room });
  await flush();
  const gone = new AbortController();
  const asked = net.hosts[0].opts.onJoinRequest({ signal: gone.signal });
  const ask = ui.current;
  expect(ask.html).toContain('친구가 들어오려고 해요');
  gone.abort();
  expect(await asked).toBe(false);
  expect(ui.toasts).toEqual(['친구가 나갔어요']);
  expect(ui.current.html).toContain('친구에게 이 숫자를 알려 주세요');
  expect(ui.current.text('.rm-code')).toBe('0420');
  expect(room.close).not.toHaveBeenCalled();

  // 이미 나간 손님(signal이 끊긴 채로 물음)은 묻지 않고 거절
  await expect(net.hosts[0].opts.onJoinRequest({ signal: gone.signal })).resolves.toBe(false);
  const next = net.hosts[0].opts.onJoinRequest({ signal: new AbortController().signal });
  ui.current.press('accept');
  expect(await next).toBe(true);
  expect(await p).toBe(room);
  expect(ui.toasts).toHaveLength(1);
});

test('방 만들기 실패나 기다리는 중 끊김은 안내 후 첫 화면', async () => {
  const ui = fakeUi();
  const net = fakeNet();
  const p = open(ui, net);
  ui.current.press('host');
  net.hosts[0].reject(err('network'));
  await flush();
  expect(ui.toasts).toEqual(['방을 만들지 못했어요']);
  expect(ui.current.html).toContain('방 만들기');

  ui.current.press('host');
  const room = fakeRoom();
  net.hosts[1].resolve({ code: '1111', room });
  await flush();
  room.drop('network');
  expect(ui.toasts.at(-1)).toBe('연결이 끊겼어요');
  expect(ui.current.html).toContain('방 만들기');
  ui.current.press('back');
  expect(await p).toBe(null);
});

test('코드 화면에서 그만하기·화면 떠남(signal)은 방을 닫고 null', async () => {
  const ui = fakeUi();
  const net = fakeNet();
  const p = open(ui, net);
  ui.current.press('host');
  const room = fakeRoom();
  net.hosts[0].resolve({ code: '0420', room });
  await flush();
  ui.current.press('back');
  expect(await p).toBe(null);
  expect(room.close).toHaveBeenCalledTimes(1);

  const ctl = new AbortController();
  const ui2 = fakeUi();
  const net2 = fakeNet();
  const p2 = open(ui2, net2, { signal: ctl.signal });
  ui2.current.press('host');
  ctl.abort();
  expect(net2.hosts[0].opts.signal.aborted).toBe(true);
  expect(await p2).toBe(null);
  // 늦게 열린 방도 닫는다
  const late = fakeRoom();
  net2.hosts[0].resolve({ code: '0420', room: late });
  await flush();
  expect(late.close).toHaveBeenCalledTimes(1);
  await expect(net2.hosts[0].opts.onJoinRequest()).resolves.toBe(false);
});

test('들어가기: 숫자 키패드로 4자리를 채워야 들어가기, 수락되면 방을 돌려준다', async () => {
  const ui = fakeUi();
  const net = fakeNet();
  const p = open(ui, net);
  ui.current.press('join');
  const pad = ui.current;
  expect(pad.text('.rm-typed')).toBe('____');
  expect(pad.querySelector('[data-act="go"]').disabled).toBe(true);
  pad.press('key', '0');
  pad.press('key', '4');
  pad.press('go');
  expect(net.joins).toHaveLength(0);
  pad.press('key', '2');
  pad.press('key', '1');
  pad.press('del');
  pad.press('key', '0');
  pad.press('key', '7');
  expect(pad.text('.rm-typed')).toBe('0420');
  expect(pad.querySelector('[data-act="go"]').disabled).toBe(false);
  pad.press('go');
  expect(net.joins[0].code).toBe('0420');
  expect(ui.current.html).toContain('들어가는 중');
  const room = fakeRoom('guest');
  net.joins[0].resolve(room);
  expect(await p).toBe(room);
});

test('들어가기 실패: 없는 방은 키패드로, 거절은 첫 화면으로, 버전이 다르면 version 오류', async () => {
  const ui = fakeUi();
  const net = fakeNet();
  const p = open(ui, net);
  const enter = (code) => {
    for (const k of code) ui.current.press('key', k);
    ui.current.press('go');
  };
  ui.current.press('join');
  enter('1234');
  net.joins[0].reject(err('notfound'));
  await flush();
  expect(ui.toasts).toEqual(['방을 찾을 수 없어요']);
  expect(ui.current.text('.rm-typed')).toBe('____');

  enter('1234');
  net.joins[1].reject(err('declined'));
  await flush();
  expect(ui.toasts.at(-1)).toBe('친구가 거절했어요');
  expect(ui.current.html).toContain('방 만들기');

  ui.current.press('join');
  enter('1234');
  net.joins[2].reject(new Error('boom'));
  await flush();
  expect(ui.toasts.at(-1)).toBe('연결하지 못했어요. 친구 폰에서 방 화면이 켜져 있는지 확인해 주세요');

  ui.current.press('join');
  enter('1234');
  net.joins[3].reject(err('version'));
  await expect(p).rejects.toMatchObject({ reason: 'version' });
});

test('들어가는 중에 그만하기: joinRoom을 취소하고 null, 늦게 온 방은 닫는다', async () => {
  const ui = fakeUi();
  const net = fakeNet();
  const p = open(ui, net);
  ui.current.press('join');
  for (const k of '0420') ui.current.press('key', k);
  ui.current.press('go');
  ui.current.press('back');
  expect(net.joins[0].opts.signal.aborted).toBe(true);
  expect(await p).toBe(null);
  const late = fakeRoom('guest');
  net.joins[0].resolve(late);
  await flush();
  expect(late.close).toHaveBeenCalledTimes(1);
});

test('이미 끊긴 signal이면 아무것도 열지 않고 null', async () => {
  const ui = fakeUi();
  const net = fakeNet();
  const ctl = new AbortController();
  ctl.abort();
  expect(await open(ui, net, { signal: ctl.signal })).toBe(null);
  expect(ui.screens).toHaveLength(0);
});
