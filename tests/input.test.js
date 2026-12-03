import { describe, it, expect } from 'vitest';
import { joystickVector, idleSpot } from '../src/kit/input/joystick.js';
import { claimPointer, soloLayout, splitLayout } from '../src/kit/input/layouts.js';

describe('joystickVector', () => {
  it('데드존과 길이 제한', () => {
    expect(joystickVector(0, 0, 50)).toEqual({ x: 0, y: 0 });
    expect(joystickVector(5, 0, 50)).toEqual({ x: 0, y: 0 });
    expect(joystickVector(25, 0, 50)).toEqual({ x: 0.5, y: 0 });
    expect(joystickVector(100, 0, 50)).toEqual({ x: 1, y: 0 });
    const v = joystickVector(30, 40, 50);
    expect(v.x).toBeCloseTo(0.6);
    expect(v.y).toBeCloseTo(0.8);
  });
});

describe('claimPointer', () => {
  const left = { x0: 0, y0: 0, x1: 400, y1: 400 };
  it('한 손가락만 잡는다', () => {
    const s = { id: null };
    expect(claimPointer(s, { pointerId: 1, x: 10, y: 10 }, left)).toBe(true);
    expect(s.id).toBe(1);
    expect(claimPointer(s, { pointerId: 2, x: 20, y: 20 }, left)).toBe(false);
    expect(claimPointer({ id: null }, { pointerId: 3, x: 500, y: 10 }, left)).toBe(false);
  });
});

describe('layouts', () => {
  const inside = (r, w, h) => r.x0 >= 0 && r.y0 >= 0 && r.x1 <= w && r.y1 <= h && r.x1 > r.x0 && r.y1 > r.y0;
  const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  it('splitLayout 절반 분리', () => {
    const L = splitLayout(900, 400);
    expect(L.p1.move.x1).toBeLessThanOrEqual(450);
    expect(L.p2.move.x0).toBeGreaterThanOrEqual(450);
    const all = [L.p1.move, L.p1.act, L.p2.move, L.p2.act];
    all.forEach((r) => expect(inside(r, 900, 400)).toBe(true));
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(overlap(all[i], all[j])).toBe(false);
    expect(L.p1.move.x0).toBeLessThan(L.p1.act.x0);
    expect(L.p2.act.x0).toBeLessThan(L.p2.move.x0);
  });
  it('soloLayout', () => {
    const L = soloLayout(900, 400);
    expect(inside(L.move, 900, 400)).toBe(true);
    expect(inside(L.act, 900, 400)).toBe(true);
    expect(overlap(L.move, L.act)).toBe(false);
    expect(L.move.x0).toBeLessThan(L.act.x0);
  });
});

describe('경계', () => {
  it('x=450 포인터는 p1.act와 p2.act 중 정확히 하나만 잡는다', () => {
    const L = splitLayout(900, 400);
    const ev = { pointerId: 1, x: 450, y: 100 };
    const a = claimPointer({ id: null }, ev, L.p1.act);
    const b = claimPointer({ id: null }, ev, L.p2.act);
    expect([a, b].filter(Boolean)).toHaveLength(1);
  });
});

describe('idleSpot', () => {
  it('누르기 전 조이스틱 자리는 이동 영역 안, 받침(반지름 56px)이 다 들어간다', () => {
    const L = splitLayout(915, 412);
    for (const r of [soloLayout(915, 412).move, L.p1.move, L.p2.move]) {
      const p = idleSpot(r);
      expect(p.x - 56).toBeGreaterThanOrEqual(r.x0);
      expect(p.x + 56).toBeLessThanOrEqual(r.x1);
      expect(p.y - 56).toBeGreaterThanOrEqual(r.y0);
      expect(p.y + 56).toBeLessThanOrEqual(r.y1);
      expect(p.y).toBeGreaterThan(412 / 2);
    }
  });
});
