import { RULES, ITEMS } from './rules.js';

/**
 * 체스 각자 폰. 방장이 규칙·시간·시드·색을 정해 setup을 보내고, 그 뒤로는 서로 둔 수와 쓴 아이템만 주고받는다.
 * 받은 값은 모양만 여기서 거르고, 둘 수 있는 수인지는 받는 쪽이 규칙(legalMoves·useItem)으로 다시 확인한다.
 * 손님은 게임 화면이 준비되면 ready를 보낸다. 방장은 ready를 받은 뒤에만 setup을 보낸다(먼저 보내면 손님이 놓친다).
 */

const CLOCKS = [0, 3, 5, 10];
const PROMOS = ['Q', 'R', 'B', 'N'];
const MAX_LEFT = 10 * 60000;

const isSq = (v) => Number.isInteger(v) && v >= 0 && v < 64;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function readSetup(msg) {
  if (!RULES.includes(msg?.rules) || !CLOCKS.includes(msg.clock)) return null;
  if (!Number.isInteger(msg.seed) || msg.seed < 0 || msg.seed > 0xffffffff) return null;
  if (msg.hostColor !== 'w' && msg.hostColor !== 'b') return null;
  return { rules: msg.rules, clock: msg.clock, seed: msg.seed, hostColor: msg.hostColor };
}

/** {from, to, promo?} 와 남은 시간(ms, 없으면 null) */
export function readMove(msg) {
  if (!isSq(msg?.from) || !isSq(msg.to)) return null;
  if (msg.promo !== undefined && !PROMOS.includes(msg.promo)) return null;
  const move = { from: msg.from, to: msg.to };
  if (msg.promo) move.promo = msg.promo;
  const left = Number.isFinite(msg.left) ? clamp(msg.left, 0, MAX_LEFT) : null;
  return { move, left };
}

/** useItem에 넘길 action. 모르는 아이템이나 칸·id가 이상하면 null */
export function readItem(msg) {
  const item = msg?.item;
  if (!ITEMS.includes(item)) return null;
  if (item === 'again') return { item };
  if (item === 'shield') return isSq(msg.sq) ? { item, sq: msg.sq } : null;
  if (item === 'revive') return Number.isInteger(msg.id) && msg.id >= 0 && msg.id < 64 && isSq(msg.sq) ? { item, id: msg.id, sq: msg.sq } : null;
  if (item === 'swap') return isSq(msg.a) && isSq(msg.b) ? { item, a: msg.a, b: msg.b } : null;
  return null;
}

/** handlers: onReady(), onSetup(setup), onMove(move, left), onItem(action), onResign(), onTimeup() */
export function createChessLink(room, handlers) {
  const host = room.role === 'host';
  const off = room.onMessage((msg) => {
    if (msg.t === 'ready' && host) handlers.onReady?.();
    else if (msg.t === 'setup' && !host) {
      const s = readSetup(msg);
      if (s) handlers.onSetup?.(s);
    } else if (msg.t === 'move') {
      const r = readMove(msg);
      if (r) handlers.onMove?.(r.move, r.left);
    } else if (msg.t === 'item') {
      const a = readItem(msg);
      if (a) handlers.onItem?.(a);
    } else if (msg.t === 'resign') handlers.onResign?.();
    else if (msg.t === 'timeup') handlers.onTimeup?.();
  });

  return {
    host,
    sendReady: () => room.send({ t: 'ready' }),
    sendSetup: (s) => room.send({ t: 'setup', rules: s.rules, clock: s.clock, seed: s.seed, hostColor: s.hostColor }),
    sendMove(move, left) {
      const msg = { t: 'move', from: move.from, to: move.to };
      if (move.promo) msg.promo = move.promo;
      if (Number.isFinite(left)) msg.left = Math.round(left);
      room.send(msg);
    },
    sendItem: (action) => room.send({ t: 'item', ...action }),
    sendResign: () => room.send({ t: 'resign' }),
    sendTimeup: () => room.send({ t: 'timeup' }),
    dispose: off,
  };
}
