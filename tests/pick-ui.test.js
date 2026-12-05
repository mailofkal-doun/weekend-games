import { test, expect } from 'vitest';
import { pickToggle, pickDefaults } from '../src/hub/pick-ui.js';
import { playerOf } from '../src/kit/players.js';

test('pickDefaults: 첫 자리는 지금 하는 사람, 둘째 자리는 손님', () => {
  const list = [playerOf(0, 0), playerOf(1, 1)];
  expect(pickDefaults(list, '1.1')).toEqual(['1.1', null]);
  expect(pickDefaults(list, '9.9')).toEqual([null, null]);
  expect(pickDefaults([], null)).toEqual([null, null]);
});

test('pickToggle: 한 사람은 한 자리에만. 다른 자리에 있던 같은 사람은 손님으로', () => {
  expect(pickToggle(['0.0', null], 1, '1.1')).toEqual(['0.0', '1.1']);
  expect(pickToggle(['0.0', '1.1'], 1, '0.0')).toEqual([null, '0.0']);
  expect(pickToggle(['0.0', '1.1'], 0, null)).toEqual([null, '1.1']);
  expect(pickToggle([null, null], 0, null)).toEqual([null, null]);
  const sel = ['0.0', null];
  pickToggle(sel, 1, '0.0');
  expect(sel).toEqual(['0.0', null]);
});
