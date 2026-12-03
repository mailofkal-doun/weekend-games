import { test, expect } from 'vitest';
import buildlog from '../src/data/buildlog.json';
import credits from '../src/data/credits.json';
import { validateEntry, subjectParticle } from '../src/hub/buildlog.js';

test('실제 제작 기록 전체가 형식을 통과', () => {
  expect(buildlog.length).toBeGreaterThan(0);
  for (const e of buildlog) expect(validateEntry(e)).toEqual([]);
});
test('잘못된 항목은 오류 목록을 돌려준다', () => {
  expect(validateEntry({ at: 'x', by: '', said: '', change: '', minutes: -1 }).length).toBeGreaterThan(0);
  expect(validateEntry({ at: '2026-12-05T10:00:00+09:00', by: '가나다라마바사아자차카', said: 'a', change: 'b', minutes: 3 }))
    .toContain('by는 10자 이하');
  expect(validateEntry({ at: '2026-12-05T10:00:00+09:00', by: 'a', said: 'a', change: 'b', minutes: 1.5 }))
    .toContain('minutes는 0~240 정수');
  expect(validateEntry(null).length).toBeGreaterThan(0);
});
test('크레딧 형식', () => {
  expect(Array.isArray(credits.planners)).toBe(true);
  expect(typeof credits.maker).toBe('string');
  expect(typeof credits.assets).toBe('string');
  expect(credits.font).toBe('Black Han Sans (SIL Open Font License 1.1)');
});

test('별명 뒤 조사', () => {
  expect(subjectParticle('삼촌')).toBe('이');
  expect(subjectParticle('나비')).toBe('가');
  expect(subjectParticle('Sky')).toBe('가');
});
