import { test, expect } from 'vitest';
import * as THREE from 'three';
import { followPose, createFollowCamera } from '../src/kit/follow-camera.js';

const target = { x: 2, y: 1, z: -10 };

test('followPose: 캐릭터 뒤(+z) 6m, 위 3m에서 앞쪽(-z)을 본다', () => {
  const { pos, look } = followPose(target);
  expect(pos).toEqual({ x: 2, y: 4, z: -4 });
  expect(look.x).toBe(2);
  expect(look.z).toBeLessThan(target.z);
  expect(look.y).toBeGreaterThan(target.y);
});

test('snap: 바로 제자리, 화면 위쪽이 -z(앞)', () => {
  const cam = new THREE.PerspectiveCamera(50, 2, 0.1, 100);
  const follow = createFollowCamera(cam);
  follow.snap(target);
  expect(cam.position.toArray()).toEqual([2, 4, -4]);
  const dir = cam.getWorldDirection(new THREE.Vector3());
  expect(dir.z).toBeLessThan(-0.8);
  expect(dir.y).toBeLessThan(0);
  expect(Math.abs(dir.x)).toBeLessThan(1e-9);
});

test('update: 부드럽게 따라가고, 큰 dt에도 지나치지 않는다', () => {
  const cam = new THREE.PerspectiveCamera(50, 2, 0.1, 100);
  const follow = createFollowCamera(cam);
  follow.snap({ x: 0, y: 0, z: 0 });
  follow.update(target, 1 / 60);
  const d1 = cam.position.distanceTo(new THREE.Vector3(2, 4, -4));
  expect(d1).toBeGreaterThan(0.5);
  for (let i = 0; i < 120; i++) follow.update(target, 1 / 60);
  expect(cam.position.distanceTo(new THREE.Vector3(2, 4, -4))).toBeLessThan(0.01);
  follow.snap({ x: 0, y: 0, z: 0 });
  follow.update(target, 5);
  expect(cam.position.z).toBeGreaterThanOrEqual(-4 - 1e-9);
  expect(cam.position.z).toBeLessThanOrEqual(6);
});

test('update: 매 프레임 위치를 다시 써서 흔들림 오프셋이 쌓이지 않는다', () => {
  const cam = new THREE.PerspectiveCamera(50, 2, 0.1, 100);
  const follow = createFollowCamera(cam);
  follow.snap(target);
  cam.position.x += 0.3; // juice.shake가 더한 것처럼
  follow.update(target, 0);
  expect(cam.position.toArray()).toEqual([2, 4, -4]);
});
