import { test, expect } from 'vitest';
import { isDebug } from '../src/kit/debug.js';

test('debug=1은 주소 쿼리나 해시 뒤 쿼리 어느 쪽이든 켠다', () => {
  expect(isDebug({ search: '?debug=1', hash: '' })).toBe(true);
  expect(isDebug({ search: '', hash: '#/play/arena/solo?debug=1' })).toBe(true);
  expect(isDebug({ search: '', hash: '#/play/arena/solo' })).toBe(false);
  expect(isDebug({ search: '?debug=0', hash: '#/?debug=2' })).toBe(false);
});
