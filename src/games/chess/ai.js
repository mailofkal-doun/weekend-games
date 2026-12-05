import { PIECE_VALUE, legalMoves, itemTargets, dangerSquares, _pos, _gen, _make, _unmake, _attacked } from './rules.js';

/**
 * 컴퓨터 상대. 알파베타 탐색 + 기물 점수 + 칸 점수. 아이템은 탐색에 넣지 않는다(막힌 수는 방패만 깨는 수로 계산).
 * easy: 1수 앞 + 흔들기(가끔 엉뚱한 수), normal: 2수 앞, hard: 3수 앞 + 잡는 수 끝까지 보기.
 * 쉬운·아이템 규칙에서는 킹을 잡으면 이긴 것으로 보고, 내 킹을 잡히게 두는 수는 피한다.
 */

export const LEVELS = ['easy', 'normal', 'hard'];

const DEPTH = { easy: 1, normal: 2, hard: 3 };
const VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
const ORDER = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 100 };
const MATE = 100000;
const WON = MATE - 1000;
const INF = MATE * 2;
const Q_DEPTH = 6;
const TIME_MS = 600;
const EASY_NOISE = 100;
const EASY_RANDOM = 0.15;
const EASY_SKIP_ITEM = 0.5;

// 칸 점수(백 기준, a1=0). 흑은 s ^ 56으로 뒤집어 읽는다
const PST = { P: [], N: [], B: [], R: [], Q: [], K: [] };
for (let s = 0; s < 64; s++) {
  const f = s & 7;
  const r = s >> 3;
  const ring = Math.min(f, 7 - f, r, 7 - r);
  const mid = f >= 2 && f <= 5;
  PST.P.push([0, 0, 5, 12, 22, 35, 60, 0][r] + (mid && r >= 2 && r <= 4 ? 8 : 0));
  PST.N.push(ring * 10 - 20);
  PST.B.push(ring * 6 - 6);
  PST.R.push(r === 6 ? 15 : 0);
  PST.Q.push(ring * 3);
  PST.K.push(r === 0 ? [5, 15, 10, 0, 0, 0, 15, 5][f] : r === 1 ? -5 : -25);
}

const other = (c) => (c === 'w' ? 'b' : 'w');

/** 차례인 쪽에서 본 점수 */
function evaluate(b, turn) {
  let s = 0;
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p) continue;
    if (p.c === 'w') s += VAL[p.t] + PST[p.t][i];
    else s -= VAL[p.t] + PST[p.t][i ^ 56];
  }
  return turn === 'w' ? s : -s;
}

function orderScore(b, m) {
  let s = 0;
  if (m.capture !== undefined) s += 1000 + (m.ep ? ORDER.P : ORDER[b[m.to].t]) * 10 - ORDER[b[m.from].t];
  if (m.promo) s += 500 + ORDER[m.promo];
  return s;
}

/** 잡는 수·승진을 앞으로(같은 점수는 원래 순서 유지) */
function sortMoves(b, moves) {
  const sc = moves.map((m) => orderScore(b, m));
  for (let i = 1; i < moves.length; i++) {
    const m = moves[i];
    const v = sc[i];
    let j = i - 1;
    while (j >= 0 && sc[j] < v) {
      moves[j + 1] = moves[j];
      sc[j + 1] = sc[j];
      j--;
    }
    moves[j + 1] = m;
    sc[j + 1] = v;
  }
  return moves;
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function createSearch(pos, { quiesce: useQ, deadline }) {
  const std = pos.rules === 'standard';
  const b = pos.board;
  let ticks = 0;
  let stopped = false;

  const isKingCap = (m) => m.capture !== undefined && !m.ep && b[m.to].t === 'K';

  function tick() {
    if (++ticks < 512) return;
    ticks = 0;
    if (Date.now() > deadline) stopped = true;
  }

  /** 쉬운·아이템 규칙: 차례인 쪽이 방패 없는 상대 킹을 바로 잡을 수 있으면 이긴 국면 */
  function kingHit(ply) {
    const k = pos.kings[other(pos.turn)];
    return k >= 0 && !b[k].shield && _attacked(b, k, pos.turn) ? MATE - ply : 0;
  }

  function quiesce(alpha, beta, ply, qd) {
    tick();
    const stand = evaluate(b, pos.turn);
    if (stand >= beta || qd === 0) return stand;
    if (stand > alpha) alpha = stand;
    const c = pos.turn;
    const moves = sortMoves(b, _gen(pos, [], true));
    for (const m of moves) {
      if (!std && isKingCap(m)) return MATE - ply;
      const u = _make(pos, m);
      if (std && _attacked(b, pos.kings[c], other(c))) {
        _unmake(pos, m, u);
        continue;
      }
      const s = -quiesce(-beta, -alpha, ply + 1, qd - 1);
      _unmake(pos, m, u);
      if (s >= beta) return s;
      if (s > alpha) alpha = s;
    }
    return alpha;
  }

  function leaf(alpha, beta, ply) {
    if (!std) {
      const won = kingHit(ply);
      if (won) return won;
    }
    return useQ ? quiesce(alpha, beta, ply, Q_DEPTH) : evaluate(b, pos.turn);
  }

  function negamax(depth, alpha, beta, ply) {
    if (depth === 0) return leaf(alpha, beta, ply);
    tick();
    if (stopped) return 0;
    const c = pos.turn;
    const moves = _gen(pos, [], false);
    if (!std && moves.some(isKingCap)) return MATE - ply;
    sortMoves(b, moves);
    let best = -INF;
    let any = false;
    for (const m of moves) {
      const u = _make(pos, m);
      if (std && _attacked(b, pos.kings[c], other(c))) {
        _unmake(pos, m, u);
        continue;
      }
      any = true;
      const s = -negamax(depth - 1, -beta, -alpha, ply + 1);
      _unmake(pos, m, u);
      if (s > best) best = s;
      if (s > alpha) alpha = s;
      if (alpha >= beta) break;
    }
    if (!any) return std && _attacked(b, pos.kings[c], other(c)) ? -(MATE - ply) : 0;
    return best;
  }

  /** 뿌리 수들(이미 합법)을 깊이 depth로 본다. 시간이 다 되면 null */
  function root(moves, depth) {
    let alpha = -INF;
    let best = null;
    for (const m of moves) {
      const u = _make(pos, m);
      const s = -negamax(depth - 1, -INF, -alpha, 1);
      _unmake(pos, m, u);
      if (stopped) return null;
      if (best === null || s > alpha) {
        alpha = s;
        best = m;
      }
    }
    return { move: best, score: alpha };
  }

  /** 1수 앞 점수(흔들기 전) */
  function shallow(m) {
    const u = _make(pos, m);
    const s = -leaf(-INF, INF, 1);
    _unmake(pos, m, u);
    return s;
  }

  return { root, shallow, isKingCap };
}

function pickEasy(search, moves, rng) {
  const scored = moves.map((m) => ({ m, s: search.shallow(m) }));
  const safe = scored.filter((x) => x.s > -WON);
  const pool = safe.length ? safe : scored;
  if (rng() < EASY_RANDOM) return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))].m;
  let best = pool[0];
  let bestV = -Infinity;
  for (const x of pool) {
    const v = x.s + (rng() * 2 - 1) * EASY_NOISE;
    if (v > bestV) {
      bestV = v;
      best = x;
    }
  }
  return best.m;
}

/** 둘 수를 고른다. 돌려주는 수는 legalMoves(state) 가운데 하나. 둘 수가 없으면 null */
export function chooseMove(state, { level = 'normal', rng = Math.random } = {}) {
  const moves = legalMoves(state);
  if (!moves.length) return null;
  const lv = LEVELS.includes(level) ? level : 'normal';
  const pos = _pos(state);
  const search = createSearch(pos, { quiesce: lv === 'hard', deadline: Date.now() + TIME_MS });
  if (pos.rules !== 'standard') {
    const win = moves.find(search.isKingCap);
    if (win) return win;
  }
  shuffle(moves, rng);
  if (lv === 'easy') return pickEasy(search, moves, rng);
  let order = sortMoves(pos.board, moves);
  let chosen = order[0];
  for (let d = 1; d <= DEPTH[lv]; d++) {
    const r = search.root(order, d);
    if (!r) break;
    chosen = r.move;
    order = [chosen, ...order.filter((m) => m !== chosen)];
    if (r.score >= WON) break;
  }
  return chosen;
}

const worth = (p) => (p.t === 'K' ? 100 : PIECE_VALUE[p.t]);

/**
 * 쓸 아이템을 고른다(아이템 규칙, 자기 차례, 수 두기 전). 쓸 게 없으면 null. 던지지 않는다.
 * 순서: 공격받는 가장 비싼 말(나이트 이상 또는 킹)에 방패 → 한 번 더 → 가장 비싼 잡힌 말 부활. 바꾸기는 쓰지 않는다.
 */
export function chooseItem(state, { level = 'normal', rng = Math.random } = {}) {
  try {
    const it = state.item;
    if (state.rules !== 'item' || !it || state.result || it.used) return null;
    const c = state.turn;
    if (!it.inv[c].length) return null;
    if (level === 'easy' && rng() < EASY_SKIP_ITEM) return null;
    const shieldable = itemTargets(state, 'shield');
    if (shieldable) {
      const danger = dangerSquares(state, c).filter((s) => shieldable.includes(s));
      danger.sort((x, y) => worth(state.board[y]) - worth(state.board[x]));
      if (danger.length && worth(state.board[danger[0]]) >= 3) return { item: 'shield', sq: danger[0] };
    }
    if (itemTargets(state, 'again')) return { item: 'again' };
    const ids = itemTargets(state, 'revive');
    if (ids && ids.length) {
      const pieces = state.captured[c].filter((p) => ids.includes(p.id));
      pieces.sort((x, y) => worth(y) - worth(x));
      const squares = itemTargets(state, 'revive', pieces[0].id);
      if (squares.length) {
        return { item: 'revive', id: pieces[0].id, sq: squares[Math.min(squares.length - 1, Math.floor(rng() * squares.length))] };
      }
    }
    return null;
  } catch {
    return null;
  }
}
