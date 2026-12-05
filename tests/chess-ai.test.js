import { test, expect } from 'vitest';
import { RULES, createGame, fromFen, legalMoves, applyMove, useItem, itemTargets, inCheck } from '../src/games/chess/rules.js';
import { LEVELS, chooseMove, chooseItem } from '../src/games/chess/ai.js';

const KIWIPETE = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
const sq = (name) => 'abcdefgh'.indexOf(name[0]) + (Number(name[1]) - 1) * 8;
const copy = (v) => JSON.parse(JSON.stringify(v));

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('세 규칙, 세 난이도 모두 합법 수를 고르고 끝까지 둘 수 있다', () => {
  expect(LEVELS).toEqual(['easy', 'normal', 'hard']);
  for (const rules of RULES) {
    for (const level of LEVELS) {
      const rng = seeded(rules.length * 10 + level.length);
      let s = createGame({ rules, seed: 5 });
      for (let ply = 0; ply < 24 && !s.result; ply++) {
        const action = chooseItem(s, { level, rng });
        if (action) {
          expect(itemTargets(s, action.item)).not.toBeNull();
          s = useItem(s, action).state;
        }
        const m = chooseMove(s, { level, rng });
        expect(legalMoves(s)).toContainEqual(m);
        s = applyMove(s, m).state;
      }
    }
  }
});

test('끝난 판이면 null', () => {
  const over = fromFen('k7/8/1K6/8/8/8/8/2Q5 w - - 0 1');
  const mate = applyMove(over, { from: sq('c1'), to: sq('c7') }).state;
  expect(mate.result).not.toBeNull();
  expect(chooseMove(mate)).toBeNull();
  expect(chooseItem(mate)).toBeNull();
});

test('normal: 공짜 퀸을 잡는다', () => {
  const s = fromFen('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1');
  for (let i = 1; i <= 5; i++) {
    const m = chooseMove(s, { level: 'normal', rng: seeded(i) });
    expect([m.from, m.to]).toEqual([sq('d1'), sq('d5')]);
  }
});

test('normal·hard: 한 수 메이트를 찾는다', () => {
  const s = fromFen('6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1');
  for (const level of ['normal', 'hard']) {
    const m = chooseMove(s, { level, rng: seeded(3) });
    expect([m.from, m.to]).toEqual([sq('e1'), sq('e8')]);
    expect(applyMove(s, m).state.result).toEqual({ winner: 'w', reason: 'checkmate' });
  }
  const black = fromFen('4r1k1/8/8/8/8/8/5PPP/6K1 b - - 0 1');
  const m = chooseMove(black, { level: 'hard', rng: seeded(4) });
  expect([m.from, m.to]).toEqual([sq('e8'), sq('e1')]);
});

test('쉬운 규칙: 퀸을 잡는 것보다 킹을 지킨다', () => {
  const s = fromFen('k3r3/7q/8/8/7R/8/8/4K3 w - - 0 1', { rules: 'easy' });
  expect(inCheck(s, 'w')).toBe(true);
  for (const level of LEVELS) {
    for (let i = 1; i <= 6; i++) {
      const m = chooseMove(s, { level, rng: seeded(i) });
      const next = applyMove(s, m).state;
      expect(inCheck(next, 'w')).toBe(false);
    }
  }
});

test('쉬운·아이템 규칙: 킹을 잡을 수 있으면 잡는다(방패 킹은 막힌 수)', () => {
  const s = fromFen('4k3/8/8/8/8/8/8/4R1K1 w - - 0 1', { rules: 'easy' });
  for (const level of LEVELS) {
    const m = chooseMove(s, { level, rng: seeded(2) });
    expect(applyMove(s, m).state.result).toEqual({ winner: 'w', reason: 'king' });
  }
  const it = fromFen('4k3/8/8/8/8/8/8/4R1K1 w - - 0 1', { rules: 'item' });
  it.board[sq('e8')].shield = true;
  const m = chooseMove(it, { level: 'normal', rng: seeded(2) });
  expect(legalMoves(it)).toContainEqual(m);
});

test('아이템 규칙: 방패 퀸 대신 그냥 나이트를 잡는다', () => {
  const s = fromFen('4k3/3q4/8/8/3R3n/8/8/4K3 w - - 0 1', { rules: 'item' });
  s.board[sq('d7')].shield = true;
  expect(legalMoves(s, sq('d4'))).toContainEqual({ from: sq('d4'), to: sq('d7'), id: s.board[sq('d4')].id, blocked: true });
  for (const level of ['normal', 'hard']) {
    const m = chooseMove(s, { level, rng: seeded(1) });
    expect([m.from, m.to]).toEqual([sq('d4'), sq('h4')]);
  }
});

test('easy 난이도는 같은 국면에서도 수가 여러 가지로 나온다', () => {
  const s = createGame();
  const seen = new Set();
  for (let i = 1; i <= 30; i++) seen.add(JSON.stringify(chooseMove(s, { level: 'easy', rng: seeded(i) })));
  expect(seen.size).toBeGreaterThan(3);
});

test('chooseMove는 받은 상태를 고치지 않는다', () => {
  const s = fromFen(KIWIPETE);
  const before = copy(s);
  chooseMove(s, { level: 'hard', rng: seeded(1) });
  expect(s).toEqual(before);
});

test('hard 시간: 시작 국면과 Kiwipete', () => {
  for (const [name, s] of [['start', createGame()], ['kiwipete', fromFen(KIWIPETE)]]) {
    const t0 = performance.now();
    const m = chooseMove(s, { level: 'hard', rng: seeded(1) });
    const ms = performance.now() - t0;
    console.log(`chess ai hard ${name}: ${ms.toFixed(1)} ms`);
    expect(legalMoves(s)).toContainEqual(m);
    expect(ms).toBeLessThan(1500);
  }
});

test('chooseItem: 쓸 수 있는 것만, 던지지 않는다', () => {
  expect(chooseItem(createGame())).toBeNull();
  expect(chooseItem(null)).toBeNull();
  expect(chooseItem({})).toBeNull();
  const s = createGame({ rules: 'item' });
  expect(chooseItem(s)).toBeNull();
  s.item.inv.w = ['swap'];
  expect(chooseItem(s)).toBeNull();
  s.item.inv.w = ['swap', 'again'];
  expect(chooseItem(s)).toEqual({ item: 'again' });

  const q = fromFen('4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1', { rules: 'item' });
  q.item.inv.w = ['again', 'shield'];
  expect(chooseItem(q)).toEqual({ item: 'shield', sq: sq('d1') });

  const r = fromFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1', { rules: 'easy' });
  expect(chooseItem(r)).toBeNull();
  const rv = fromFen('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', { rules: 'item' });
  rv.captured.w = [
    { id: 40, c: 'w', t: 'P', shield: false },
    { id: 41, c: 'w', t: 'Q', shield: false },
  ];
  rv.item.inv.w = ['revive'];
  const action = chooseItem(rv, { rng: seeded(1) });
  expect(action).toMatchObject({ item: 'revive', id: 41 });
  expect(useItem(rv, action).state.board[action.sq].id).toBe(41);
  rv.item.used = true;
  expect(chooseItem(rv)).toBeNull();
});
