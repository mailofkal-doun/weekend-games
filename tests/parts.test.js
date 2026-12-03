import { test, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createParts } from '../src/kit/parts.js';

const part = (name, order, fail = false) => ({
  dispose: vi.fn(() => {
    order.push(name);
    if (fail) throw new Error(`${name} 실패`);
  }),
});

test('disposeAll: 가운데 부품이 실패해도 나머지 둘을 거꾸로 치우고, 한 번만 치운다', () => {
  const order = [];
  const { keep, disposeAll } = createParts();
  const a = keep(part('a', order));
  const b = keep(part('b', order, true));
  const c = keep(part('c', order));
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => disposeAll()).not.toThrow();
  expect(order).toEqual(['c', 'b', 'a']);
  for (const p of [a, b, c]) expect(p.dispose).toHaveBeenCalledTimes(1);
  expect(error).toHaveBeenCalledTimes(1);
  error.mockRestore();
  disposeAll();
  expect(order).toHaveLength(3);
});

test('keep: 부품을 그대로 돌려주고, null은 담지 않는다', () => {
  const { keep, disposeAll } = createParts();
  const p = part('p', []);
  expect(keep(p)).toBe(p);
  expect(keep(null)).toBe(null);
  expect(() => disposeAll()).not.toThrow();
  expect(p.dispose).toHaveBeenCalledTimes(1);
});

// 두 틀의 disposeAll은 이 도우미를 쓴다(틀 index.js는 게임 폴더 기준 경로라 node에서 바로 불러올 수 없다)
test.each(['field', 'platform'])('틀(%s)의 index.js는 createParts의 keep·disposeAll을 쓴다', (template) => {
  const text = readFileSync(new URL(`../tools/templates/${template}/index.js`, import.meta.url), 'utf8');
  expect(text).toContain("import { createParts } from '../../kit/parts.js';");
  expect(text).toContain('const { keep, disposeAll } = createParts();');
  expect(text).toContain('dispose: disposeAll,');
  expect(text).not.toMatch(/parts\.pop\(\)/);
});
