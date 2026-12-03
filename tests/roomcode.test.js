import { test, expect } from 'vitest';
import { generateCode, isValidCode, peerIdFor, isTimedOut } from '../src/kit/net/roomcode.js';

test('generateCode: 4자리, 앞자리 0 포함', () => {
  expect(generateCode(() => 0)).toBe('0000');
  expect(generateCode(() => 0.99999)).toBe('9999');
  expect(generateCode(() => 0.0042)).toBe('0042');
  expect(generateCode(() => 1)).toBe('9999');
  expect(isValidCode(generateCode())).toBe(true);
});

test('isValidCode: 숫자 4자리만', () => {
  expect(isValidCode('0420')).toBe(true);
  expect(isValidCode('42')).toBe(false);
  expect(isValidCode('12345')).toBe(false);
  expect(isValidCode('12a4')).toBe(false);
  expect(isValidCode(' 123')).toBe(false);
  expect(isValidCode(1234)).toBe(false);
});

test('peerIdFor: 개인 정보 없는 고정 앞머리 + 코드', () => {
  expect(peerIdFor('0420')).toBe('wg-k7q2-0420');
});

test('isTimedOut: 3초를 넘으면 끊김', () => {
  expect(isTimedOut(1000, 3999)).toBe(false);
  expect(isTimedOut(1000, 4001)).toBe(true);
  expect(isTimedOut(1000, 1500, 400)).toBe(true);
});
