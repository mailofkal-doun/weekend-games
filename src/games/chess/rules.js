/**
 * 체스 규칙. 화면과 상관없는 순수 함수만 둔다.
 * 칸 번호는 rank*8 + file (a1=0, h1=7, a8=56). 상태는 JSON으로 그대로 보낼 수 있는 평범한 객체이고,
 * 공개 함수는 받은 상태를 고치지 않는다(화면이 무르기용으로 옛 상태를 들고 있고, 각자 폰은 수를 주고받아 다시 둔다).
 * 규칙: standard(정식 체스), easy(킹을 잡으면 끝, 캐슬링·앙파상 없음), item(easy + 상자·아이템).
 * 말(Piece): {id, c: 'w'|'b', t: 'P'|'N'|'B'|'R'|'Q'|'K', shield}. id는 한 판 내내 그대로다(승진·부활해도).
 * 수(Move): {from, to, id, promo?, capture?: 잡히는 말 id, castle?: 'K'|'Q', ep?: true, blocked?: true}
 */

export const RULES = ['standard', 'easy', 'item'];
export const ITEMS = ['shield', 'again', 'revive', 'swap'];
export const PIECE_VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FILES = 'abcdefgh';
const TYPES = 'PNBRQK';
const PROMOS = ['Q', 'R', 'B', 'N'];
const QUEEN_ONLY = ['Q'];
const INV_MAX = 3;
const MAX_BOXES = 2;
const BOX_EVERY = 4;
const BOX_FROM = 16;
const BOX_TO = 48;
const FIFTY = 100;

const other = (c) => (c === 'w' ? 'b' : 'w');
const isSq = (s) => Number.isInteger(s) && s >= 0 && s < 64;
const shade = (s) => ((s >> 3) + (s & 7)) & 1;
const lastRank = (c) => (c === 'w' ? 7 : 0);

export const sqName = (s) => FILES[s & 7] + ((s >> 3) + 1);

// 칸마다 미리 계산한 목록: 나이트·킹이 가는 칸, 8방향 직선(0~3 룩 방향, 4~7 비숍 방향)
const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KNIGHT = [];
const KING = [];
const RAYS = [];
for (let s = 0; s < 64; s++) {
  const f = s & 7;
  const r = s >> 3;
  const inside = (ff, rr) => ff >= 0 && ff < 8 && rr >= 0 && rr < 8;
  const near = (list) => list.filter(([df, dr]) => inside(f + df, r + dr)).map(([df, dr]) => (r + dr) * 8 + f + df);
  KNIGHT.push(near(JUMPS));
  KING.push(near(DIRS));
  for (const [df, dr] of DIRS) {
    const ray = [];
    for (let ff = f + df, rr = r + dr; inside(ff, rr); ff += df, rr += dr) ray.push(rr * 8 + ff);
    RAYS.push(ray);
  }
}

// 캐슬링 권리 비트 1=wK 2=wQ 4=bK 8=bQ. 그 칸의 말이 움직이거나 잡히면 해당 비트를 지운다
const CR_MASK = new Array(64).fill(15);
CR_MASK[4] = 12;
CR_MASK[7] = 14;
CR_MASK[0] = 13;
CR_MASK[60] = 3;
CR_MASK[63] = 11;
CR_MASK[56] = 7;
/** 킹이 도착하는 칸 → [룩 출발, 룩 도착] */
const CASTLE_ROOK = { 6: [7, 5], 2: [0, 3], 62: [63, 61], 58: [56, 59] };

const crOf = (k) => (k.wK ? 1 : 0) | (k.wQ ? 2 : 0) | (k.bK ? 4 : 0) | (k.bQ ? 8 : 0);
const crObj = (cr) => ({ wK: !!(cr & 1), wQ: !!(cr & 2), bK: !!(cr & 4), bQ: !!(cr & 8) });
const castleStr = (k) => (k.wK ? 'K' : '') + (k.wQ ? 'Q' : '') + (k.bK ? 'k' : '') + (k.bQ ? 'q' : '') || '-';

/** by 쪽 말이 sq 칸을 공격하는지(그 칸에 무엇이 있든) */
function attacked(b, sq, by) {
  const f = sq & 7;
  let p;
  if (by === 'w') {
    if (sq >= 8) {
      p = f > 0 ? b[sq - 9] : null;
      if (p && p.c === 'w' && p.t === 'P') return true;
      p = f < 7 ? b[sq - 7] : null;
      if (p && p.c === 'w' && p.t === 'P') return true;
    }
  } else if (sq < 56) {
    p = f > 0 ? b[sq + 7] : null;
    if (p && p.c === 'b' && p.t === 'P') return true;
    p = f < 7 ? b[sq + 9] : null;
    if (p && p.c === 'b' && p.t === 'P') return true;
  }
  for (const t of KNIGHT[sq]) {
    p = b[t];
    if (p && p.c === by && p.t === 'N') return true;
  }
  for (const t of KING[sq]) {
    p = b[t];
    if (p && p.c === by && p.t === 'K') return true;
  }
  for (let d = 0; d < 8; d++) {
    const slider = d < 4 ? 'R' : 'B';
    for (const t of RAYS[sq * 8 + d]) {
      p = b[t];
      if (!p) continue;
      if (p.c === by && (p.t === slider || p.t === 'Q')) return true;
      break;
    }
  }
  return false;
}

/**
 * 안쪽 계산용 국면. board는 상태의 배열을 복사한 것(말 객체는 공유하고 절대 고치지 않는다).
 * make/unmake는 칸만 바꿔 끼운다. 승진·방패 깨짐은 새 말 객체로 바꿔 넣는다.
 */
function posOf(state, board = state.board.slice()) {
  const kings = { w: -1, b: -1 };
  board.forEach((p, s) => {
    if (p && p.t === 'K') kings[p.c] = s;
  });
  return { board, turn: state.turn, cr: crOf(state.castling), ep: state.ep, rules: state.rules, kings };
}

function addTarget(out, from, to, p, q, shields) {
  if (shields && q.shield) out.push({ from, to, id: p.id, blocked: true });
  else out.push({ from, to, id: p.id, capture: q.id });
}

function addPromos(out, from, to, id, capture, list) {
  for (const t of list) {
    const m = { from, to, id, promo: t };
    if (capture !== undefined) m.capture = capture;
    out.push(m);
  }
}

function pawnMoves(pos, s, p, out, capsOnly) {
  const b = pos.board;
  const c = p.c;
  const dir = c === 'w' ? 8 : -8;
  const one = s + dir;
  if (one < 0 || one > 63) return;
  const promo = one >> 3 === lastRank(c);
  if (!b[one]) {
    if (promo) addPromos(out, s, one, p.id, undefined, capsOnly ? QUEEN_ONLY : PROMOS);
    else if (!capsOnly) {
      out.push({ from: s, to: one, id: p.id });
      const two = one + dir;
      if (s >> 3 === (c === 'w' ? 1 : 6) && !b[two]) out.push({ from: s, to: two, id: p.id });
    }
  }
  const f = s & 7;
  for (let k = 0; k < 2; k++) {
    const df = k === 0 ? -1 : 1;
    if (f + df < 0 || f + df > 7) continue;
    const to = one + df;
    const q = b[to];
    if (q) {
      if (q.c === c) continue;
      if (pos.rules === 'item' && q.shield) {
        if (!capsOnly) out.push({ from: s, to, id: p.id, blocked: true });
      } else if (promo) addPromos(out, s, to, p.id, q.id, capsOnly ? QUEEN_ONLY : PROMOS);
      else out.push({ from: s, to, id: p.id, capture: q.id });
    } else if (to === pos.ep && pos.rules === 'standard') {
      const v = b[to - dir];
      if (v && v.c !== c && v.t === 'P') out.push({ from: s, to, id: p.id, capture: v.id, ep: true });
    }
  }
}

function castles(pos, s, p, out) {
  const b = pos.board;
  const base = p.c === 'w' ? 0 : 56;
  const opp = other(p.c);
  const bits = p.c === 'w' ? [1, 2] : [4, 8];
  const rook = (sq) => b[sq] && b[sq].c === p.c && b[sq].t === 'R';
  if (s !== base + 4 || attacked(b, s, opp)) return;
  if (pos.cr & bits[0] && !b[base + 5] && !b[base + 6] && rook(base + 7) && !attacked(b, base + 5, opp)) {
    out.push({ from: s, to: base + 6, id: p.id, castle: 'K' });
  }
  if (pos.cr & bits[1] && !b[base + 3] && !b[base + 2] && !b[base + 1] && rook(base) && !attacked(b, base + 3, opp)) {
    out.push({ from: s, to: base + 2, id: p.id, castle: 'Q' });
  }
}

/** 차례인 쪽의 유사 합법 수(킹 안전은 보지 않음). capsOnly: 잡는 수와 퀸 승진만 */
function gen(pos, out, capsOnly) {
  const b = pos.board;
  const c = pos.turn;
  const shields = pos.rules === 'item';
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p || p.c !== c) continue;
    const t = p.t;
    if (t === 'P') {
      pawnMoves(pos, s, p, out, capsOnly);
    } else if (t === 'N' || t === 'K') {
      for (const to of (t === 'N' ? KNIGHT : KING)[s]) {
        const q = b[to];
        if (!q) {
          if (!capsOnly) out.push({ from: s, to, id: p.id });
        } else if (q.c !== c && !(capsOnly && shields && q.shield)) addTarget(out, s, to, p, q, shields);
      }
      if (t === 'K' && !capsOnly && pos.rules === 'standard') castles(pos, s, p, out);
    } else {
      const d1 = t === 'R' ? 4 : 8;
      for (let d = t === 'B' ? 4 : 0; d < d1; d++) {
        for (const to of RAYS[s * 8 + d]) {
          const q = b[to];
          if (!q) {
            if (!capsOnly) out.push({ from: s, to, id: p.id });
            continue;
          }
          if (q.c !== c && !(capsOnly && shields && q.shield)) addTarget(out, s, to, p, q, shields);
          break;
        }
      }
    }
  }
  return out;
}

/** 수를 둔다(국면을 고침). 되돌리기 정보를 돌려준다 */
function make(pos, m) {
  const b = pos.board;
  const p = b[m.from];
  const c = p.c;
  const u = { cr: pos.cr, ep: pos.ep, p, cap: null, capSq: -1 };
  pos.turn = other(c);
  pos.ep = null;
  if (m.blocked) {
    const q = b[m.to];
    u.cap = q;
    u.capSq = m.to;
    b[m.to] = { id: q.id, c: q.c, t: q.t, shield: false };
    return u;
  }
  if (m.ep) u.capSq = m.to + (c === 'w' ? -8 : 8);
  else if (b[m.to]) u.capSq = m.to;
  if (u.capSq >= 0) {
    u.cap = b[u.capSq];
    b[u.capSq] = null;
    if (u.cap.t === 'K') pos.kings[u.cap.c] = -1;
  }
  b[m.from] = null;
  b[m.to] = m.promo ? { id: p.id, c, t: m.promo, shield: p.shield } : p;
  if (p.t === 'K') {
    pos.kings[c] = m.to;
    if (m.castle) {
      const [rf, rt] = CASTLE_ROOK[m.to];
      b[rt] = b[rf];
      b[rf] = null;
    }
  } else if (p.t === 'P' && pos.rules === 'standard' && (m.to - m.from === 16 || m.from - m.to === 16)) {
    pos.ep = (m.from + m.to) >> 1;
  }
  pos.cr &= CR_MASK[m.from] & CR_MASK[m.to];
  return u;
}

function unmake(pos, m, u) {
  const b = pos.board;
  pos.turn = u.p.c;
  pos.ep = u.ep;
  pos.cr = u.cr;
  if (m.blocked) {
    b[m.to] = u.cap;
    return;
  }
  b[m.from] = u.p;
  b[m.to] = null;
  if (u.cap) {
    b[u.capSq] = u.cap;
    if (u.cap.t === 'K') pos.kings[u.cap.c] = u.capSq;
  }
  if (u.p.t === 'K') {
    pos.kings[u.p.c] = m.from;
    if (m.castle) {
      const [rf, rt] = CASTLE_ROOK[m.to];
      b[rf] = b[rt];
      b[rt] = null;
    }
  }
}

/** standard는 자기 킹을 공격받게 두는 수를 뺀다. easy·item은 유사 합법 수 그대로 */
function legal(pos) {
  const out = gen(pos, [], false);
  if (pos.rules !== 'standard') return out;
  const c = pos.turn;
  const opp = other(c);
  return out.filter((m) => {
    const u = make(pos, m);
    const ok = pos.kings[c] < 0 || !attacked(pos.board, pos.kings[c], opp);
    unmake(pos, m, u);
    return ok;
  });
}

// ai.js가 탐색에 쓰는 안쪽 함수. 공개 함수와 달리 국면을 직접 고친다
export const _pos = (state) => posOf(state);
export const _gen = gen;
export const _make = make;
export const _unmake = unmake;
export const _attacked = attacked;

/** 수 세기(perft). 탐색용 make/unmake가 공개 applyMove와 같은 수를 내는지 시험에 쓴다 */
export function _perft(state, depth) {
  const pos = posOf(state);
  const walk = (d) => {
    const moves = legal(pos);
    if (d === 1) return moves.length;
    let n = 0;
    for (const m of moves) {
      const u = make(pos, m);
      n += walk(d - 1);
      unmake(pos, m, u);
    }
    return n;
  };
  return depth < 1 ? 1 : walk(depth);
}

/** 32비트 시드 난수(mulberry32). 상태는 item.seed에 있어 두 폰이 같은 수를 두면 같은 상자가 나온다 */
function rand(it) {
  it.seed = (it.seed + 0x6d2b79f5) >>> 0;
  let t = it.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const clonePiece = (p) => p && { id: p.id, c: p.c, t: p.t, shield: p.shield };

function cloneState(s) {
  const it = s.item;
  return {
    rules: s.rules,
    board: s.board.map(clonePiece),
    turn: s.turn,
    castling: { ...s.castling },
    ep: s.ep,
    halfmove: s.halfmove,
    fullmove: s.fullmove,
    ply: s.ply,
    captured: { w: s.captured.w.map(clonePiece), b: s.captured.b.map(clonePiece) },
    keys: s.keys.slice(),
    item: it && { seed: it.seed, boxes: it.boxes.slice(), inv: { w: it.inv.w.slice(), b: it.inv.b.slice() }, extra: it.extra, used: it.used },
    result: s.result && { ...s.result },
  };
}

/** 기물 부족 무승부. easy·item은 K 대 K만 */
function deadDraw(state) {
  const rest = [];
  state.board.forEach((p, s) => {
    if (p && p.t !== 'K') rest.push([p, s]);
  });
  if (!rest.length) return true;
  if (state.rules !== 'standard') return false;
  if (rest.length === 1) return rest[0][0].t === 'B' || rest[0][0].t === 'N';
  if (rest.length !== 2) return false;
  const [[p, s], [q, t]] = rest;
  return p.t === 'B' && q.t === 'B' && p.c !== q.c && shade(s) === shade(t);
}

/** 차례인 쪽 기준으로 끝났는지 본다. keys 마지막이 지금 국면이다 */
function judge(state) {
  if (!legal(posOf(state)).length) {
    if (state.rules === 'standard' && inCheck(state, state.turn)) return { winner: other(state.turn), reason: 'checkmate' };
    return { winner: null, reason: 'stalemate' };
  }
  if (deadDraw(state)) return { winner: null, reason: 'material' };
  if (state.halfmove >= FIFTY) return { winner: null, reason: 'fifty' };
  const key = state.keys[state.keys.length - 1];
  if (state.keys.filter((k) => k === key).length >= 3) return { winner: null, reason: 'repetition' };
  return null;
}

export function createGame({ rules = 'standard', seed = 1 } = {}) {
  return fromFen(START, { rules, seed });
}

/** 시험·디버그용. 말 id는 a1부터 h8까지 칸 순서로 0, 1, 2…를 준다. easy·item은 캐슬링·앙파상을 지운다 */
export function fromFen(fen, { rules = 'standard', seed = 1 } = {}) {
  if (!RULES.includes(rules)) throw new Error(`chess: unknown rules ${rules}`);
  if (typeof fen !== 'string') throw new Error('chess: fen must be a string');
  const [place = '', turn = 'w', cast = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
  const rows = place.split('/');
  if (rows.length !== 8) throw new Error('chess: bad fen board');
  const board = new Array(64).fill(null);
  rows.forEach((row, i) => {
    const r = 7 - i;
    let f = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') {
        f += Number(ch);
        continue;
      }
      const t = ch.toUpperCase();
      if (!TYPES.includes(t) || f > 7) throw new Error('chess: bad fen board');
      board[r * 8 + f] = { id: 0, c: ch === t ? 'w' : 'b', t, shield: false };
      f += 1;
    }
    if (f !== 8) throw new Error('chess: bad fen board');
  });
  let id = 0;
  const kings = { w: 0, b: 0 };
  board.forEach((p, s) => {
    if (!p) return;
    p.id = id++;
    if (p.t === 'K') kings[p.c] += 1;
    if (p.t === 'P' && s >> 3 === lastRank(p.c)) throw new Error('chess: pawn on last rank');
  });
  if (kings.w !== 1 || kings.b !== 1) throw new Error('chess: need one king each');
  if (turn !== 'w' && turn !== 'b') throw new Error('chess: bad fen turn');
  if (!/^(-|K?Q?k?q?)$/.test(cast) || cast === '') throw new Error('chess: bad fen castling');
  const std = rules === 'standard';
  const at = (s, c, t) => board[s] && board[s].c === c && board[s].t === t;
  const castling = {
    wK: std && cast.includes('K') && at(4, 'w', 'K') && at(7, 'w', 'R'),
    wQ: std && cast.includes('Q') && at(4, 'w', 'K') && at(0, 'w', 'R'),
    bK: std && cast.includes('k') && at(60, 'b', 'K') && at(63, 'b', 'R'),
    bQ: std && cast.includes('q') && at(60, 'b', 'K') && at(56, 'b', 'R'),
  };
  let epSq = null;
  if (ep !== '-') {
    epSq = FILES.indexOf(ep[0]) + (Number(ep[1]) - 1) * 8;
    if (ep.length !== 2 || !isSq(epSq) || FILES.indexOf(ep[0]) < 0) throw new Error('chess: bad fen en passant');
    if (!std) epSq = null;
  }
  const halfmove = Number(half);
  const fullmove = Number(full);
  if (!Number.isInteger(halfmove) || halfmove < 0 || !Number.isInteger(fullmove) || fullmove < 1) {
    throw new Error('chess: bad fen counters');
  }
  const state = {
    rules,
    board,
    turn,
    castling,
    ep: epSq,
    halfmove,
    fullmove,
    ply: (fullmove - 1) * 2 + (turn === 'b' ? 1 : 0),
    captured: { w: [], b: [] },
    keys: [],
    item: rules === 'item' ? { seed: Number(seed) >>> 0, boxes: [], inv: { w: [], b: [] }, extra: false, used: false } : null,
    result: null,
  };
  state.keys = [positionKey(state)];
  state.result = judge(state);
  return state;
}

export function toFen(state) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let row = '';
    let gap = 0;
    for (let f = 0; f < 8; f++) {
      const p = state.board[r * 8 + f];
      if (!p) {
        gap += 1;
        continue;
      }
      if (gap) row += gap;
      gap = 0;
      row += p.c === 'w' ? p.t : p.t.toLowerCase();
    }
    if (gap) row += gap;
    rows.push(row);
  }
  const ep = state.ep === null ? '-' : sqName(state.ep);
  return [rows.join('/'), state.turn, castleStr(state.castling), ep, state.halfmove, state.fullmove].join(' ');
}

/** 같은 국면 판정용 문자열. 앙파상 칸은 실제로 잡을 수 있을 때만 넣는다. item은 방패·상자·가방도 넣는다 */
export function positionKey(state) {
  let k = '';
  for (const p of state.board) k += p ? (p.c === 'w' ? p.t : p.t.toLowerCase()) + (p.shield ? '*' : '') : '.';
  const ep = state.ep !== null && legal(posOf(state)).some((m) => m.ep) ? sqName(state.ep) : '-';
  k += ` ${state.turn} ${castleStr(state.castling)} ${ep}`;
  const it = state.item;
  if (it) {
    const boxes = [...it.boxes].sort((a, b) => a - b).join(',');
    k += ` ${boxes} ${[...it.inv.w].sort().join(',')}/${[...it.inv.b].sort().join(',')}${it.extra ? ' x' : ''}`;
  }
  return k;
}

/** from을 주면 그 칸 말의 수만. 끝난 판은 [] */
export function legalMoves(state, from) {
  const all = from === undefined || from === null;
  if (!all && !isSq(from)) throw new Error('chess: bad square');
  if (state.result) return [];
  const moves = legal(posOf(state));
  return all ? moves : moves.filter((m) => m.from === from);
}

/** 네트워크에서 온 수도 받는다. from/to/promo만 보고 나머지 필드는 무시한다 */
function readMove(move) {
  if (!move || typeof move !== 'object') throw new Error('chess: move must be an object');
  const { from, to } = move;
  if (!isSq(from) || !isSq(to)) throw new Error('chess: bad square');
  const promo = move.promo ?? undefined;
  if (promo !== undefined && !PROMOS.includes(promo)) throw new Error('chess: bad promotion');
  return { from, to, promo };
}

function spawnBox(state, events) {
  const it = state.item;
  const free = [];
  for (let s = BOX_FROM; s < BOX_TO; s++) if (!state.board[s] && !it.boxes.includes(s)) free.push(s);
  if (!free.length) return;
  const at = free[Math.floor(rand(it) * free.length)];
  it.boxes.push(at);
  events.push({ type: 'box', at });
}

/**
 * 수를 둔다. 막힌 수(blocked)는 방패만 깨지고 공격한 말은 제자리에 있어서 move 이벤트 없이 block만 낸다.
 * 이벤트 순서: move, capture, castle, promote, block, pickup, extra, box, check, end
 */
export function applyMove(state, move) {
  if (state.result) throw new Error('chess: game is over');
  const want = readMove(move);
  const next = cloneState(state);
  const pos = posOf(next, next.board);
  const m = legal(pos).find((x) => x.from === want.from && x.to === want.to && x.promo === want.promo);
  if (!m) throw new Error(`chess: illegal move ${sqName(want.from)}${sqName(want.to)}`);
  const c = state.turn;
  const events = [];
  const u = make(pos, m);
  let kingTaken = false;
  if (m.blocked) {
    events.push({ type: 'block', id: u.cap.id, attacker: m.id });
  } else {
    events.push({ type: 'move', id: m.id, from: m.from, to: m.to });
    if (u.cap) {
      next.captured[u.cap.c].push(u.cap);
      events.push({ type: 'capture', id: u.cap.id, at: u.capSq });
      kingTaken = u.cap.t === 'K';
    }
    if (m.castle) {
      const [rf, rt] = CASTLE_ROOK[m.to];
      events.push({ type: 'castle', id: next.board[rt].id, from: rf, to: rt });
    }
    if (m.promo) events.push({ type: 'promote', id: m.id, t: m.promo });
  }
  next.halfmove = !m.blocked && (u.p.t === 'P' || u.cap) ? 0 : next.halfmove + 1;
  next.castling = crObj(pos.cr);
  next.ep = pos.ep;
  next.ply += 1;
  let turn = other(c);
  const it = next.item;
  if (it) {
    const extra = it.extra;
    it.used = false;
    it.extra = false;
    if (!kingTaken) {
      const box = m.blocked ? -1 : it.boxes.indexOf(m.to);
      if (box >= 0) {
        it.boxes.splice(box, 1);
        const got = ITEMS[Math.floor(rand(it) * ITEMS.length)];
        const item = it.inv[c].length < INV_MAX ? got : null;
        if (item) it.inv[c].push(item);
        events.push({ type: 'pickup', c, item, at: m.to });
      }
      if (extra) {
        turn = c;
        events.push({ type: 'extra', c });
      }
      if (next.ply % BOX_EVERY === 0 && it.boxes.length < MAX_BOXES) spawnBox(next, events);
    }
  }
  next.turn = turn;
  if (c === 'b' && turn === 'w') next.fullmove += 1;
  const key = positionKey(next);
  if (next.halfmove === 0) next.keys = [key];
  else next.keys.push(key);
  const result = kingTaken ? { winner: c, reason: 'king' } : judge(next);
  if (!kingTaken && inCheck(next, turn)) events.push({ type: 'check', c: turn });
  if (result) {
    next.result = result;
    events.push({ type: 'end', result: { ...result } });
  }
  return { state: next, events };
}

/** 부활할 수 있는 칸: 폰은 자기 2번째 줄, 나머지는 자기 맨 뒷줄의 빈칸 */
function reviveSquares(state, p) {
  const back = p.c === 'w' ? 0 : 7;
  const rank = p.t === 'P' ? back + (p.c === 'w' ? 1 : -1) : back;
  const out = [];
  for (let s = rank * 8; s < rank * 8 + 8; s++) if (!state.board[s]) out.push(s);
  return out;
}

function reviveIds(state) {
  const ids = [];
  for (const p of state.captured[state.turn]) {
    if (p.t !== 'K' && !ids.includes(p.id) && reviveSquares(state, p).length) ids.push(p.id);
  }
  return ids;
}

function canUse(state, item) {
  const it = state.item;
  return state.rules === 'item' && !!it && !state.result && !it.used && ITEMS.includes(item) && it.inv[state.turn].includes(item);
}

function ownSquares(state, c, test) {
  const out = [];
  state.board.forEach((p, s) => {
    if (p && p.c === c && test(p)) out.push(s);
  });
  return out;
}

/**
 * 아이템을 고를 수 있는 대상. 지금 못 쓰면 null.
 * shield → 방패 없는 내 말 칸, again → [], revive → 내 잡힌 말 id (pick=id면 놓을 칸),
 * swap → 내 말 칸(킹 제외) (pick=내 칸이면 상대 말 칸, 킹 제외)
 */
export function itemTargets(state, item, pick) {
  if (!canUse(state, item)) return null;
  const c = state.turn;
  const noPick = pick === undefined || pick === null;
  if (item === 'shield') return ownSquares(state, c, (p) => !p.shield);
  if (item === 'again') return [];
  if (item === 'revive') {
    const ids = reviveIds(state);
    if (noPick) return ids;
    const p = ids.includes(pick) && state.captured[c].find((q) => q.id === pick);
    return p ? reviveSquares(state, p) : [];
  }
  const mine = ownSquares(state, c, (p) => p.t !== 'K');
  const theirs = ownSquares(state, other(c), (p) => p.t !== 'K');
  if (noPick) return theirs.length ? mine : [];
  return mine.includes(pick) ? theirs : [];
}

/**
 * 내 차례에 수를 두기 전에 아이템을 쓴다. 차례는 넘어가지 않고, 한 수에 한 번만 쓸 수 있다.
 * action: {item:'shield', sq} | {item:'again'} | {item:'revive', id, sq} | {item:'swap', a, b}. c를 주면 차례와 같아야 한다.
 * 잘못된 사용은 Error를 던진다.
 */
export function useItem(state, action) {
  if (state.rules !== 'item' || !state.item) throw new Error('chess: items only in item rules');
  if (state.result) throw new Error('chess: game is over');
  if (!action || typeof action !== 'object') throw new Error('chess: bad item action');
  const c = state.turn;
  if (action.c !== undefined && action.c !== c) throw new Error('chess: not your turn');
  const name = action.item;
  if (!ITEMS.includes(name)) throw new Error('chess: unknown item');
  if (state.item.used) throw new Error('chess: item already used this move');
  if (!state.item.inv[c].includes(name)) throw new Error('chess: item not in inventory');
  const next = cloneState(state);
  const b = next.board;
  const events = [{ type: 'item', c, item: name }];
  if (name === 'shield') {
    const p = isSq(action.sq) ? b[action.sq] : null;
    if (!p || p.c !== c || p.shield) throw new Error('chess: bad shield target');
    p.shield = true;
    events.push({ type: 'shield', id: p.id });
  } else if (name === 'again') {
    next.item.extra = true;
  } else if (name === 'revive') {
    const list = next.captured[c];
    const i = Number.isInteger(action.id) ? list.findIndex((p) => p.id === action.id && p.t !== 'K') : -1;
    if (i < 0) throw new Error('chess: bad revive piece');
    const p = list[i];
    if (!reviveSquares(next, p).includes(action.sq)) throw new Error('chess: bad revive square');
    list.splice(i, 1);
    p.shield = false;
    b[action.sq] = p;
    events.push({ type: 'revive', id: p.id, at: action.sq });
  } else {
    const { a, b: sb } = action;
    const pa = isSq(a) ? b[a] : null;
    const pb = isSq(sb) ? b[sb] : null;
    if (!pa || pa.c !== c || pa.t === 'K' || !pb || pb.c === c || pb.t === 'K') throw new Error('chess: bad swap target');
    b[a] = pb;
    b[sb] = pa;
    events.push({ type: 'swap', a: { id: pa.id, from: a, to: sb }, b: { id: pb.id, from: sb, to: a } });
    for (const [p, s] of [[pa, sb], [pb, a]]) {
      if (p.t === 'P' && s >> 3 === lastRank(p.c)) {
        p.t = 'Q';
        events.push({ type: 'promote', id: p.id, t: 'Q' });
      }
    }
  }
  const inv = next.item.inv[c];
  inv.splice(inv.indexOf(name), 1);
  next.item.used = true;
  next.keys = [positionKey(next)];
  return { state: next, events };
}

function finish(state, color, reason) {
  if (state.result) return state;
  if (color !== 'w' && color !== 'b') throw new Error('chess: bad colour');
  const next = cloneState(state);
  next.result = { winner: other(color), reason };
  return next;
}

export const resign = (state, color) => finish(state, color, 'resign');
export const timeout = (state, color) => finish(state, color, 'time');

/** 그 색 킹이 공격받고 있는지. 킹이 없으면 false */
export function inCheck(state, color) {
  const k = state.board.findIndex((p) => p && p.c === color && p.t === 'K');
  return k >= 0 && attacked(state.board, k, other(color));
}

/** 상대에게 공격받는 color 말의 칸(쉬운 규칙 힌트용) */
export function dangerSquares(state, color) {
  return ownSquares(state, color, () => true).filter((s) => attacked(state.board, s, other(color)));
}

export function materialScore(state, color) {
  return state.board.reduce((sum, p) => (p && p.c === color ? sum + PIECE_VALUE[p.t] : sum), 0);
}
