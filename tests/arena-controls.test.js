import { test, expect } from 'vitest';
import { stickToMove, readInput, actionRects, SKILL_LABEL } from '../src/games/arena/controls.js';
import { soloLayout, splitLayout } from '../src/kit/input/layouts.js';

const btn = (pressed, edge) => ({ pressed, justPressed: () => edge });
const pad = (x, y, fire = btn(false, false), skill = btn(false, false)) => ({ stick: { value: { x, y } }, fire, skill });

test('조이스틱: 화면 오른쪽 = +x, 화면 아래 = +z', () => {
  expect(stickToMove({ x: 1, y: 0 })).toEqual({ mx: 1, mz: 0 });
  expect(stickToMove({ x: 0, y: 1 })).toEqual({ mx: 0, mz: 1 });
  expect(stickToMove({ x: -0.6, y: -0.8 })).toEqual({ mx: -0.6, mz: -0.8 });
});

test('readInput: 이동과 버튼을 Input으로 바꾼다', () => {
  expect(readInput(pad(0.5, -0.5))).toEqual({ mx: 0.5, mz: -0.5, fire: false, skill: false });
  expect(readInput(pad(0, 0, btn(true, false))).fire).toBe(true);
});

test('readInput: 한 프레임 안에 눌렀다 뗀 짧은 탭도 발사', () => {
  expect(readInput(pad(0, 0, btn(false, true))).fire).toBe(true);
});

test('readInput: 스킬은 누른 순간만 (꾹 눌러도 한 번)', () => {
  expect(readInput(pad(0, 0, undefined, btn(true, false))).skill).toBe(false);
  expect(readInput(pad(0, 0, undefined, btn(true, true))).skill).toBe(true);
});

const inside = (r, a) => r.x0 >= a.x0 && r.y0 >= a.y0 && r.x1 <= a.x1 && r.y1 <= a.y1 && r.x1 > r.x0 && r.y1 > r.y0;
const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

test('actionRects: 발사·스킬 영역은 act 안에 있고 겹치지 않는다', () => {
  const L = splitLayout(915, 412);
  const acts = [soloLayout(915, 412).act, L.p1.act, L.p2.act, soloLayout(640, 360).act];
  for (const act of acts) {
    const { fire, skill } = actionRects(act);
    expect(inside(fire, act)).toBe(true);
    expect(inside(skill, act)).toBe(true);
    expect(overlap(fire, skill)).toBe(false);
    // 버튼(지름 72px)이 들어갈 만큼은 넓다
    expect(fire.x1 - fire.x0).toBeGreaterThanOrEqual(76);
    expect(skill.x1 - skill.x0).toBeGreaterThanOrEqual(76);
  }
});

test('actionRects: 혼자 하기에서 발사 버튼은 오른쪽 끝 쪽', () => {
  const act = soloLayout(915, 412).act;
  const { fire, skill } = actionRects(act);
  expect(fire.x1).toBe(act.x1);
  expect((fire.x0 + fire.x1) / 2).toBeGreaterThan((skill.x0 + skill.x1) / 2);
});

test('스킬 버튼 이름', () => {
  expect(SKILL_LABEL).toEqual({ dash: '대시', shield: '방패', heal: '회복' });
});

test('actionRects: 둘이 하기에서 두 버튼 모두 화면 아래 45% 안, 스킬이 발사 위', () => {
  const h = 412;
  const L = splitLayout(915, h);
  for (const act of [L.p1.act, L.p2.act]) {
    const { fire, skill } = actionRects(act);
    // 버튼 가운데는 칸 아래 끝에서 48px 위 (button.js)
    const fireY = fire.y1 - 48;
    const skillY = skill.y1 - 48;
    expect(skillY).toBeLessThan(fireY);
    expect(skillY - 30).toBeGreaterThanOrEqual(h * 0.55);
    expect(fire.y1).toBe(act.y1);
    // 위쪽 절반은 버튼 영역이 아니다(가운데 싸움터를 가리지 않게)
    expect(skill.y0).toBeGreaterThanOrEqual(h * 0.5);
  }
});
