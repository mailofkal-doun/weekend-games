import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import { hostRoom, joinRoom } from '../src/kit/net/room.js';
import { isValidCode, peerIdFor } from '../src/kit/net/roomcode.js';

const APP = '0.1.3';

/**
 * 가짜 신호 서버 + Peer. 메시지는 마이크로태스크로 건너간다.
 * conn.dead = true면 그 연결은 아무것도 건네지 않는다(망이 끊긴 것처럼, 닫힘도 건너가지 않음).
 */
function fakeNet() {
  const ids = new Map();
  const peers = [];
  let n = 0;
  class Emitter {
    constructor() {
      this.ls = new Map();
    }
    on(ev, fn) {
      if (!this.ls.has(ev)) this.ls.set(ev, new Set());
      this.ls.get(ev).add(fn);
      return this;
    }
    off(ev, fn) {
      this.ls.get(ev)?.delete(fn);
      return this;
    }
    emit(ev, ...args) {
      for (const fn of [...(this.ls.get(ev) ?? [])]) fn(...args);
    }
  }
  class Conn extends Emitter {
    constructor() {
      super();
      this.open = false;
      this.dead = false;
      this.sent = [];
      this.other = null;
    }
    send(s) {
      this.sent.push(s);
      if (!this.open || this.dead) return;
      const o = this.other;
      queueMicrotask(() => o.open && o.emit('data', s));
    }
    close() {
      if (!this.open) return;
      this.open = false;
      this.emit('close');
      const o = this.other;
      if (!this.dead) queueMicrotask(() => o.close());
    }
    types() {
      return this.sent.map((s) => JSON.parse(s).t);
    }
  }
  class Peer extends Emitter {
    constructor(id, options) {
      super();
      this.wanted = id ?? `rnd-${++n}`;
      this.options = options;
      this.destroyed = false;
      this.conns = [];
      peers.push(this);
      queueMicrotask(() => {
        if (this.destroyed) return;
        if (ids.has(this.wanted)) {
          this.emit('error', { type: 'unavailable-id' });
          return;
        }
        this.id = this.wanted;
        ids.set(this.id, this);
        this.emit('open', this.id);
      });
    }
    connect(id, opts) {
      const a = new Conn();
      a.opts = opts;
      this.conns.push(a);
      queueMicrotask(() => {
        const host = ids.get(id);
        if (!host) {
          this.emit('error', { type: 'peer-unavailable' });
          return;
        }
        const b = new Conn();
        // PeerJS: 받는 쪽 연결의 직렬화는 상대가 보낸 제안을 따른다. 지정하지 않으면 binary
        b.serialization = opts?.serialization ?? 'binary';
        host.conns.push(b);
        a.other = b;
        b.other = a;
        a.open = true;
        b.open = true;
        host.emit('connection', b);
        b.emit('open');
        a.emit('open');
      });
      return a;
    }
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      if (ids.get(this.id) === this) ids.delete(this.id);
      for (const c of this.conns) c.close();
    }
  }
  return { Peer, peers };
}

/** 구독 수를 세는 AbortSignal 대용 */
function fakeSignal() {
  const ls = new Set();
  return {
    aborted: false,
    addEventListener: (ev, fn) => ls.add(fn),
    removeEventListener: (ev, fn) => ls.delete(fn),
    abort() {
      this.aborted = true;
      for (const fn of [...ls]) fn();
    },
    get listeners() {
      return ls.size;
    },
  };
}

let net;
beforeEach(() => {
  vi.useFakeTimers();
  net = fakeNet();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const host = (opts = {}) => hostRoom({ appVersion: APP, onJoinRequest: async () => true, PeerClass: net.Peer, ...opts });
const join = (code, opts = {}) => joinRoom(code, { appVersion: APP, PeerClass: net.Peer, ...opts });

async function pair() {
  const asks = vi.fn(async () => true);
  const { code, room: h } = await host({ onJoinRequest: asks });
  const g = await join(code);
  return { code, h, g, asks };
}

test('hello → 수락: 양쪽 방이 생기고 게임 메시지만 onMessage로, ping은 1초마다', async () => {
  const { code, h, g, asks } = await pair();
  expect(isValidCode(code)).toBe(true);
  expect(net.peers[0].wanted).toBe(peerIdFor(code));
  expect(asks).toHaveBeenCalledTimes(1);
  expect(h.role).toBe('host');
  expect(g.role).toBe('guest');
  const guestConn = net.peers[1].conns[0];
  expect(guestConn.opts).toEqual({ serialization: 'raw', reliable: true });
  expect(guestConn.types()[0]).toBe('hello');

  const toHost = [];
  const toGuest = [];
  h.onMessage((m) => toHost.push(m));
  const off = g.onMessage((m) => toGuest.push(m));
  g.send({ t: 'pos', x: 1 });
  h.send({ t: 'start' });
  await vi.advanceTimersByTimeAsync(2500);
  expect(toHost).toEqual([{ t: 'pos', x: 1 }]);
  expect(toGuest).toEqual([{ t: 'start' }]);
  expect(guestConn.types().filter((t) => t === 'ping')).toHaveLength(2);
  expect(net.peers[0].conns[0].types().filter((t) => t === 'ping')).toHaveLength(2);

  off();
  h.send({ t: 'start' });
  await vi.advanceTimersByTimeAsync(0);
  expect(toGuest).toHaveLength(1);

  // 받은 값이 JSON이 아니거나 모르는 종류면 버린다
  net.peers[1].conns[0].send('garbage');
  net.peers[1].conns[0].send('{"t":"zzz"}');
  await vi.advanceTimersByTimeAsync(0);
  expect(toHost).toHaveLength(1);
  h.close();
  g.close();
});

test('기다리는 중 버전이 다른 손님: 손님만 version으로 실패, 방장은 onRefuse(version)로 알고 맞는 손님을 받는다', async () => {
  const asks = vi.fn(async () => true);
  const refused = vi.fn();
  const { code, room: h } = await host({ onJoinRequest: asks, onRefuse: refused });
  const closed = vi.fn();
  h.onClose(closed);
  await expect(join(code, { appVersion: '0.1.2' })).rejects.toMatchObject({ reason: 'version' });
  expect(refused).toHaveBeenCalledTimes(1);
  expect(refused).toHaveBeenCalledWith('version');
  expect(asks).not.toHaveBeenCalled();
  const old = net.peers[0].conns[0];
  expect(old.types()).toEqual(['reject']);
  expect(JSON.parse(old.sent[0]).reason).toBe('version');
  await vi.advanceTimersByTimeAsync(1000);
  expect(old.open).toBe(false);
  expect(closed).not.toHaveBeenCalled();
  expect(net.peers[0].destroyed).toBe(false);

  const g = await join(code);
  expect(g.role).toBe('guest');
  expect(asks).toHaveBeenCalledTimes(1);
  expect(refused).toHaveBeenCalledTimes(1);
  h.close();
  await vi.advanceTimersByTimeAsync(1000);
  expect(closed).not.toHaveBeenCalled();
  expect(net.peers.every((p) => p.destroyed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test('같이 하는 중 버전이 다른 두 번째 손님: 그 손님만 version으로 돌려보내고 하던 방은 그대로', async () => {
  const { code, h, g, asks } = await pair();
  const hc = vi.fn();
  const gc = vi.fn();
  h.onClose(hc);
  g.onClose(gc);
  await expect(join(code, { appVersion: '0.1.2' })).rejects.toMatchObject({ reason: 'version' });
  expect(asks).toHaveBeenCalledTimes(1);
  const stray = net.peers[0].conns[1];
  expect(stray.types()).toEqual(['reject']);
  expect(JSON.parse(stray.sent[0]).reason).toBe('version');

  const toGuest = [];
  g.onMessage((m) => toGuest.push(m));
  h.send({ t: 'start' });
  await vi.advanceTimersByTimeAsync(5000);
  expect(toGuest).toEqual([{ t: 'start' }]);
  expect(hc).not.toHaveBeenCalled();
  expect(gc).not.toHaveBeenCalled();
  expect(net.peers[0].destroyed).toBe(false);
  h.close();
  g.close();
  await vi.advanceTimersByTimeAsync(1000);
  expect(net.peers.every((p) => p.destroyed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test('raw가 아닌 연결은 데이터를 받기 전에 바로 닫고, 방장 방은 그대로', async () => {
  const asks = vi.fn(async () => true);
  const { code, room: h } = await host({ onJoinRequest: asks });
  const closed = vi.fn();
  h.onClose(closed);
  const stray = new net.Peer();
  await vi.advanceTimersByTimeAsync(0);
  const c = stray.connect(peerIdFor(code), { serialization: 'binary' });
  await vi.advanceTimersByTimeAsync(0);
  const theirs = net.peers[0].conns[0];
  expect(theirs.serialization).toBe('binary');
  expect(theirs.open).toBe(false);
  expect(theirs.ls.get('data')?.size ?? 0).toBe(0);
  expect(theirs.sent).toEqual([]);
  c.send(JSON.stringify({ t: 'hello', v: 1, app: APP }));
  await vi.advanceTimersByTimeAsync(1000);
  expect(asks).not.toHaveBeenCalled();
  expect(closed).not.toHaveBeenCalled();

  const g = await join(code);
  expect(g.role).toBe('guest');
  stray.destroy();
  h.close();
  await vi.advanceTimersByTimeAsync(1000);
  expect(net.peers.every((p) => p.destroyed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test('연결 설정: 방장·손님 모두 STUN만 쓰고, DNS에 없는 PeerJS 기본 TURN은 넣지 않는다', async () => {
  const { h, g } = await pair();
  expect(h && g).toBeTruthy();
  expect(net.peers).toHaveLength(2);
  for (const peer of net.peers) {
    const servers = peer.options?.config?.iceServers;
    expect(servers?.length).toBeGreaterThan(0);
    const urls = servers.flatMap((s) => [].concat(s.urls));
    expect(urls.every((u) => u.startsWith('stun:'))).toBe(true);
  }
});

test('방장이 거절하면 손님은 declined로 실패, 방장 방은 그대로라 다음 손님을 받는다', async () => {
  let answer = false;
  const asks = vi.fn(async () => answer);
  const { code, room: h } = await host({ onJoinRequest: asks });
  const closed = vi.fn();
  h.onClose(closed);
  await expect(join(code)).rejects.toMatchObject({ reason: 'declined' });
  expect(closed).not.toHaveBeenCalled();
  answer = true;
  const g = await join(code);
  expect(g.role).toBe('guest');
  expect(asks).toHaveBeenCalledTimes(2);
  h.close();
  await vi.advanceTimersByTimeAsync(1000);
  expect(net.peers.every((p) => p.destroyed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test('묻는 동안 온 두 번째 손님은 busy, hello가 아니면 malformed로 돌려보낸다(방장에게 알리지 않음)', async () => {
  let answer;
  const refused = vi.fn();
  const { code, room: h } = await host({ onJoinRequest: () => new Promise((r) => (answer = r)), onRefuse: refused });
  const first = join(code);
  await vi.advanceTimersByTimeAsync(0);
  await expect(join(code)).rejects.toMatchObject({ reason: 'busy' });

  // hello 대신 다른 메시지를 보내는 연결
  const stray = new net.Peer();
  await vi.advanceTimersByTimeAsync(0);
  const c = stray.connect(peerIdFor(code), { serialization: 'raw' });
  await vi.advanceTimersByTimeAsync(0);
  c.send('{"t":"pos","x":1}');
  await vi.advanceTimersByTimeAsync(0);
  expect(stray.conns[0].other.types()).toEqual(['reject']);
  expect(JSON.parse(stray.conns[0].other.sent[0]).reason).toBe('malformed');

  answer(true);
  const g = await first;
  expect(g.role).toBe('guest');
  expect(refused).not.toHaveBeenCalled();
  stray.destroy();
  h.close();
  await vi.advanceTimersByTimeAsync(1000);
  expect(vi.getTimerCount()).toBe(0);
});

test('3초 넘게 아무것도 못 받으면 양쪽 다 onClose(timeout)', async () => {
  const { h, g } = await pair();
  const hc = vi.fn();
  const gc = vi.fn();
  h.onClose(hc);
  g.onClose(gc);
  for (const p of net.peers) for (const c of p.conns) c.dead = true;
  await vi.advanceTimersByTimeAsync(3500);
  expect(hc).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(hc).toHaveBeenCalledWith('timeout');
  expect(gc).toHaveBeenCalledWith('timeout');
  expect(net.peers.every((p) => p.destroyed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test('ping이 오가면 끊기지 않고, 화면이 멈췄다 돌아온 첫 틱은 봐준다', async () => {
  const { h, g } = await pair();
  const hc = vi.fn();
  h.onClose(hc);
  await vi.advanceTimersByTimeAsync(10000);
  expect(hc).not.toHaveBeenCalled();
  // 방장 쪽 타이머가 5초 늦게 돈 것처럼: 시계만 5초 앞으로
  vi.setSystemTime(Date.now() + 5000);
  await vi.advanceTimersByTimeAsync(1000);
  expect(hc).not.toHaveBeenCalled();
  h.close();
  g.close();
});

test('close: bye를 보내고 Peer를 없앤다. 상대는 onClose(left), 직접 닫은 쪽은 부르지 않는다', async () => {
  const { h, g } = await pair();
  const hc = vi.fn();
  const gc = vi.fn();
  h.onClose(hc);
  g.onClose(gc);
  g.close();
  expect(net.peers[1].conns[0].types().at(-1)).toBe('bye');
  expect(net.peers[1].destroyed).toBe(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(hc).toHaveBeenCalledWith('left');
  expect(hc).toHaveBeenCalledTimes(1);
  expect(gc).not.toHaveBeenCalled();
  expect(net.peers[0].destroyed).toBe(true);
  expect(() => g.send({ t: 'pos' })).not.toThrow();
  g.close();

  // 끝난 뒤 onClose를 달면 바로 이유를 받는다(직접 닫은 쪽은 받지 않음)
  const late = vi.fn();
  h.onClose(late);
  expect(late).toHaveBeenCalledWith('left');
  const lateG = vi.fn();
  g.onClose(lateG);
  expect(lateG).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

test('코드가 이미 쓰이면(unavailable-id) 새 코드로 다시, 5번 다 막히면 nocode', async () => {
  const taken = new net.Peer(peerIdFor('1234'));
  await vi.advanceTimersByTimeAsync(0);
  vi.spyOn(Math, 'random').mockReturnValueOnce(0.1234).mockReturnValueOnce(0.1234).mockReturnValueOnce(0.5678);
  const { code, room } = await host();
  expect(code).toBe('5678');
  expect(net.peers.filter((p) => p.destroyed)).toHaveLength(2);
  room.close();

  vi.spyOn(Math, 'random').mockReturnValue(0.1234);
  await expect(host()).rejects.toMatchObject({ reason: 'nocode' });
  taken.destroy();
  expect(net.peers.every((p) => p.destroyed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test('없는 방이면 notfound, 잘못된 코드는 Peer를 만들지 않고 notfound', async () => {
  await expect(join('0420')).rejects.toMatchObject({ reason: 'notfound' });
  expect(net.peers[0].destroyed).toBe(true);
  await expect(join('42')).rejects.toMatchObject({ reason: 'notfound' });
  expect(net.peers).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(0);
});

test('취소(signal): 여는 중이든 기다리는 중이든 Peer를 없애고 aborted, 구독도 푼다', async () => {
  const s1 = fakeSignal();
  const opening = host({ signal: s1 });
  s1.abort();
  await expect(opening).rejects.toMatchObject({ reason: 'aborted' });
  expect(net.peers[0].destroyed).toBe(true);
  expect(s1.listeners).toBe(0);

  const { code, room: h } = await host({ onJoinRequest: () => new Promise(() => {}) });
  const s2 = fakeSignal();
  const joining = join(code, { signal: s2 });
  await vi.advanceTimersByTimeAsync(0);
  s2.abort();
  await expect(joining).rejects.toMatchObject({ reason: 'aborted' });
  expect(net.peers[2].destroyed).toBe(true);
  expect(s2.listeners).toBe(0);

  const s3 = fakeSignal();
  s3.aborted = true;
  await expect(join(code, { signal: s3 })).rejects.toMatchObject({ reason: 'aborted' });
  h.close();
  expect(net.peers.every((p) => p.destroyed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test('방장이 묻는 사이 손님이 나갔는데 수락하면 방장 방은 left로 끝난다', async () => {
  let answer;
  const { code, room: h } = await host({ onJoinRequest: () => new Promise((r) => (answer = r)) });
  const closed = vi.fn();
  h.onClose(closed);
  const s = fakeSignal();
  const joining = join(code, { signal: s });
  await vi.advanceTimersByTimeAsync(0);
  s.abort();
  await expect(joining).rejects.toMatchObject({ reason: 'aborted' });
  await vi.advanceTimersByTimeAsync(0);
  answer(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(closed).toHaveBeenCalledWith('left');
  expect(net.peers.every((p) => p.destroyed)).toBe(true);
});

test('묻는 사이 손님이 나가면 onJoinRequest의 signal이 abort되고, 거절로 답하면 다음 손님을 받는다', async () => {
  const asked = [];
  const { code, room: h } = await host({
    onJoinRequest: ({ signal }) =>
      new Promise((answer) => {
        asked.push(signal);
        signal.addEventListener('abort', () => answer(false));
        if (asked.length === 2) answer(true);
      }),
  });
  const closed = vi.fn();
  h.onClose(closed);
  const s = fakeSignal();
  const joining = join(code, { signal: s });
  await vi.advanceTimersByTimeAsync(0);
  expect(asked).toHaveLength(1);
  expect(asked[0].aborted).toBe(false);
  s.abort();
  await expect(joining).rejects.toMatchObject({ reason: 'aborted' });
  await vi.advanceTimersByTimeAsync(0);
  expect(asked[0].aborted).toBe(true);
  expect(closed).not.toHaveBeenCalled();

  const g = await join(code);
  expect(g.role).toBe('guest');
  expect(asked[1].aborted).toBe(false);
  h.close();
  await vi.advanceTimersByTimeAsync(1000);
  expect(net.peers.every((p) => p.destroyed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test('5번 만들고 들어가고 닫아도 Peer·타이머가 남지 않는다', async () => {
  for (let i = 0; i < 5; i++) {
    const { h, g } = await pair();
    await vi.advanceTimersByTimeAsync(1500);
    if (i % 2) h.close();
    else g.close();
    await vi.advanceTimersByTimeAsync(0);
  }
  expect(net.peers).toHaveLength(10);
  expect(net.peers.every((p) => p.destroyed)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});
