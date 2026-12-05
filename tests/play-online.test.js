import { test, expect, vi, beforeEach } from 'vitest';

// 화면 부품은 가짜로: node에는 WebGL·DOM이 없다. 마지막으로 만든 것을 made에 남긴다
const { made, track } = vi.hoisted(() => {
  const made = { order: [] };
  const track = (name, part) => {
    part.dispose = vi.fn(() => made.order.push(name));
    made[name] = part;
    return part;
  };
  return { made, track };
});
vi.mock('../src/kit/engine.js', () => ({
  createEngine: () => track('engine', { onUpdate: vi.fn(), start: vi.fn() }),
}));
vi.mock('../src/kit/ui.js', () => ({
  createUi: () => track('ui', { show: () => ({ isConnected: true }), hide: vi.fn() }),
}));
vi.mock('../src/kit/juice.js', () => ({ createJuice: () => track('juice', { update() {} }) }));
vi.mock('../src/kit/input/layer.js', () => ({ createTouchLayer: () => track('touch', { el: {} }) }));
vi.mock('../src/kit/assets.js', () => ({ releaseGpu: vi.fn(() => made.order.push('gpu')) }));
vi.mock('../src/hub/room-ui.js', () => ({ openRoom: vi.fn() }));
vi.mock('../src/kit/net/talk.js', () => ({ createTalk: vi.fn(() => track('talk', {})) }));
const screen = vi.hoisted(() => ({ release: vi.fn() }));
vi.mock('../src/kit/wakelock.js', () => ({ keepScreenOn: vi.fn(() => screen.release) }));

const { mountPlay } = await import('../src/play.js');
const { openRoom } = await import('../src/hub/room-ui.js');
const { releaseGpu } = await import('../src/kit/assets.js');
const { keepScreenOn } = await import('../src/kit/wakelock.js');
const { createTalk } = await import('../src/kit/net/talk.js');

function fakeRoom() {
  const closers = new Set();
  return {
    role: 'host',
    close: vi.fn(),
    onClose(fn) {
      closers.add(fn);
      return () => closers.delete(fn);
    },
    drop(reason) {
      for (const fn of [...closers]) fn(reason);
    },
  };
}

function setup(mode = 'online') {
  const disposeGame = vi.fn();
  const factory = vi.fn(async () => ({ update() {}, dispose: disposeGame }));
  const games = [{ id: 'obby', modes: ['solo', 'online'], load: async () => ({ default: factory }) }];
  const goHub = vi.fn();
  const uiEl = { replaceChildren() {} };
  const teardown = mountPlay({ name: 'play', gameId: 'obby', mode }, { appEl: {}, uiEl, sound: {}, goHub, games });
  return { teardown, factory, goHub, disposeGame };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  openRoom.mockReset();
  createTalk.mockClear();
  releaseGpu.mockClear();
  keepScreenOn.mockClear();
  screen.release.mockClear();
  made.order.length = 0;
});

test('online: 방이 이어지면 ctx.room으로 게임을 띄우고, 끊기면 안내와 함께 허브로, 떠나면 방을 닫는다', async () => {
  const room = fakeRoom();
  openRoom.mockResolvedValue(room);
  const { teardown, factory, goHub, disposeGame } = setup();
  await flush();
  expect(openRoom).toHaveBeenCalledTimes(1);
  expect(openRoom.mock.calls[0][1].appVersion).toMatch(/^\d+\.\d+\.\d+$/);
  expect(factory).toHaveBeenCalledTimes(1);
  expect(factory.mock.calls[0][0].room).toBe(room);
  expect(factory.mock.calls[0][0].mode).toBe('online');
  room.drop('timeout');
  expect(goHub).toHaveBeenCalledWith('연결이 끊겼어요');
  teardown();
  expect(disposeGame).toHaveBeenCalledTimes(1);
  expect(room.close).toHaveBeenCalledTimes(1);
  room.drop('left');
  expect(goHub).toHaveBeenCalledTimes(1);
});

test('online: 각자 폰 동안 화면 꺼짐을 막고, 떠나면 푼다. solo는 막지 않는다', async () => {
  openRoom.mockResolvedValue(fakeRoom());
  const { teardown } = setup();
  await flush();
  expect(keepScreenOn).toHaveBeenCalledTimes(1);
  expect(screen.release).not.toHaveBeenCalled();
  teardown();
  expect(screen.release).toHaveBeenCalledTimes(1);

  const solo = setup('solo');
  await flush();
  expect(keepScreenOn).toHaveBeenCalledTimes(1);
  solo.teardown();
  expect(screen.release).toHaveBeenCalledTimes(1);
});

test('online: 방 화면에서 그만두면 게임 없이 허브로(안내 없음)', async () => {
  openRoom.mockResolvedValue(null);
  const { factory, goHub } = setup();
  await flush();
  expect(factory).not.toHaveBeenCalled();
  expect(goHub).toHaveBeenCalledWith();
});

test('online: 버전이 다르면 둘 다 다시 열라는 안내와 함께 허브로(방장 안내와 같은 문장)', async () => {
  openRoom.mockRejectedValue(Object.assign(new Error('version'), { reason: 'version' }));
  const { factory, goHub } = setup();
  await flush();
  expect(factory).not.toHaveBeenCalled();
  expect(goHub).toHaveBeenCalledWith('친구 앱 버전이 달라요. 둘 다 앱을 완전히 닫았다가 다시 열어 주세요');
});

test('online: 친구가 나가면(left) 친구가 나갔어요, 다른 끊김은 연결이 끊겼어요', async () => {
  for (const [why, message] of [
    ['left', '친구가 나갔어요'],
    ['timeout', '연결이 끊겼어요'],
    ['network', '연결이 끊겼어요'],
  ]) {
    const room = fakeRoom();
    openRoom.mockResolvedValue(room);
    const { teardown, goHub } = setup();
    await flush();
    room.drop(why);
    expect(goHub).toHaveBeenCalledTimes(1);
    expect(goHub).toHaveBeenCalledWith(message);
    teardown();
  }
});

test('online: 방을 잇는 중에 떠나면 signal로 그만두게 하고, 늦게 온 방은 닫는다', async () => {
  let give;
  openRoom.mockImplementation(() => new Promise((r) => (give = r)));
  const { teardown, factory } = setup();
  await flush();
  const { signal } = openRoom.mock.calls[0][1];
  expect(signal.aborted).toBe(false);
  teardown();
  expect(signal.aborted).toBe(true);
  const late = fakeRoom();
  give(late);
  await flush();
  expect(late.close).toHaveBeenCalledTimes(1);
  expect(factory).not.toHaveBeenCalled();
});

test('online: 5번 들어갔다 나와도 방은 모두 닫힌다, solo는 방 화면을 띄우지 않는다', async () => {
  const rooms = [];
  openRoom.mockImplementation(async () => {
    const r = fakeRoom();
    rooms.push(r);
    return r;
  });
  for (let i = 0; i < 5; i++) {
    const { teardown } = setup();
    await flush();
    teardown();
  }
  expect(rooms).toHaveLength(5);
  expect(rooms.every((r) => r.close.mock.calls.length === 1)).toBe(true);

  openRoom.mockClear();
  const { factory, teardown } = setup('solo');
  await flush();
  expect(openRoom).not.toHaveBeenCalled();
  expect(factory.mock.calls[0][0].room).toBeUndefined();
  teardown();
});

test('정리: 게임 dispose가 실패해도 대화·방·juice·ui·GPU 자원·engine·터치 층을 순서대로 하나씩 정리한다', async () => {
  const room = fakeRoom();
  room.close = vi.fn(() => made.order.push('room'));
  openRoom.mockResolvedValue(room);
  const { teardown, disposeGame } = setup();
  await flush();
  disposeGame.mockImplementation(() => {
    throw new Error('boom');
  });
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => teardown()).not.toThrow();
  expect(disposeGame).toHaveBeenCalledTimes(1);
  expect(room.close).toHaveBeenCalledTimes(1);
  for (const name of ['talk', 'juice', 'ui', 'engine', 'touch']) expect(made[name].dispose).toHaveBeenCalledTimes(1);
  expect(releaseGpu).toHaveBeenCalledTimes(1);
  expect(made.order).toEqual(['talk', 'room', 'juice', 'ui', 'gpu', 'engine', 'touch']);
  expect(error).toHaveBeenCalledTimes(1);
  error.mockRestore();
  // 두 번 불러도 다시 정리하지 않는다
  teardown();
  expect(room.close).toHaveBeenCalledTimes(1);
});

test('online: 방이 이어지면 대화 버튼을 띄우고, 혼자 하기에는 띄우지 않는다', async () => {
  const room = fakeRoom();
  openRoom.mockResolvedValue(room);
  const online = setup();
  await flush();
  expect(createTalk).toHaveBeenCalledTimes(1);
  expect(createTalk.mock.calls[0][1]).toBe(room);
  online.teardown();
  expect(made.talk.dispose).toHaveBeenCalledTimes(1);

  createTalk.mockClear();
  const solo = setup('solo');
  await flush();
  expect(createTalk).not.toHaveBeenCalled();
  solo.teardown();
});

test('online: 대화 버튼을 못 만들어도 게임은 뜬다', async () => {
  openRoom.mockResolvedValue(fakeRoom());
  createTalk.mockImplementationOnce(() => {
    throw new Error('no dom');
  });
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { factory, goHub, teardown } = setup();
  await flush();
  expect(factory).toHaveBeenCalledTimes(1);
  expect(goHub).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalledTimes(1);
  error.mockRestore();
  teardown();
});
