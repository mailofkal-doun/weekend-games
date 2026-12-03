import { encode, decode, makeHello, checkHello } from './protocol.js';
import { generateCode, isValidCode, peerIdFor, isTimedOut } from './roomcode.js';

/**
 * 각자 폰 방. PeerJS(기본 공개 신호 서버, 기본 STUN)로 폰 두 대를 바로 잇는다. peerjs는 처음 방을 열 때 받는다.
 * 방장: 코드 4자리로 Peer를 열고 손님 한 명을 받는다. 손님: 코드로 연결해 hello를 보내고 accept를 기다린다.
 * 이어진 뒤에는 양쪽이 1초마다 ping을 보내고, 3초 넘게 아무것도 못 받으면 onClose('timeout').
 * Room = {role, send(msg), onMessage(fn) → 구독 해제 함수, onClose(fn) → 구독 해제 함수, close()}
 * onClose 이유: 'left'(상대가 나감) | 'timeout' | 'network'. close()로 직접 닫으면 onClose를 부르지 않는다.
 * 방장은 버전이 다른 손님이나 raw가 아닌 연결을 그 연결만 돌려보내고, 기다리거나 하던 방은 그대로 둔다.
 * 버전이 달라 돌려보내면 방장 쪽 onRefuse('version')로 알린다.
 * onJoinRequest({signal})의 signal은 묻는 사이 그 손님이 나가면 abort된다.
 * 실패한 hostRoom/joinRoom은 reason을 단 오류로 끝난다:
 *   'version' | 'declined' | 'busy' | 'notfound' | 'nocode' | 'network' | 'timeout' | 'closed' | 'aborted' | 'unsupported'
 * PeerClass는 시험용(가짜 Peer). signal(AbortSignal)로 여는 중·기다리는 중에 그만둔다.
 */

const PING_MS = 1000;
const LIMIT_MS = 3000;
const OPEN_MS = 15000;
const JOIN_MS = 60000;
const LINGER_MS = 500;
const MAX_TRIES = 5;
const CONN_OPTS = { serialization: 'raw', reliable: true };
// PeerJS 기본 설정의 TURN(eu-0/us-0.turn.peerjs.com)은 DNS에 주소가 없어(2026-12-04 확인) 뺐다. STUN으로만 잇는다
const PEER_OPTS = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] } };
const INTERNAL = new Set(['hello', 'accept', 'reject', 'ping', 'bye']);
const REJECTS = ['version', 'declined', 'busy', 'malformed'];

function roomError(reason) {
  return Object.assign(new Error(`room: ${reason}`), { reason });
}

async function loadPeer() {
  const mod = await import('peerjs');
  return mod.Peer ?? mod.default;
}

function peerReason(err) {
  if (err?.type === 'peer-unavailable') return 'notfound';
  if (err?.type === 'browser-incompatible') return 'unsupported';
  return 'network';
}

function watchAbort(signal, fn) {
  if (!signal) return () => {};
  signal.addEventListener('abort', fn);
  return () => signal.removeEventListener('abort', fn);
}

/** 방 하나의 공통 부분: 연결 하나(conn)를 받으면 ping·끊김 판정·메시지 전달을 한다 */
function createCore(role, peer) {
  const handlers = new Set();
  const closers = new Set();
  const timers = new Set();
  let conn = null;
  let closed = false;
  let reason = null;
  let notified = false;
  let pinger = 0;
  let lastSeen = 0;
  let lastTick = 0;

  const raw = (msg) => conn?.send(encode(msg));

  function later(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  }

  /** linger: 마지막으로 보낸 reject가 건너갈 틈을 두고 Peer를 없앤다 */
  function end(why, { notify = true, linger = false } = {}) {
    if (closed) return;
    closed = true;
    reason = why;
    notified = notify;
    clearInterval(pinger);
    for (const id of timers) clearTimeout(id);
    timers.clear();
    handlers.clear();
    if (linger) setTimeout(() => peer.destroy(), LINGER_MS);
    else peer.destroy();
    const fns = [...closers];
    closers.clear();
    if (notify) for (const fn of fns) fn(why);
  }

  function tick() {
    const now = Date.now();
    const late = now - lastTick > 2 * PING_MS;
    lastTick = now;
    // 화면이 멈췄다 돌아온 틱은 그동안 쌓인 메시지를 먼저 받도록 한 번 봐준다
    if (!late && isTimedOut(lastSeen, now, LIMIT_MS)) {
      end('timeout');
      return;
    }
    raw({ t: 'ping' });
  }

  function link(c) {
    conn = c;
    lastSeen = Date.now();
    lastTick = lastSeen;
    pinger = setInterval(tick, PING_MS);
  }

  function receive(data) {
    if (closed || !conn) return;
    const msg = decode(data);
    if (!msg) return;
    lastSeen = Date.now();
    if (msg.t === 'bye') {
      end('left');
      return;
    }
    if (INTERNAL.has(msg.t)) return;
    for (const fn of [...handlers]) fn(msg);
  }

  const room = {
    role,
    send(msg) {
      if (!closed) raw(msg);
    },
    onMessage(fn) {
      handlers.add(fn);
      return () => handlers.delete(fn);
    },
    onClose(fn) {
      if (closed) {
        if (notified) fn(reason);
        return () => {};
      }
      closers.add(fn);
      return () => closers.delete(fn);
    },
    close() {
      if (closed) return;
      raw({ t: 'bye' });
      end('closed', { notify: false });
    },
  };

  return {
    room,
    link,
    receive,
    end,
    later,
    get closed() {
      return closed;
    },
    get linked() {
      return conn !== null;
    },
  };
}

/** 신호 서버에 등록되면 true, 코드가 이미 쓰이면 false. 다른 오류·시간 초과·취소면 Peer를 없애고 오류 */
function whenOpen(peer, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail('network'), OPEN_MS);
    const unwatch = watchAbort(signal, () => fail('aborted'));
    function settle() {
      clearTimeout(timer);
      unwatch();
      peer.off('open', onOpen);
      peer.off('error', onError);
    }
    function fail(why) {
      settle();
      peer.destroy();
      reject(roomError(why));
    }
    function onOpen() {
      settle();
      resolve(true);
    }
    function onError(err) {
      if (err?.type !== 'unavailable-id') {
        fail(peerReason(err));
        return;
      }
      settle();
      resolve(false);
    }
    peer.on('open', onOpen);
    peer.on('error', onError);
  });
}

function ask(onJoinRequest, signal) {
  try {
    return Promise.resolve(onJoinRequest({ signal })).then(Boolean, () => false);
  } catch {
    return Promise.resolve(false);
  }
}

/** 화면 쪽 알림. 실패해도 연결 처리는 계속한다 */
function tell(fn, ...args) {
  try {
    fn?.(...args);
  } catch {
    // 무시
  }
}

/** 방장 쪽. 손님은 한 명. 묻는 중이거나 이미 받았으면 다음 손님은 busy로 돌려보낸다 */
function hostOn(peer, appVersion, onJoinRequest, onRefuse) {
  const core = createCore('host', peer);
  let busy = false;

  function refuse(c, why) {
    c.send(encode({ t: 'reject', reason: why }));
    core.later(() => c.close(), LINGER_MS);
  }

  peer.on('connection', (c) => {
    // 직렬화는 상대 제안을 따른다. 우리 앱은 늘 raw라, 아니면 PeerJS가 데이터를 풀기 전에 바로 닫는다
    if (c.serialization !== 'raw') {
      c.close();
      return;
    }
    // new → asking → linked, 또는 gone(돌려보냄·나감)
    let state = 'new';
    const asking = new AbortController();
    c.on('data', (data) => {
      if (state === 'linked') {
        core.receive(data);
        return;
      }
      if (state !== 'new' || core.closed) return;
      state = 'gone';
      const msg = decode(data);
      const hello = msg ? checkHello(msg, appVersion) : { ok: false, reason: 'malformed' };
      if (!hello.ok) {
        // 버전이 달라도 그 손님만 돌려보낸다. 양쪽 다 앱을 다시 열라는 안내를 띄운다
        refuse(c, hello.reason);
        if (hello.reason === 'version') tell(onRefuse, hello.reason);
        return;
      }
      if (busy) {
        refuse(c, 'busy');
        return;
      }
      busy = true;
      state = 'asking';
      ask(onJoinRequest, asking.signal).then((yes) => {
        if (core.closed) return;
        if (state !== 'asking') {
          // 묻는 사이 손님이 나갔다. 수락했으면 방도 끝, 거절했으면 다음 손님을 기다린다
          busy = false;
          if (yes) core.end('left');
          return;
        }
        if (!yes) {
          busy = false;
          state = 'gone';
          refuse(c, 'declined');
          return;
        }
        state = 'linked';
        c.send(encode({ t: 'accept' }));
        core.link(c);
      });
    });
    c.on('close', () => {
      if (state === 'linked') {
        core.end('left');
      } else if (state === 'asking') {
        // 묻는 화면을 거두도록 알린다
        state = 'gone';
        asking.abort();
      }
    });
  });

  // 손님을 받기 전에 신호 서버와 끊기면 아무도 들어올 수 없다
  const lost = () => {
    if (!core.linked) core.end('network');
  };
  peer.on('disconnected', lost);
  peer.on('error', (err) => {
    if (err?.type !== 'webrtc' && err?.type !== 'peer-unavailable') lost();
  });
  return core.room;
}

/**
 * 방을 연다. 신호 서버에 코드가 등록되면 {code, room}. 손님이 hello를 보내면 onJoinRequest({signal})로 수락 여부를 묻는다.
 * onRefuse(reason): 버전이 다른 손님을 돌려보냈을 때('version')
 */
export async function hostRoom({ appVersion, onJoinRequest, onRefuse, PeerClass, signal }) {
  const Peer = PeerClass ?? (await loadPeer());
  for (let i = 0; i < MAX_TRIES; i++) {
    if (signal?.aborted) throw roomError('aborted');
    const code = generateCode();
    const peer = new Peer(peerIdFor(code), PEER_OPTS);
    if (await whenOpen(peer, signal)) return { code, room: hostOn(peer, appVersion, onJoinRequest, onRefuse) };
    peer.destroy();
  }
  throw roomError('nocode');
}

/** 코드로 방에 들어간다. 방장이 수락하면 Room */
export async function joinRoom(code, { appVersion, PeerClass, signal }) {
  if (!isValidCode(code)) throw roomError('notfound');
  const Peer = PeerClass ?? (await loadPeer());
  if (signal?.aborted) throw roomError('aborted');
  const peer = new Peer(undefined, PEER_OPTS);
  const core = createCore('guest', peer);

  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => quit('timeout'), JOIN_MS);
    const unwatch = watchAbort(signal, () => quit('aborted'));
    function settle() {
      settled = true;
      clearTimeout(timer);
      unwatch();
    }
    function quit(why) {
      if (settled) return;
      settle();
      core.end(why, { notify: false });
      reject(roomError(why));
    }

    peer.on('error', (err) => quit(peerReason(err)));
    peer.on('open', () => {
      if (settled) return;
      const c = peer.connect(peerIdFor(code), CONN_OPTS);
      if (!c) return;
      c.on('open', () => {
        if (!settled) c.send(encode(makeHello(appVersion)));
      });
      c.on('data', (data) => {
        if (settled) {
          core.receive(data);
          return;
        }
        const msg = decode(data);
        if (msg?.t === 'accept') {
          settle();
          core.link(c);
          resolve(core.room);
        } else if (msg?.t === 'reject') {
          quit(REJECTS.includes(msg.reason) ? msg.reason : 'declined');
        }
      });
      c.on('close', () => {
        if (settled) core.end('left');
        else quit('closed');
      });
    });
  });
}
