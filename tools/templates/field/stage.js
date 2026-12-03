import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { createLights, createSky, disposeInstances, instanceModel } from '../../kit/scenery.js';
import { TUNE } from './rules.js';

const TILE = 2; // 바닥 칸 한 변(m)
const RIM = 3; // 땅 끝에서 섬 가장자리까지(m)
const FENCE_OUT = 0.6; // 울타리는 땅 끝에서 이만큼 바깥(m)
const DECOR_OUT = 1.8; // 장식은 땅 끝에서 이만큼 바깥(m)

// 플랫포머 모델은 원점이 1×1칸 모서리(x 0~1, z -1~0)라 칸 가운데로 옮긴다
const CELL_CENTER = new Matrix4().makeTranslation(-0.5, 0, 0.5);
// 울타리 판은 칸 안 x≈0.91에 z 방향으로 서 있다
const FENCE_CENTER = new Matrix4().makeTranslation(-0.91, 0, 0.5);

/** 울타리 밖 장식. u·v는 땅 끝 바깥 줄 위의 자리(-1~1). 카메라가 있는 +z 쪽에는 키 큰 나무를 두지 않는다 */
const DECOR = [
  { model: 'tree', u: -1, v: -1, s: 1.8 },
  { model: 'tree', u: 1, v: -1, s: 1.6 },
  { model: 'tree', u: -1, v: -0.2, s: 1.5 },
  { model: 'tree', u: 1, v: 0.1, s: 1.7 },
  { model: 'flowers', u: 0, v: -1, s: 1.8 },
  { model: 'flowers', u: -1, v: 0.7, s: 1.6 },
  { model: 'flowers', u: 1, v: -0.6, s: 1.6 },
  { model: 'flowers', u: 0.4, v: 1, s: 1.6 },
];

const up = new Vector3(0, 1, 0);

function place(x, z, rotY, [sx, sy, sz], offset) {
  const q = new Quaternion().setFromAxisAngle(up, rotY);
  return new Matrix4().compose(new Vector3(x, 0, z), q, new Vector3(sx, sy, sz)).multiply(offset);
}

/** 두 색 바둑판 무늬(한 칸 = 텍스처 한 픽셀) */
function checkerTexture(a, b) {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 2;
  const g = c.getContext('2d');
  g.fillStyle = a;
  g.fillRect(0, 0, 2, 2);
  g.fillStyle = b;
  g.fillRect(0, 0, 1, 1);
  g.fillRect(1, 1, 1, 1);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.magFilter = NearestFilter;
  return t;
}

/** 땅 네 변을 따라 약 2m짜리 울타리 판 */
function fenceMatrices(r) {
  const n = Math.ceil(r);
  const seg = (2 * r) / n;
  const out = [];
  for (const sign of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const s = -r + seg * (i + 0.5);
      out.push(place(sign * r, s, 0, [2, 1.6, seg], FENCE_CENTER));
      out.push(place(s, sign * r, Math.PI / 2, [2, 1.6, seg], FENCE_CENTER));
    }
  }
  return out;
}

/**
 * 움직이지 않는 세상: 하늘, 빛, 바둑판 땅(±TUNE.half), 섬, 울타리, 장식.
 * models: {fence, tree, flowers} (loadModel 복제본). 같은 모델은 InstancedMesh로 묶는다.
 */
export function createStage(engine, models) {
  const { scene } = engine;
  const root = new Group();
  scene.add(root);
  const sky = createSky(scene, { near: 35, far: 95 });
  const lights = createLights(root, { box: { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 } });
  root.add(lights.sun.target);

  const size = 2 * TUNE.half;
  const tex = checkerTexture('#97e5b0', '#86dba2');
  tex.repeat.set(size / (2 * TILE), size / (2 * TILE));
  const groundGeo = new PlaneGeometry(size, size).rotateX(-Math.PI / 2);
  const groundMat = new MeshStandardMaterial({ map: tex, roughness: 1 });
  const ground = new Mesh(groundGeo, groundMat);
  ground.position.y = 0.02;
  ground.receiveShadow = true;

  const island = 2 * (TUNE.half + RIM);
  const baseGeo = new BoxGeometry(island, 3, island).translate(0, -1.5, 0);
  const baseMat = new MeshStandardMaterial({ color: '#5fc98c', roughness: 1 });
  const base = new Mesh(baseGeo, baseMat);
  base.receiveShadow = true;
  root.add(ground, base);
  const owned = [tex, groundGeo, groundMat, baseGeo, baseMat];

  const instanced = [instanceModel(models.fence, fenceMatrices(TUNE.half + FENCE_OUT), { castShadow: true })];
  const r = TUNE.half + DECOR_OUT;
  for (const name of ['tree', 'flowers']) {
    const list = DECOR.filter((d) => d.model === name).map((d, i) => place(d.u * r, d.v * r, i * 1.7, [d.s, d.s, d.s], CELL_CENTER));
    instanced.push(instanceModel(models[name], list));
  }
  for (const g of instanced) root.add(g);

  return {
    root,
    sun: lights.sun,
    dispose() {
      for (const g of instanced) disposeInstances(g);
      for (const o of owned) o.dispose();
      lights.dispose();
      scene.remove(root);
      sky.dispose();
    },
  };
}
