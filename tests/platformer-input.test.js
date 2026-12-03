import { test, expect } from 'vitest';
import { stickToMove } from '../src/kit/input/joystick.js';
import { jumpRect, readPlatformer } from '../src/kit/input/platformer.js';
import { soloLayout } from '../src/kit/input/layouts.js';

const pad = (x, y, edge = false) => ({ stick: { value: { x, y } }, jump: { pressed: edge, justPressed: () => edge } });

test('조이스틱: 화면 위 = -z(앞), 화면 오른쪽 = +x', () => {
  expect(stickToMove({ x: 0, y: -1 })).toEqual({ mx: 0, mz: -1 });
  expect(stickToMove({ x: 1, y: 0 })).toEqual({ mx: 1, mz: 0 });
  expect(stickToMove({ x: -0.6, y: 0.8 })).toEqual({ mx: -0.6, mz: 0.8 });
});

test('readPlatformer: 이동과 점프(누른 순간만)', () => {
  expect(readPlatformer(pad(0.5, -0.5))).toEqual({ mx: 0.5, mz: -0.5, jump: false });
  expect(readPlatformer(pad(0, 0, true)).jump).toBe(true);
});

test('jumpRect: 오른쪽 조작 영역 안, 오른쪽 끝에 붙고 큰 버튼이 들어간다', () => {
  for (const [w, h] of [[915, 412], [640, 360], [1280, 720]]) {
    const act = soloLayout(w, h).act;
    const r = jumpRect(act);
    expect(r.x0).toBeGreaterThanOrEqual(act.x0);
    expect(r.x1).toBe(act.x1);
    expect(r.y0).toBeGreaterThanOrEqual(act.y0);
    expect(r.y1).toBeLessThanOrEqual(act.y1);
    expect(r.x1 - r.x0).toBeGreaterThanOrEqual(110);
    expect(r.y1 - r.y0).toBeGreaterThanOrEqual(110);
  }
});
