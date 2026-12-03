import { test, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import { shakeOffset, ease, createJuice } from '../src/kit/juice.js';

afterEach(() => vi.useRealTimers());

function fakeEngine() {
  return {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    renderer: { domElement: {} },
    setTimeScale: vi.fn(),
  };
}

test('shakeOffset: 끝나면 0, 시작은 intensity 이내', () => {
  expect(shakeOffset(200, 200, 0.3, 1)).toEqual({ x: 0, y: 0 });
  const o = shakeOffset(0, 200, 0.3, 1);
  expect(Math.hypot(o.x, o.y)).toBeLessThanOrEqual(0.3 + 1e-9);
});

test('ease 양 끝값', () => {
  expect(ease.outCubic(0)).toBe(0);
  expect(ease.outCubic(1)).toBe(1);
  expect(ease.outBack(1)).toBeCloseTo(1);
  expect(ease.linear(0.4)).toBe(0.4);
});

test('hitstop: 0으로 멈췄다가 시간이 지나면 1로 복구', () => {
  vi.useFakeTimers();
  const e = fakeEngine();
  const j = createJuice(e);
  j.hitstop(70);
  expect(e.setTimeScale).toHaveBeenLastCalledWith(0);
  vi.advanceTimersByTime(69);
  expect(e.setTimeScale).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(2);
  expect(e.setTimeScale).toHaveBeenLastCalledWith(1);
  expect(e.setTimeScale).toHaveBeenCalledTimes(2);
});

test('hitstop: 겹치면 종료 시각이 늘어나고 일찍 복구하지 않는다', () => {
  vi.useFakeTimers();
  const e = fakeEngine();
  const j = createJuice(e);
  j.hitstop(100);
  vi.advanceTimersByTime(60);
  j.hitstop(100); // 끝: 160ms
  vi.advanceTimersByTime(60); // 120ms: 첫 타이머였다면 이미 복구됐을 시점
  expect(e.setTimeScale).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(50); // 170ms
  expect(e.setTimeScale).toHaveBeenLastCalledWith(1);
  expect(e.setTimeScale).toHaveBeenCalledTimes(2);
});

test('flash: 공유 재질을 건드리지 않고 원래 재질로 복구', () => {
  const j = createJuice(fakeEngine());
  const shared = new THREE.MeshStandardMaterial({ color: 0x3366ff });
  const geo = new THREE.BoxGeometry();
  const a = new THREE.Mesh(geo, shared);
  const b = new THREE.Mesh(geo, shared); // 클론처럼 같은 재질 공유
  const root = new THREE.Group().add(a);
  j.flash(root, 100);
  expect(a.material).not.toBe(shared);
  expect(b.material).toBe(shared);
  expect(shared.color.getHex()).toBe(0x3366ff);
  j.flash(root, 100); // 번쩍이는 중 재호출
  j.update(0.05);
  expect(a.material).not.toBe(shared);
  j.update(0.2);
  expect(a.material).toBe(shared);
  expect(shared.color.getHex()).toBe(0x3366ff);
});

test('shake: 게임이 카메라를 매 프레임 쓰는 경우 끝나면 게임 위치 그대로', () => {
  const e = fakeEngine();
  const j = createJuice(e);
  j.shake(0.3, 200);
  let moved = false;
  for (let i = 0; i < 30; i++) {
    e.camera.position.set(1, 2, 3);
    j.update(1 / 60);
    if (i < 5 && !e.camera.position.equals(new THREE.Vector3(1, 2, 3))) moved = true;
  }
  expect(moved).toBe(true);
  expect(e.camera.position.toArray()).toEqual([1, 2, 3]);
});

test('shake: 게임이 카메라를 건드리지 않는 경우에도 밀리지 않음', () => {
  const e = fakeEngine();
  e.camera.position.set(1, 2, 3);
  const j = createJuice(e);
  j.shake(0.3, 200);
  for (let i = 0; i < 30; i++) j.update(1 / 60);
  expect(e.camera.position.x).toBeCloseTo(1, 12);
  expect(e.camera.position.y).toBeCloseTo(2, 12);
  expect(e.camera.position.z).toBeCloseTo(3, 12);
});

test('burst: 200개 풀 한 번의 draw call, 오래된 슬롯 재사용', () => {
  const e = fakeEngine();
  const j = createJuice(e);
  const meshes = e.scene.children.filter((o) => o.isInstancedMesh);
  expect(meshes).toHaveLength(1);
  expect(meshes[0].count).toBe(200);
  for (let i = 0; i < 30; i++) j.burst(new THREE.Vector3(), { count: 20 });
  expect(e.scene.children.filter((o) => o.isInstancedMesh)).toHaveLength(1);
  j.update(0.6); // 수명 0.5초 경과 -> 모두 숨김
  const m = new THREE.Matrix4();
  meshes[0].getMatrixAt(0, m);
  expect(m.elements[0]).toBe(0);
});

test('tween: 끝값에 도달하면 resolve', async () => {
  const j = createJuice(fakeEngine());
  const o = { x: 0 };
  const p = j.tween(o, 'x', 10, 100);
  j.update(0.05);
  expect(o.x).toBeGreaterThan(0);
  expect(o.x).toBeLessThan(10);
  j.update(0.1);
  await p;
  expect(o.x).toBe(10);
});

test('vibrate: navigator가 없어도 예외 없음', () => {
  const j = createJuice(fakeEngine());
  expect(() => j.vibrate(50)).not.toThrow();
});

// 팝업 시험용: 최소한의 document와 canvas 부모
function popupEnv() {
  const els = [];
  vi.stubGlobal('document', {
    createElement() {
      const el = { style: {}, textContent: '', removed: false, remove() { this.removed = true; } };
      els.push(el);
      return el;
    },
  });
  const host = { append: vi.fn() };
  const e = fakeEngine();
  e.renderer = { domElement: { parentElement: host, clientWidth: 800, clientHeight: 400 } };
  return { e, els };
}

test('popup: 카메라를 옮긴 직후에도 새 위치로 투영하고, 카메라 뒤는 숨긴다', () => {
  const { e, els } = popupEnv();
  const j = createJuice(e);
  // 카메라는 -z를 본다. (0,0,-10)으로 옮기면 (0,0,-5)는 카메라 뒤다
  e.camera.position.set(0, 0, -10);
  j.popup('-10', new THREE.Vector3(0, 0, -5));
  j.popup('-10', new THREE.Vector3(0, 0, -20));
  j.update(0.016);
  expect(els[0].style.visibility).toBe('hidden');
  expect(els[1].style.visibility).toBe('visible');
  vi.unstubAllGlobals();
});

test('dispose: 히트스톱 타이머를 취소해 나중에 시간 배율을 건드리지 않는다', () => {
  vi.useFakeTimers();
  const e = fakeEngine();
  const j = createJuice(e);
  j.hitstop(60);
  j.dispose();
  const calls = e.setTimeScale.mock.calls.length;
  vi.advanceTimersByTime(200);
  expect(e.setTimeScale.mock.calls.length).toBe(calls);
  expect(vi.getTimerCount()).toBe(0);
});

test('dispose: 파티클 메시를 장면에서 빼고 geometry/material을 해제', () => {
  const e = fakeEngine();
  const j = createJuice(e);
  const mesh = e.scene.children.find((o) => o.isInstancedMesh);
  const g = vi.spyOn(mesh.geometry, 'dispose');
  const m = vi.spyOn(mesh.material, 'dispose');
  j.dispose();
  expect(e.scene.children.includes(mesh)).toBe(false);
  expect(g).toHaveBeenCalled();
  expect(m).toHaveBeenCalled();
});

test('dispose: 번쩍이던 메시는 원래 재질로 돌리고 흰 재질은 해제', () => {
  const e = fakeEngine();
  const j = createJuice(e);
  const shared = new THREE.MeshStandardMaterial();
  const a = new THREE.Mesh(new THREE.BoxGeometry(), shared);
  j.flash(a, 100);
  const white = a.material;
  const wd = vi.spyOn(white, 'dispose');
  j.dispose();
  expect(a.material).toBe(shared);
  expect(wd).toHaveBeenCalled();
});

test('dispose: 팝업을 지우고, 그 뒤 호출은 아무 일도 하지 않는다', () => {
  const { e, els } = popupEnv();
  const j = createJuice(e);
  e.camera.position.set(0, 0, 10);
  j.popup('-10', new THREE.Vector3());
  j.dispose();
  expect(els[0].removed).toBe(true);
  expect(() => {
    j.update(0.016);
    j.burst(new THREE.Vector3());
    j.popup('x', new THREE.Vector3());
    j.flash(new THREE.Group(), 100);
    j.hitstop(60);
    j.dispose();
  }).not.toThrow();
  expect(els).toHaveLength(1);
  expect(e.setTimeScale).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});
