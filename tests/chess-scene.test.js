import { test, expect } from 'vitest';
import { squareCenter, squareAt, trayPos, layout, sideAngle, cameraRig, facing, PIECE_SCALE } from '../src/games/chess/scene.js';

test('칸 가운데: a1은 흰색 쪽 왼쪽 끝, h8은 검은색 쪽 오른쪽 끝', () => {
  expect(squareCenter(0)).toEqual({ x: -3.5, z: 3.5 });
  expect(squareCenter(7)).toEqual({ x: 3.5, z: 3.5 });
  expect(squareCenter(63)).toEqual({ x: 3.5, z: -3.5 });
});

test('판 위 점 → 칸, 판 밖은 -1, 가운데 왕복이 맞다', () => {
  for (let s = 0; s < 64; s++) {
    const { x, z } = squareCenter(s);
    expect(squareAt(x, z)).toBe(s);
    expect(squareAt(x + 0.45, z - 0.45)).toBe(s);
  }
  expect(squareAt(-4.1, 0)).toBe(-1);
  expect(squareAt(0, 4.2)).toBe(-1);
  expect(squareAt(NaN, 0)).toBe(-1);
});

test('잡힌 말 받침은 판 밖(흰 말 왼쪽, 검은 말 오른쪽)에 겹치지 않게 놓인다', () => {
  const seen = new Set();
  for (const c of ['w', 'b']) {
    for (let i = 0; i < 16; i++) {
      const p = trayPos(c, i);
      expect(Math.abs(p.x)).toBeGreaterThan(4.5);
      expect(Math.sign(p.x)).toBe(c === 'w' ? -1 : 1);
      expect(Math.abs(p.z)).toBeLessThanOrEqual(3.6);
      const key = `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  }
});

test('layout: 판 위 말과 받침 말의 자리', () => {
  const board = Array(64).fill(null);
  board[4] = { id: 4, c: 'w', t: 'K', shield: false };
  board[60] = { id: 28, c: 'b', t: 'K', shield: false };
  const state = { board, captured: { w: [{ id: 9, c: 'w', t: 'P', shield: false }], b: [] } };
  const out = layout(state);
  expect(out.get(4)).toMatchObject({ x: 0.5, z: 3.5, scale: PIECE_SCALE, tray: false });
  expect(out.get(9).scale).toBeLessThan(PIECE_SCALE);
  expect(out.get(28)).toMatchObject({ x: 0.5, z: -3.5, tray: false });
  expect(out.get(9)).toMatchObject({ ...trayPos('w', 0), tray: true });
  expect(out.size).toBe(3);
});

test('카메라: 흰색은 0, 검은색은 반 바퀴. 좁은 화면일수록 멀리', () => {
  expect(sideAngle('w')).toBe(0);
  expect(sideAngle('b')).toBe(Math.PI);
  expect(cameraRig(16 / 9).dist).toBeGreaterThan(cameraRig(2.2).dist);
  expect(cameraRig(2.5)).toEqual(cameraRig(2));
});

test('말은 보는 쪽을 보고, 나이트만 옆으로 비스듬하다', () => {
  expect(facing('w', 'K', 0)).toBe(0);
  expect(facing('b', 'Q', Math.PI)).toBe(Math.PI);
  expect(facing('w', 'N', 0)).toBeLessThan(0);
  expect(facing('b', 'N', 0)).toBeGreaterThan(0);
});
