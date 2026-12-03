import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { createObbyView, createGhostView } from '../src/games/obby/scene.js';
import { COURSE } from '../src/games/obby/course.js';
import { OBBY, topOf } from '../src/games/obby/rules.js';

const box = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());

function fakeCharacter() {
  const top = new THREE.Group();
  const root = new THREE.Group();
  root.name = 'root';
  root.add(box());
  top.add(root);
  const clip = (name) => new THREE.AnimationClip(name, 0.5, [
    new THREE.VectorKeyframeTrack('root.position', [0, 0.5], [0, 0, 0, 0, 0.1, 0]),
  ]);
  top.userData.animations = ['idle', 'walk', 'sprint'].map(clip);
  return top;
}

// 캐릭터 모델을 줄 때마다 그 재질을 남겨 둔다(유령이 원래 재질을 바꾸지 않는지 본다)
const made = vi.hoisted(() => ({ mats: [], urls: [] }));

vi.mock('../src/kit/assets.js', () => ({
  assetUrl: (p) => p,
  loadModel: async (url) => {
    if (url.includes('characters/')) {
      const c = fakeCharacter();
      const mats = [];
      c.traverse((o) => o.isMesh && mats.push(o.material));
      made.mats.push(mats);
      made.urls.push(url);
      return c;
    }
    const g = new THREE.Group();
    g.add(box());
    return g;
  },
}));

function noopCtx() {
  return new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })),
    set: (t, k, v) => {
      t[k] = v;
      return true;
    },
  });
}

let engine;
beforeEach(() => {
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => noopCtx() }) });
  engine = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, 915 / 412, 0.1, 500) };
});
afterEach(() => vi.unstubAllGlobals());

const start = COURSE[0];
const ch = (z = start.pos[2]) => ({
  position: { x: 0, y: topOf(start) + OBBY.halfHeight + OBBY.radius, z },
  velocity: { x: 0, y: 0, z: -6 },
  grounded: true,
});
const fakeJuice = () => ({ tween: vi.fn(() => new Promise(() => {})), burst: vi.fn(), shake: vi.fn(), vibrate: vi.fn(), flash: vi.fn() });

test('view: 카메라는 캐릭터 뒤(+z)·위에서 앞(-z)을 보고, 움직이는 조각이 시각에 따라 옮겨진다', async () => {
  const view = createObbyView(engine, COURSE);
  await view.ready;
  view.snap(ch());
  const p = ch().position;
  expect(engine.camera.position.z).toBeCloseTo(p.z + 6, 6);
  expect(engine.camera.position.y).toBeCloseTo(p.y + 3, 6);
  const dir = engine.camera.getWorldDirection(new THREE.Vector3());
  expect(dir.z).toBeLessThan(-0.8);
  for (let i = 0; i < 10; i++) view.update(1 / 60, ch(p.z - i * 0.1), 1 + i / 60);
  const meshes = [];
  engine.scene.traverse((o) => o.isMesh && meshes.push(o));
  expect(meshes.length).toBeGreaterThan(5);
  view.dispose();
});

test('view: 체크포인트에서 깃발이 올라가고(tween) 소리가 난다, 골인·떨어짐도 예외 없음', async () => {
  const view = createObbyView(engine, COURSE);
  await view.ready;
  view.snap(ch());
  const juice = fakeJuice();
  const sound = { play: vi.fn() };
  view.playEvents([{ type: 'jump' }, { type: 'land', speed: 12 }, { type: 'checkpoint', index: 1 }, { type: 'bonk' }], juice, sound);
  const cp = COURSE.find((q) => q.checkpoint);
  expect(juice.tween).toHaveBeenCalledWith(expect.anything(), 'y', topOf(cp), 650, 'outBack');
  view.playEvents([{ type: 'fall' }, { type: 'fall', index: 3 }, { type: 'finish' }], juice, sound);
  expect(juice.flash).toHaveBeenCalledTimes(1);
  expect(sound.play.mock.calls.map((c) => c[0])).toEqual(['obby-checkpoint', 'obby-bonk', 'obby-fall', 'obby-fall', 'obby-finish']);
  view.reset();
  view.dispose();
});

test('view: dispose는 장면·배경·안개를 원래대로, 모델을 받기 전에 dispose해도 나중에 붙지 않는다', async () => {
  const view = createObbyView(engine, COURSE);
  await view.ready;
  expect(engine.scene.background).not.toBe(null);
  view.dispose();
  view.dispose();
  expect(engine.scene.children).toHaveLength(0);
  expect(engine.scene.background).toBe(null);
  expect(engine.scene.fog).toBe(null);

  const early = createObbyView(engine, COURSE);
  early.dispose();
  await early.ready;
  expect(engine.scene.children).toHaveLength(0);
});

test('view.pose: 다른 폰에 보낼 내 자세(캡슐 가운데, 몸 방향, 동작 이름)', async () => {
  const view = createObbyView(engine, COURSE);
  await view.ready;
  view.snap(ch());
  expect(view.pose(ch())).toEqual({ x: 0, y: ch().position.y, z: start.pos[2], ry: Math.PI, anim: 'idle' });
  for (let i = 0; i < 30; i++) view.update(1 / 60, ch(), i / 60);
  expect(view.pose(ch()).anim).toBe('sprint');
  view.dispose();
});

test('ghost: character-a, 반투명 복제 재질, 그림자 없음, 원래 재질은 그대로, null이면 숨김, dispose하면 빠진다', async () => {
  const ghost = createGhostView(engine);
  await ghost.ready;
  expect(made.urls.at(-1)).toContain('character-a.glb');
  const meshes = [];
  engine.scene.traverse((o) => o.isMesh && meshes.push(o));
  expect(meshes.length).toBeGreaterThan(0);
  const originals = made.mats.at(-1);
  for (const m of meshes) {
    expect(m.castShadow).toBe(false);
    expect(m.material.transparent).toBe(true);
    expect(m.material.opacity).toBeCloseTo(0.5, 6);
    expect(originals).not.toContain(m.material);
  }
  for (const mat of originals) {
    expect(mat.transparent).toBe(false);
    expect(mat.opacity).toBe(1);
  }
  const root = engine.scene.children[0];
  ghost.update(1 / 60, null);
  expect(root.visible).toBe(false);
  ghost.update(1 / 60, { x: 1, y: 2, z: -3, ry: 0.5, anim: 'walk' });
  expect(root.visible).toBe(true);
  expect(root.position.x).toBe(1);
  expect(root.position.y).toBeCloseTo(2 - OBBY.halfHeight - OBBY.radius - 0.02, 6);
  expect(root.position.z).toBe(-3);
  expect(() => ghost.update(1 / 60, { x: 1, y: 2, z: -3, ry: 0, anim: 'constructor' })).not.toThrow();
  const disposed = vi.spyOn(meshes[0].material, 'dispose');
  ghost.dispose();
  ghost.dispose();
  expect(disposed).toHaveBeenCalledTimes(1);
  expect(engine.scene.children).toHaveLength(0);

  const early = createGhostView(engine);
  early.dispose();
  await early.ready;
  expect(engine.scene.children).toHaveLength(0);
});
