import { test, expect } from 'vitest';
import {
  RULES,
  ITEMS,
  PIECE_VALUE,
  sqName,
  createGame,
  fromFen,
  toFen,
  legalMoves,
  applyMove,
  itemTargets,
  useItem,
  resign,
  timeout,
  inCheck,
  dangerSquares,
  materialScore,
  positionKey,
  _perft,
} from '../src/games/chess/rules.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const KIWIPETE = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
const POS3 = '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1';
const POS4 = 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1';

const sq = (name) => 'abcdefgh'.indexOf(name[0]) + (Number(name[1]) - 1) * 8;
const mv = (state, uci) => applyMove(state, { from: sq(uci.slice(0, 2)), to: sq(uci.slice(2, 4)), promo: uci[4] });
const types = (events) => events.map((e) => e.type);
const copy = (v) => JSON.parse(JSON.stringify(v));

function play(state, list) {
  let s = state;
  const events = [];
  for (const uci of list) {
    const r = mv(s, uci);
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}

function perft(state, depth) {
  const moves = legalMoves(state);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += perft(applyMove(state, m).state, depth - 1);
  return n;
}

test('perft 시작 국면 1~4', () => {
  const s = createGame();
  expect([1, 2, 3, 4].map((d) => perft(s, d))).toEqual([20, 400, 8902, 197281]);
});

test('perft Kiwipete 1~3', () => {
  const s = fromFen(KIWIPETE);
  expect([1, 2, 3].map((d) => perft(s, d))).toEqual([48, 2039, 97862]);
});

test('perft 위치 3(앙파상 핀) 1~3', () => {
  const s = fromFen(POS3);
  expect([1, 2, 3].map((d) => perft(s, d))).toEqual([14, 191, 2812]);
});

test('perft 위치 4(승진·캐슬링) 1~2', () => {
  const s = fromFen(POS4);
  expect([1, 2].map((d) => perft(s, d))).toEqual([6, 264]);
});

test('탐색용 make/unmake perft가 공개 함수와 같은 수를 센다', () => {
  expect(_perft(createGame(), 4)).toBe(197281);
  expect(_perft(fromFen(KIWIPETE), 3)).toBe(97862);
  expect(_perft(fromFen(POS3), 4)).toBe(43238);
  expect(_perft(fromFen(POS4), 3)).toBe(9467);
});

test('sqName과 시작 국면, 말 id 0~31', () => {
  expect(sqName(12)).toBe('e2');
  expect(sqName(0)).toBe('a1');
  expect(sqName(63)).toBe('h8');
  const s = createGame();
  expect(toFen(s)).toBe(START);
  const ids = s.board.filter(Boolean).map((p) => p.id);
  expect(ids).toEqual([...Array(32).keys()]);
  expect(s.board[4]).toEqual({ id: 4, c: 'w', t: 'K', shield: false });
  expect(s).toMatchObject({ rules: 'standard', turn: 'w', ep: null, halfmove: 0, fullmove: 1, ply: 0, item: null, result: null });
  expect(s.castling).toEqual({ wK: true, wQ: true, bK: true, bQ: true });
  expect(s.keys).toEqual([positionKey(s)]);
  expect(JSON.parse(JSON.stringify(s))).toEqual(s);
});

test('fromFen → toFen 그대로', () => {
  for (const fen of [KIWIPETE, POS3, POS4, '4k3/8/8/8/4Pp2/8/8/4K3 b - e3 0 12']) expect(toFen(fromFen(fen))).toBe(fen);
  expect(() => fromFen('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow();
  expect(() => fromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP w KQkq - 0 1')).toThrow();
  expect(() => fromFen(START, { rules: 'chaos' })).toThrow();
  expect(() => createGame({ rules: 'chaos' })).toThrow();
});

test('바보 메이트: 체크 이벤트와 끝', () => {
  const s0 = createGame();
  const { state, events } = play(s0, ['f2f3', 'e7e5', 'g2g4']);
  expect(events.some((e) => e.type === 'check')).toBe(false);
  const r = mv(state, 'd8h4');
  expect(r.events.slice(-2)).toEqual([
    { type: 'check', c: 'w' },
    { type: 'end', result: { winner: 'b', reason: 'checkmate' } },
  ]);
  expect(r.state.result).toEqual({ winner: 'b', reason: 'checkmate' });
  expect(legalMoves(r.state)).toEqual([]);
  expect(() => mv(r.state, 'e1f2')).toThrow();
});

test('스테일메이트는 무승부', () => {
  const r = mv(fromFen('k7/8/1K6/8/8/8/8/2Q5 w - - 0 1'), 'c1c7');
  expect(r.state.result).toEqual({ winner: null, reason: 'stalemate' });
  expect(types(r.events)).toEqual(['move', 'end']);
});

test('나이트를 왔다 갔다 하면 세 번째 같은 국면에서 무승부', () => {
  let s = createGame();
  const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  for (let i = 0; i < 8; i++) {
    expect(s.result).toBeNull();
    s = mv(s, shuffle[i % 4]).state;
  }
  expect(s.result).toEqual({ winner: null, reason: 'repetition' });
});

test('50수 규칙: halfmove 100이면 무승부, 폰 이동은 다시 0', () => {
  expect(mv(fromFen('4k3/8/8/8/8/8/8/R3K3 w - - 98 80'), 'a1a2').state.result).toBeNull();
  const r = mv(fromFen('4k3/8/8/8/8/8/8/R3K3 w - - 99 80'), 'a1a2');
  expect(r.state.halfmove).toBe(100);
  expect(r.state.result).toEqual({ winner: null, reason: 'fifty' });
  const p = mv(fromFen('4k3/8/8/8/8/8/P7/R3K3 w - - 99 80'), 'a2a3');
  expect(p.state.halfmove).toBe(0);
  expect(p.state.result).toBeNull();
});

test('기물 부족 무승부', () => {
  const r = mv(fromFen('4k3/8/8/8/8/8/3p4/4K3 w - - 0 1'), 'e1d2');
  expect(r.state.result).toEqual({ winner: null, reason: 'material' });
  expect(fromFen('4k3/8/8/8/8/8/8/2B1K3 b - - 0 1').result?.reason).toBe('material');
  expect(fromFen('4k3/8/8/8/8/8/8/1N2K3 b - - 0 1').result?.reason).toBe('material');
  expect(fromFen('4kb2/8/8/8/8/8/8/2B1K3 w - - 0 1').result?.reason).toBe('material');
  expect(fromFen('2b1k3/8/8/8/8/8/8/2B1K3 w - - 0 1').result).toBeNull();
  expect(fromFen('4k3/8/8/8/8/8/8/R3K3 w - - 0 1').result).toBeNull();
  expect(fromFen('4k3/8/8/8/8/8/8/2B1K3 b - - 0 1', { rules: 'easy' }).result).toBeNull();
  expect(mv(fromFen('4k3/8/8/8/8/8/3p4/4K3 w - - 0 1', { rules: 'easy' }), 'e1d2').state.result?.reason).toBe('material');
});

test('승진은 4가지 수, 말 id는 그대로', () => {
  const s = fromFen('8/P7/8/8/8/8/k7/4K2R w - - 0 1');
  const pawn = s.board[sq('a7')];
  const moves = legalMoves(s, sq('a7'));
  expect(moves.map((m) => m.promo).sort()).toEqual(['B', 'N', 'Q', 'R']);
  expect(moves.every((m) => m.to === sq('a8') && m.id === pawn.id)).toBe(true);
  expect(() => mv(s, 'a7a8')).toThrow();
  const r = mv(s, 'a7a8N');
  expect(r.state.board[sq('a8')]).toEqual({ id: pawn.id, c: 'w', t: 'N', shield: false });
  expect(r.events).toEqual([
    { type: 'move', id: pawn.id, from: sq('a7'), to: sq('a8') },
    { type: 'promote', id: pawn.id, t: 'N' },
  ]);
});

test('캐슬링: 룩도 옮기고 권리를 지운다', () => {
  const s = fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const king = s.board[sq('e1')].id;
  const rookH = s.board[sq('h1')].id;
  const rookA8 = s.board[sq('a8')].id;
  expect(legalMoves(s, sq('e1'))).toContainEqual({ from: sq('e1'), to: sq('g1'), id: king, castle: 'K' });
  expect(legalMoves(s, sq('e1'))).toContainEqual({ from: sq('e1'), to: sq('c1'), id: king, castle: 'Q' });
  const r = mv(s, 'e1g1');
  expect(r.events).toEqual([
    { type: 'move', id: king, from: sq('e1'), to: sq('g1') },
    { type: 'castle', id: rookH, from: sq('h1'), to: sq('f1') },
  ]);
  expect(r.state.board[sq('f1')].id).toBe(rookH);
  expect(r.state.board[sq('h1')]).toBeNull();
  expect(r.state.castling).toEqual({ wK: false, wQ: false, bK: true, bQ: true });
  const r2 = mv(r.state, 'e8c8');
  expect(r2.events[1]).toEqual({ type: 'castle', id: rookA8, from: sq('a8'), to: sq('d8') });
  expect(r2.state.castling).toEqual({ wK: false, wQ: false, bK: false, bQ: false });
  expect(toFen(r2.state)).toBe('2kr3r/8/8/8/8/8/8/R4RK1 w - - 2 2');
});

test('캐슬링: 지나가는 칸이 공격받거나 체크면 못 한다', () => {
  const through = legalMoves(fromFen('r3k2r/8/8/5r2/8/8/8/R3K2R w KQkq - 0 1'), sq('e1'));
  expect(through.some((m) => m.castle === 'K')).toBe(false);
  expect(through.some((m) => m.castle === 'Q')).toBe(true);
  const checked = legalMoves(fromFen('r3k2r/8/8/4r3/8/8/8/R3K2R w KQkq - 0 1'), sq('e1'));
  expect(checked.some((m) => m.castle)).toBe(false);
});

test('앙파상: 지나간 폰을 잡는다', () => {
  const s = mv(fromFen('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1'), 'e2e4').state;
  const white = s.board[sq('e4')].id;
  const black = s.board[sq('d4')].id;
  expect(s.ep).toBe(sq('e3'));
  expect(legalMoves(s, sq('d4'))).toContainEqual({ from: sq('d4'), to: sq('e3'), id: black, capture: white, ep: true });
  const r = mv(s, 'd4e3');
  expect(r.events).toEqual([
    { type: 'move', id: black, from: sq('d4'), to: sq('e3') },
    { type: 'capture', id: white, at: sq('e4') },
  ]);
  expect(r.state.board[sq('e4')]).toBeNull();
  expect(r.state.captured.w.map((p) => p.id)).toEqual([white]);
});

test('쉬운 규칙: 킹을 잡으면 바로 끝', () => {
  const s = fromFen('4k3/8/8/8/8/8/8/4R1K1 w - - 0 1', { rules: 'easy' });
  const king = s.board[sq('e8')].id;
  const r = mv(s, 'e1e8');
  expect(r.state.result).toEqual({ winner: 'w', reason: 'king' });
  expect(types(r.events)).toEqual(['move', 'capture', 'end']);
  expect(r.events[1]).toEqual({ type: 'capture', id: king, at: sq('e8') });
  expect(legalMoves(r.state)).toEqual([]);
});

test('쉬운 규칙: 캐슬링·앙파상 없음, 킹이 공격받는 칸으로 갈 수 있다', () => {
  expect(createGame({ rules: 'easy' }).castling).toEqual({ wK: false, wQ: false, bK: false, bQ: false });
  const c = fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', { rules: 'easy' });
  expect(legalMoves(c, sq('e1')).some((m) => m.castle)).toBe(false);
  const e = mv(fromFen('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1', { rules: 'easy' }), 'e2e4').state;
  expect(e.ep).toBeNull();
  expect(legalMoves(e, sq('d4')).map((m) => m.to)).toEqual([sq('d3')]);
  const fen = '4k3/8/8/8/8/8/r7/4K3 w - - 0 1';
  expect(legalMoves(fromFen(fen, { rules: 'easy' }), sq('e1')).map((m) => m.to)).toContain(sq('e2'));
  expect(legalMoves(fromFen(fen), sq('e1')).map((m) => m.to)).not.toContain(sq('e2'));
  const r = mv(fromFen('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', { rules: 'easy' }), 'a1a8');
  expect(r.events.at(-1)).toEqual({ type: 'check', c: 'b' });
});

test('아이템: 같은 시드·같은 수면 상자도 같은 곳에', () => {
  const run = (seed) => play(createGame({ rules: 'item', seed }), ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'b1c3', 'b8c6', 'c3b1', 'c6b8']);
  const a = run(7);
  const b = run(7);
  expect(a.state.item).toEqual(b.state.item);
  expect(a.events).toEqual(b.events);
  const boxes = a.events.filter((e) => e.type === 'box');
  expect(boxes.length).toBe(2);
  expect(a.state.item.boxes).toEqual(boxes.map((e) => e.at));
  for (const at of a.state.item.boxes) {
    expect(at >> 3).toBeGreaterThanOrEqual(2);
    expect(at >> 3).toBeLessThanOrEqual(5);
    expect(a.state.board[at]).toBeNull();
  }
  const firstAt = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => run(seed).state.item.boxes[0]));
  expect(firstAt.size).toBeGreaterThan(1);
  const more = play(a.state, ['g1f3', 'g8f6', 'f3g1', 'f6g8']);
  expect(more.state.item.boxes.length).toBe(2);
});

test('아이템: 상자를 밟으면 아이템을 얻고, 가방이 차면 잃는다', () => {
  const s = createGame({ rules: 'item', seed: 3 });
  s.item.boxes = [sq('e3')];
  const r = mv(s, 'e2e3');
  const pick = r.events.find((e) => e.type === 'pickup');
  expect(pick).toMatchObject({ c: 'w', at: sq('e3') });
  expect(ITEMS).toContain(pick.item);
  expect(r.state.item.inv.w).toEqual([pick.item]);
  expect(r.state.item.boxes).toEqual([]);
  expect(mv(s, 'e2e3').events).toEqual(r.events);
  s.item.inv.w = ['again', 'again', 'again'];
  const full = mv(s, 'e2e3');
  expect(full.events.find((e) => e.type === 'pickup')).toEqual({ type: 'pickup', c: 'w', item: null, at: sq('e3') });
  expect(full.state.item.inv.w).toEqual(['again', 'again', 'again']);
  expect(full.state.item.boxes).toEqual([]);
});

test('아이템 방패: 잡으려는 수는 막히고 방패만 깨진다', () => {
  const s = fromFen('4k3/r7/8/8/8/8/8/R3K3 w - - 0 1', { rules: 'item' });
  s.item.inv.w = ['shield', 'again'];
  const used = useItem(s, { item: 'shield', sq: sq('a1') });
  expect(used.events).toEqual([
    { type: 'item', c: 'w', item: 'shield' },
    { type: 'shield', id: s.board[sq('a1')].id },
  ]);
  expect(used.state.board[sq('a1')].shield).toBe(true);
  expect(used.state.item.inv.w).toEqual(['again']);
  expect(used.state.item.used).toBe(true);
  expect(used.state.turn).toBe('w');
  expect(() => useItem(used.state, { item: 'again' })).toThrow();
  expect(itemTargets(used.state, 'again')).toBeNull();

  const black = mv(used.state, 'e1d1').state;
  const rook = black.board[sq('a1')];
  const attacker = black.board[sq('a7')];
  const move = legalMoves(black, sq('a7')).find((m) => m.to === sq('a1'));
  expect(move).toEqual({ from: sq('a7'), to: sq('a1'), id: attacker.id, blocked: true });
  const r = applyMove(black, move);
  expect(r.events).toEqual([{ type: 'block', id: rook.id, attacker: attacker.id }]);
  expect(r.state.board[sq('a7')].id).toBe(attacker.id);
  expect(r.state.board[sq('a1')]).toEqual({ ...rook, shield: false });
  expect(r.state.captured.w).toEqual([]);
  expect(r.state.turn).toBe('w');
  expect(r.state.item.used).toBe(false);
  expect(itemTargets(r.state, 'again')).toEqual([]);
});

test('아이템 한 번 더: 다음 수 뒤에 차례가 넘어가지 않는다', () => {
  const s = createGame({ rules: 'item' });
  s.item.inv.w = ['again'];
  const a = useItem(s, { item: 'again' });
  expect(a.state.item.extra).toBe(true);
  const r1 = mv(a.state, 'e2e4');
  expect(r1.events).toContainEqual({ type: 'extra', c: 'w' });
  expect(r1.state.turn).toBe('w');
  expect(r1.state.item.extra).toBe(false);
  const r2 = mv(r1.state, 'd2d4');
  expect(types(r2.events)).not.toContain('extra');
  expect(r2.state.turn).toBe('b');
  expect(r2.state.fullmove).toBe(1);
});

test('아이템 부활: 폰은 2번째 줄, 다른 말은 맨 뒷줄 빈칸', () => {
  const s = fromFen('4k3/8/8/8/8/8/PPPP4/4K3 w - - 0 1', { rules: 'item' });
  s.captured.w = [
    { id: 40, c: 'w', t: 'P', shield: false },
    { id: 41, c: 'w', t: 'R', shield: false },
  ];
  expect(itemTargets(s, 'revive')).toBeNull();
  s.item.inv.w = ['revive'];
  expect(itemTargets(s, 'revive')).toEqual([40, 41]);
  expect(itemTargets(s, 'revive', 40)).toEqual([12, 13, 14, 15]);
  expect(itemTargets(s, 'revive', 41)).toEqual([0, 1, 2, 3, 5, 6, 7]);
  expect(itemTargets(s, 'revive', 99)).toEqual([]);
  expect(() => useItem(s, { item: 'revive', id: 40, sq: 0 })).toThrow();
  expect(() => useItem(s, { item: 'revive', id: 99, sq: 0 })).toThrow();
  const r = useItem(s, { item: 'revive', id: 41, sq: 7 });
  expect(r.state.board[7]).toEqual({ id: 41, c: 'w', t: 'R', shield: false });
  expect(r.state.captured.w.map((p) => p.id)).toEqual([40]);
  expect(r.events).toEqual([
    { type: 'item', c: 'w', item: 'revive' },
    { type: 'revive', id: 41, at: 7 },
  ]);
  const b = fromFen('4k3/8/8/8/8/8/8/R3K3 b - - 0 1', { rules: 'item' });
  b.captured.b = [{ id: 50, c: 'b', t: 'P', shield: false }];
  b.item.inv.b = ['revive'];
  expect(itemTargets(b, 'revive', 50)).toEqual([48, 49, 50, 51, 52, 53, 54, 55]);
});

test('아이템 바꾸기: 승진 줄에 간 폰은 퀸, 맨 뒷줄 폰은 한 칸만 앞으로', () => {
  const s = fromFen('r3k3/8/8/2P5/8/8/P7/2n1K3 w - - 0 1', { rules: 'item' });
  s.item.inv.w = ['swap'];
  const pawn = s.board[sq('a2')];
  const rook = s.board[sq('a8')];
  expect(itemTargets(s, 'swap')).toEqual([sq('a2'), sq('c5')]);
  expect(itemTargets(s, 'swap', sq('a2'))).toEqual([sq('c1'), sq('a8')]);
  expect(itemTargets(s, 'swap', sq('e1'))).toEqual([]);
  expect(() => useItem(s, { item: 'swap', a: sq('e1'), b: sq('a8') })).toThrow();
  expect(() => useItem(s, { item: 'swap', a: sq('a2'), b: sq('e8') })).toThrow();
  const r = useItem(s, { item: 'swap', a: sq('a2'), b: sq('a8') });
  expect(r.events).toEqual([
    { type: 'item', c: 'w', item: 'swap' },
    { type: 'swap', a: { id: pawn.id, from: sq('a2'), to: sq('a8') }, b: { id: rook.id, from: sq('a8'), to: sq('a2') } },
    { type: 'promote', id: pawn.id, t: 'Q' },
  ]);
  expect(r.state.board[sq('a8')]).toEqual({ id: pawn.id, c: 'w', t: 'Q', shield: false });
  expect(r.state.board[sq('a2')]).toEqual(rook);

  const back = useItem(s, { item: 'swap', a: sq('c5'), b: sq('c1') }).state;
  const moved = back.board[sq('c1')];
  expect(moved.t).toBe('P');
  expect(legalMoves(back, sq('c1'))).toEqual([{ from: sq('c1'), to: sq('c2'), id: moved.id }]);
});

test('아이템: 잘못 쓰면 던지고, 못 쓰면 itemTargets는 null', () => {
  const std = createGame();
  expect(itemTargets(std, 'again')).toBeNull();
  expect(() => useItem(std, { item: 'again' })).toThrow();
  const s = createGame({ rules: 'item' });
  expect(itemTargets(s, 'shield')).toBeNull();
  expect(() => useItem(s, { item: 'shield', sq: 0 })).toThrow();
  s.item.inv.w = ['shield'];
  expect(itemTargets(s, 'shield')).toEqual([...Array(16).keys()]);
  expect(itemTargets(s, 'nothing')).toBeNull();
  for (const bad of [null, 'shield', {}, { item: 'magic' }, { item: 'shield' }, { item: 'shield', sq: 60 }, { item: 'shield', sq: 99 }, { item: 'shield', sq: 0, c: 'b' }]) {
    expect(() => useItem(s, bad)).toThrow(Error);
  }
  const over = resign(s, 'w');
  expect(itemTargets(over, 'shield')).toBeNull();
  expect(() => useItem(over, { item: 'shield', sq: 0 })).toThrow();
});

test('공개 함수는 받은 상태를 고치지 않는다', () => {
  const s = fromFen('4k3/r7/8/8/8/8/1p6/R3K3 w - - 0 1', { rules: 'item', seed: 9 });
  s.item.inv.w = ['shield', 'again'];
  s.item.boxes = [sq('a3')];
  s.board[sq('a7')].shield = true;
  const before = copy(s);
  legalMoves(s);
  const r = mv(s, 'a1a3');
  applyMove(s, { from: sq('a1'), to: sq('a7') });
  mv(s, 'e1d2');
  useItem(s, { item: 'shield', sq: sq('e1') });
  useItem(s, { item: 'again' });
  itemTargets(s, 'shield');
  resign(s, 'w');
  timeout(s, 'b');
  positionKey(s);
  toFen(s);
  inCheck(s, 'w');
  dangerSquares(s, 'w');
  materialScore(s, 'w');
  expect(s).toEqual(before);
  r.state.board[sq('a3')].shield = true;
  r.state.captured.w.push({ id: 99 });
  expect(s).toEqual(before);

  const std = fromFen(POS4);
  const stdBefore = copy(std);
  for (const m of legalMoves(std)) applyMove(std, m);
  expect(std).toEqual(stdBefore);
});

test('네트워크에서 온 엉터리 수는 Error로 거절한다', () => {
  const s = createGame();
  const bad = [
    null, undefined, 'e2e4', 42, [12, 28], {}, { from: 12 }, { to: 28 }, { from: '12', to: '28' }, { from: 'e2', to: 'e4' },
    { from: 12, to: 64 }, { from: -1, to: 20 }, { from: 12.5, to: 20 }, { from: 12, to: 28, promo: 'K' },
    { from: 12, to: 28, promo: 5 }, { from: 12, to: 28, promo: 'Q' }, { from: 12, to: 36 }, { from: 28, to: 36 }, { from: 52, to: 36 },
  ];
  for (const m of bad) expect(() => applyMove(s, m)).toThrow(Error);
  for (const from of ['e2', 64, -1, 1.5, {}]) expect(() => legalMoves(s, from)).toThrow(Error);
  const r = applyMove(s, { from: 12, to: 28, id: 999, capture: 3, blocked: true, castle: 'K' });
  expect(r.events).toEqual([{ type: 'move', id: 12, from: 12, to: 28 }]);
  expect(legalMoves(s, null)).toHaveLength(20);
});

test('기권·시간 초과', () => {
  const s = createGame();
  expect(resign(s, 'w').result).toEqual({ winner: 'b', reason: 'resign' });
  expect(timeout(s, 'b').result).toEqual({ winner: 'w', reason: 'time' });
  const over = resign(s, 'b');
  expect(resign(over, 'w')).toBe(over);
  expect(timeout(over, 'w')).toBe(over);
  expect(legalMoves(over)).toEqual([]);
  expect(() => mv(over, 'e2e4')).toThrow();
  expect(() => resign(s, 'x')).toThrow();
});

test('inCheck, dangerSquares, materialScore', () => {
  const s = fromFen('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1');
  expect(inCheck(s, 'w')).toBe(false);
  expect(dangerSquares(s, 'w')).toEqual([sq('d1')]);
  expect(dangerSquares(s, 'b')).toEqual([sq('d5')]);
  expect(materialScore(s, 'w')).toBe(PIECE_VALUE.R);
  expect(materialScore(createGame(), 'b')).toBe(39);
  expect(inCheck(fromFen('4k3/8/8/8/8/8/8/R3K2r w - - 0 1'), 'w')).toBe(true);
  expect(RULES).toEqual(['standard', 'easy', 'item']);
});
