import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { fitFov, createArenaView } from '../src/games/arena/scene.js';
import { createArenaState } from '../src/games/arena/rules.js';
import { WALLS, WALL_HEIGHT } from '../src/games/arena/map.js';
import { GUN_Y } from '../src/games/arena/characters.js';

const halfH = (fov, aspect) => Math.atan(Math.tan((fov * Math.PI) / 360) * aspect);

test('fitFov: 보통 가로 폰은 기본 50도', () => {
  expect(fitFov(915 / 412)).toBe(50);
  expect(fitFov(2)).toBe(50);
});

test('fitFov: 좁은 화면은 세로 시야를 넓혀 경기장 가로 폭을 지킨다', () => {
  const want = halfH(50, 1.9);
  for (const a of [16 / 9, 4 / 3, 1]) {
    expect(fitFov(a)).toBeGreaterThan(50);
    expect(halfH(fitFov(a), a)).toBeCloseTo(want, 6);
  }
});

// ---- 모델 대신 같은 이름 구조의 가짜 모델로 화면 로직을 돌려 본다 ----

const box = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
const q = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (deg * Math.PI) / 180).toArray();
const clip = (name, tracks) => new THREE.AnimationClip(name, 0.5, tracks);
const qt = (node, a, b) => new THREE.QuaternionKeyframeTrack(`${node}.quaternion`, [0, 0.5], [...q(a), ...q(b)]);

function fakeCharacter() {
  const top = new THREE.Group();
  const root = new THREE.Group();
  root.name = 'root';
  const torso = box();
  torso.name = 'torso';
  const arm = box();
  arm.name = 'arm-right';
  torso.add(arm);
  root.add(torso);
  top.add(root);
  top.userData.animations = [
    clip('idle', [qt('torso', 0, 2), qt('arm-right', 0, 5)]),
    clip('sprint', [qt('torso', 0, -10), qt('arm-right', 20, -20)]),
    clip('die', [qt('root', 0, 90), qt('arm-right', 0, 180)]),
    clip('holding-right', [qt('arm-right', -90, -90)]),
    clip('holding-right-shoot', [qt('torso', 0, 10), qt('arm-right', -90, -100)]),
  ];
  return top;
}

vi.mock('../src/kit/assets.js', () => ({
  assetUrl: (p) => p,
  loadModel: async (url) => {
    if (url.includes('characters/')) return fakeCharacter();
    const g = new THREE.Group();
    g.add(box());
    if (url.includes('crate') || url.includes('tree')) g.children[0].add(box());
    return g;
  },
}));

function noopCtx() {
  const store = {};
  return new Proxy(store, {
    get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })),
    set: (t, k, v) => {
      t[k] = v;
      return true;
    },
  });
}

let subs;
let engine;
beforeEach(() => {
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => noopCtx() }) });
  subs = new Set();
  engine = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(50, 915 / 412, 0.1, 500),
    renderer: { capabilities: { getMaxAnisotropy: () => 8 } },
    onUpdate(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
});
afterEach(() => vi.unstubAllGlobals());

const tick = (dt = 1 / 60) => subs.forEach((fn) => fn(dt));
const fakeJuice = () => ({
  flash: vi.fn(), burst: vi.fn(), shake: vi.fn(), hitstop: vi.fn(), vibrate: vi.fn(), popup: vi.fn(),
  tween: vi.fn(() => new Promise(() => {})),
});
const fakeSound = () => ({ play: vi.fn() });
const bulletMeshes = (scene) => {
  const out = [];
  scene.traverse((o) => o.isInstancedMesh && o.instanceMatrix.count === 32 && out.push(o));
  return out;
};

test('view: 카메라 (0, 18, 12)에서 원점, 시작 위치에 두 캐릭터와 블래스터', async () => {
  const state = createArenaState({ walls: WALLS, skills: ['dash', 'shield'] });
  const view = createArenaView(engine, state);
  await view.ready;
  tick();
  expect(engine.camera.position.toArray()).toEqual([0, 18, 12]);
  expect(engine.camera.fov).toBe(50);
  const arms = [];
  engine.scene.traverse((o) => o.name === 'arm-right' && arms.push(o));
  expect(arms).toHaveLength(2);
  for (const arm of arms) expect(arm.children.length).toBeGreaterThan(0);
  const xs = arms.map((a) => a.getWorldPosition(new THREE.Vector3()).x).sort((a, b) => a - b);
  expect(xs[0]).toBeLessThan(-6);
  expect(xs[1]).toBeGreaterThan(6);
  view.dispose();
});

test('view: 총알은 싸우는 중에만 보인다', async () => {
  const state = createArenaState({ walls: WALLS });
  const view = createArenaView(engine, state);
  await view.ready;
  state.bullets = [{ x: 0, z: 2, vx: 18, vz: 0, owner: 0 }, { x: 1, z: -2, vx: -18, vz: 0, owner: 1 }];
  view.sync(state, 1);
  expect(bulletMeshes(engine.scene).map((m) => m.count)).toEqual([0, 0]);
  state.phase = 'fight';
  view.sync(state, 1);
  expect(bulletMeshes(engine.scene).map((m) => m.count)).toEqual([2, 2]);
  state.phase = 'roundOver';
  view.sync(state, 1);
  expect(bulletMeshes(engine.scene).map((m) => m.count)).toEqual([0, 0]);
  view.dispose();
});

test('view: 명중·탈락·스킬 연출이 정해진 값으로 불린다', async () => {
  const state = createArenaState({ walls: WALLS, skills: ['dash', 'heal'] });
  const view = createArenaView(engine, state);
  await view.ready;
  const juice = fakeJuice();
  const sound = fakeSound();
  view.playEvents([{ type: 'fire', who: 0, x: -7, z: 0 }], juice, sound);
  view.playEvents([{ type: 'hit', who: 1, x: 8, z: 0 }], juice, sound);
  expect(juice.flash).toHaveBeenCalledTimes(1);
  expect(juice.shake).toHaveBeenCalledWith(0.2);
  expect(juice.hitstop).toHaveBeenCalledWith(60);
  expect(juice.vibrate).toHaveBeenCalledWith(30);
  expect(juice.popup.mock.calls[0][0]).toBe('-10');
  view.playEvents([{ type: 'ko', who: 1 }, { type: 'round', who: 0 }], juice, sound);
  expect(juice.vibrate).toHaveBeenLastCalledWith([60, 40, 60]);
  expect(juice.tween.mock.calls[0][1]).toBe('h');
  view.playEvents([{ type: 'skill', who: 1, x: 8, z: 0 }], juice, sound);
  expect(juice.popup).toHaveBeenLastCalledWith('+30', expect.any(THREE.Vector3));
  const names = sound.play.mock.calls.map((c) => c[0]);
  expect(names).toEqual(['arena-fire', 'arena-hit', 'arena-ko', 'arena-round', 'arena-heal']);
  view.dispose();
});

test('view: 대시 자국이 보였다 사라지고, 탈락해 튕긴 캐릭터는 다음 판에 제자리에 똑바로 다시 보인다', async () => {
  const state = createArenaState({ walls: WALLS });
  const view = createArenaView(engine, state);
  await view.ready;
  // 1P(왼쪽) → 2P 순서. body는 탈락 점프를 맡고, 그 부모가 경기장 위치
  const bodies = [];
  engine.scene.traverse((o) => o.name === 'root' && bodies.push(o.parent.parent));
  bodies.sort((a, b) => a.parent.position.x - b.parent.position.x);
  const streaks = [];
  engine.scene.traverse((o) => o.isMesh && o.geometry.type === 'PlaneGeometry' && o.material.blending === THREE.AdditiveBlending && streaks.push(o));
  expect(streaks).toHaveLength(2);

  state.phase = 'fight';
  let dashing = null;
  for (let i = 0; i < 30; i++) {
    state.players[0].x += 0.1;
    state.players[0].dashT = i < 10 ? 0.2 : 0;
    view.sync(state, 1);
    tick();
    if (i === 9) dashing = streaks[0].visible;
  }
  expect(dashing).toBe(true);
  expect(streaks[0].visible).toBe(false);

  // 탈락: 튕겨 오르는 중간(ko.h = 0.5)에서 멈춘 모습
  const juice = {
    ...fakeJuice(),
    tween: vi.fn((obj, key) => {
      obj[key] = 0.5;
      return new Promise(() => {});
    }),
  };
  state.players[1].hp = 0;
  state.phase = 'roundOver';
  view.sync(state, 1);
  view.playEvents([{ type: 'ko', who: 1 }], juice, fakeSound());
  tick();
  const knocked = bodies[1];
  const model = knocked.children[0];
  expect(knocked.position.y).toBeCloseTo(0.8, 6);
  expect(model.rotation.y).toBeCloseTo(Math.PI, 6);

  // 다음 판: 상태가 처음으로 돌아가면(큰 순간이동 포함) 몸이 제자리·똑바로, 장면에 보인다
  const fresh = createArenaState({ walls: WALLS });
  view.sync(fresh, 1);
  for (let i = 0; i < 30; i++) tick(0);
  for (let i = 0; i < 30; i++) tick();
  view.sync(fresh, 0.5);
  expect(knocked.position.toArray()).toEqual([0, 0, 0]);
  expect(model.rotation.y).toBe(0);
  let shown = true;
  let top = model;
  for (; top.parent; top = top.parent) shown &&= top.visible;
  expect(top).toBe(engine.scene);
  expect(shown).toBe(true);
  expect(bodies.map((b) => b.parent.position.x)).toEqual(fresh.players.map((p) => p.x));
  view.dispose();
});

test('view: dispose는 장면을 원래대로 비우고 구독을 끊는다', async () => {
  const before = engine.scene.children.length;
  const view = createArenaView(engine, createArenaState({ walls: WALLS }));
  await view.ready;
  expect(engine.scene.children.length).toBeGreaterThan(before);
  expect(engine.scene.background).not.toBe(null);
  view.dispose();
  view.dispose();
  expect(engine.scene.children.length).toBe(before);
  expect(engine.scene.background).toBe(null);
  expect(engine.scene.fog).toBe(null);
  expect(subs.size).toBe(0);
});

test('view: 모델을 받기 전에 dispose해도 나중에 장면에 붙지 않는다', async () => {
  const view = createArenaView(engine, createArenaState({ walls: WALLS }));
  view.dispose();
  await view.ready;
  expect(engine.scene.children.length).toBe(0);
});

test('view: 시작할 때 두 캐릭터는 서로를 본다 (1P +x, 2P -x)', async () => {
  const view = createArenaView(engine, createArenaState({ walls: WALLS }));
  await view.ready;
  for (let i = 0; i < 30; i++) tick();
  const bodies = [];
  engine.scene.traverse((o) => o.name === 'root' && bodies.push(o.parent.parent));
  bodies.sort((a, b) => a.parent.position.x - b.parent.position.x);
  expect(bodies[0].rotation.y).toBeCloseTo(Math.PI / 2, 3);
  expect(bodies[1].rotation.y).toBeCloseTo(-Math.PI / 2, 3);
  view.dispose();
});

test('총알은 상자 윗면보다 낮게 날아 상자 옆면에서 멈춰 보인다', () => {
  expect(GUN_Y).toBeLessThan(WALL_HEIGHT);
  expect(GUN_Y).toBeGreaterThan(1.5);
});

test('view: 총알은 밝은 색(톤매핑 없음)으로 그린다', async () => {
  const view = createArenaView(engine, createArenaState({ walls: WALLS }));
  await view.ready;
  const [dart, glow] = bulletMeshes(engine.scene);
  expect(dart.material.toneMapped).toBe(false);
  expect(glow.material.toneMapped).toBe(false);
  view.dispose();
});
