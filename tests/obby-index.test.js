import { test, expect, vi, beforeEach } from 'vitest';

// 점프 챌린지 조립부(index.js)만 본다. 물리·화면·입력·각자 폰은 dispose 횟수를 세는 가짜로 바꾼다
const fake = vi.hoisted(() => {
  const f = { made: {}, fail: null };
  f.part = (name, extra = {}) => {
    if (f.fail === name) throw new Error(`${name} 실패`);
    const p = { ...extra, dispose: vi.fn() };
    f.made[name] = p;
    return p;
  };
  return f;
});
vi.mock('../src/kit/assets.js', () => ({ assetUrl: (p) => p }));
vi.mock('../src/kit/storage.js', () => ({ getBest: () => null, setBest: () => false }));
vi.mock('../src/kit/physics.js', () => ({
  createPhysics: async () => fake.part('physics'),
  subSteps: (dt) => ({ n: 1, h: dt }),
}));
vi.mock('../src/kit/input/platformer.js', () => ({ createPlatformerPad: () => fake.part('pad', { read: () => ({}) }) }));
vi.mock('../src/games/obby/scene.js', () => ({
  createObbyView: () => fake.part('view', { ready: Promise.resolve(), snap() {} }),
  createGhostView: () => fake.part('ghost', { ready: Promise.resolve() }),
}));
vi.mock('../src/games/obby/sim.js', () => ({ createObbySim: () => fake.part('sim', { character: {} }) }));
vi.mock('../src/games/obby/hud.js', () => ({ createHud: () => fake.part('hud') }));
vi.mock('../src/games/obby/online.js', () => ({
  createObbyRace: () => fake.part('race'),
  spawnShift: () => 1,
}));

const { default: createObby } = await import('../src/games/obby/index.js');

const ctx = (mode = 'solo') => ({
  engine: {},
  ui: {},
  sound: { load: async () => {} },
  juice: {},
  layer: {},
  onExit: () => {},
  mode,
  room: mode === 'online' ? { role: 'host' } : undefined,
});
const disposed = (name) => fake.made[name]?.dispose.mock.calls.length ?? 0;

beforeEach(() => {
  fake.made = {};
  fake.fail = null;
});

test('준비 중 createHud가 실패하면 그때까지 만든 물리·화면·시뮬레이션을 한 번씩 치우고 오류를 넘긴다', async () => {
  fake.fail = 'hud';
  await expect(createObby(ctx())).rejects.toThrow('hud 실패');
  expect(disposed('physics')).toBe(1);
  expect(disposed('view')).toBe(1);
  expect(disposed('sim')).toBe(1);
  expect(fake.made.pad).toBeUndefined();
});

test('각자 폰 준비 중 같이 달리기가 실패해도 유령·입력·HUD까지 모두 치운다', async () => {
  fake.fail = 'race';
  await expect(createObby(ctx('online'))).rejects.toThrow('race 실패');
  for (const name of ['physics', 'view', 'ghost', 'sim', 'hud', 'pad']) expect(disposed(name)).toBe(1);
});

test('dispose: 만든 것을 모두 한 번씩 치우고, 하나가 실패해도 나머지를 치운다', async () => {
  const game = await createObby(ctx('online'));
  fake.made.hud.dispose.mockImplementation(() => {
    throw new Error('hud 정리 실패');
  });
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => game.dispose()).not.toThrow();
  for (const name of ['physics', 'view', 'ghost', 'sim', 'hud', 'pad', 'race']) expect(disposed(name)).toBe(1);
  expect(error).toHaveBeenCalledTimes(1);
  error.mockRestore();
});
