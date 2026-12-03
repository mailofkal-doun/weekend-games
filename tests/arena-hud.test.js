import { test, expect } from 'vitest';
import { hpPercent, scoreText, countdownLabel, eventBanner, playerLabels } from '../src/games/arena/hud.js';

test('hpPercent: 0~100으로 자르고 숫자가 아니면 0', () => {
  expect(hpPercent(100)).toBe(100);
  expect(hpPercent(55)).toBe(55);
  expect(hpPercent(-5)).toBe(0);
  expect(hpPercent(150)).toBe(100);
  expect(hpPercent(NaN)).toBe(0);
  expect(hpPercent('<b>')).toBe(0);
});

test('scoreText: "1 : 0", 이상한 값은 0', () => {
  expect(scoreText([1, 0])).toBe('1 : 0');
  expect(scoreText([2, 1])).toBe('2 : 1');
  expect(scoreText([NaN, '<i>'])).toBe('0 : 0');
});

test('countdownLabel: 남은 시간을 올림한 3, 2, 1', () => {
  expect(countdownLabel({ phase: 'countdown', phaseTime: 3 })).toBe('3');
  expect(countdownLabel({ phase: 'countdown', phaseTime: 2.4 })).toBe('3');
  expect(countdownLabel({ phase: 'countdown', phaseTime: 1 })).toBe('1');
  expect(countdownLabel({ phase: 'countdown', phaseTime: 0.01 })).toBe('1');
  expect(countdownLabel({ phase: 'fight', phaseTime: 0 })).toBe(null);
  expect(countdownLabel({ phase: 'roundOver', phaseTime: 1.5 })).toBe(null);
});

test('eventBanner: 탈락, 득점, 다음 라운드를 차례로 큰 글씨로', () => {
  const labels = ['1P', '컴퓨터'];
  expect(eventBanner([{ type: 'hit', who: 1 }], labels, 1)).toBe(null);
  expect(eventBanner([{ type: 'ko', who: 1 }, { type: 'round', who: 0 }], labels, 1)).toEqual(['탈락!', '1P 득점!', '2라운드']);
  expect(eventBanner([{ type: 'ko', who: 0 }, { type: 'round', who: 1 }], labels, 2)).toEqual(['탈락!', '컴퓨터 득점!', '3라운드']);
  expect(eventBanner([{ type: 'ko', who: 0 }, { type: 'round', who: 1 }, { type: 'match', who: 1 }], labels, 3))
    .toEqual(['탈락!', '컴퓨터 최종 승리!']);
  expect(eventBanner([{ type: 'ko', who: 0 }, { type: 'round', who: '<img>' }], labels, '<b>')).toEqual(['탈락!', '1P 득점!', '2라운드']);
});

test('playerLabels: 혼자면 상대는 컴퓨터', () => {
  expect(playerLabels('solo')).toEqual(['1P', '컴퓨터']);
  expect(playerLabels('local2p')).toEqual(['1P', '2P']);
});
