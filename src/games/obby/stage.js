import {
  Box3,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { flagDresser } from '../../kit/drawing-flag.js';
import { createLights, createSky, disposeInstances, instanceModel } from '../../kit/scenery.js';
import { piecePose, startLineZ, topOf } from './rules.js';
import { DECOR } from './course.js';

const YELLOW = '#ffd23f';
const NAVY = '#1b2340';
const FLAG_H = 2.2;
const FLAG_LOW = 1.3;
const RING_OFF = new Color(0xffffff);
const RING_ON = new Color(YELLOW);
const up = new Vector3(0, 1, 0);

function stripes(a, b, n, w = 64, h = 8) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? b : a;
    g.fillRect((i * w) / n, 0, w / n, h);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  return t;
}

/** 모델의 경계 상자를 조각 상자(가운데 pos, 반 크기 half)에 꼭 맞추는 행렬. 모델 바깥 행렬과 안쪽 행렬로 나눠 돌려준다 */
function fitParts(bounds, half) {
  const size = bounds.getSize(new Vector3());
  const c = bounds.getCenter(new Vector3());
  const s = new Vector3((2 * half[0]) / size.x, (2 * half[1]) / size.y, (2 * half[2]) / size.z);
  return new Matrix4().makeScale(s.x, s.y, s.z).multiply(new Matrix4().makeTranslation(-c.x, -c.y, -c.z));
}

const poseMatrix = (x, y, z, rotY, scale = 1) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(up, rotY), new Vector3(scale, scale, scale));

/** 깃대가 원점에 오고 깃발이 -z로 날리는 모델(flag.glb)을 높이 FLAG_H로 */
function flagObject(model, dresser) {
  const g = new Group();
  const k = FLAG_H / 0.9;
  model.scale.setScalar(k);
  model.position.set(-0.5 * k, 0, 0.5 * k);
  model.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  g.add(model);
  dresser?.dress(g, k);
  return g;
}

/**
 * 하늘·빛·코스 조각·깃발·출발선/결승선·장식. models: 이름 → loadModel 복제본을 돌려주는 함수.
 * 움직이지 않는 조각은 모델별 InstancedMesh, 움직이거나 도는 조각은 따로 그린다.
 * drawing: 아이 그림 텍스처(없으면 null이라 깃발은 기본 모습). 공유 텍스처이니 여기서 dispose하지 않는다.
 */
export function createStage(engine, course, models, drawing = null) {
  const { scene } = engine;
  const root = new Group();
  scene.add(root);
  const sky = createSky(scene, { near: 30, far: 95 });
  const lights = createLights(root, { box: { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 50 } });
  root.add(lights.sun.target);
  const owned = [];
  const instanced = [];
  const own = (...xs) => {
    owned.push(...xs);
    return xs[0];
  };

  const dresser = flagDresser(drawing);
  if (dresser) own(dresser);

  const bounds = new Map();
  const boundsOf = (name) => {
    if (!bounds.has(name)) {
      const m = models(name);
      m.updateMatrixWorld(true);
      bounds.set(name, { model: m, box: new Box3().setFromObject(m) });
    }
    return bounds.get(name);
  };

  // 움직이지 않는 조각: 모델별로 모은다
  const still = new Map();
  const movers = [];
  const barTex = own(stripes(YELLOW, NAVY, 8));
  const barMat = own(new MeshStandardMaterial({ map: barTex, roughness: 0.6 }));
  const postMat = own(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
  course.forEach((piece, i) => {
    const moves = piece.move || piece.spin;
    if (piece.model === 'sweeper') {
      const [hx, hy, hz] = piece.half;
      const geo = own(new BoxGeometry(2 * hx, 2 * hy, 2 * hz));
      barTex.repeat.set((2 * hx) / 1.6, 1);
      const bar = new Mesh(geo, barMat);
      bar.castShadow = true;
      root.add(bar);
      movers.push({ piece, obj: bar });
      return;
    }
    const { model, box } = boundsOf(piece.model);
    const inner = fitParts(box, piece.half);
    if (!moves) {
      const list = still.get(piece.model) ?? [];
      const [x, y, z] = piece.pos;
      list.push(poseMatrix(x, y, z, piece.rotY ?? 0).multiply(inner));
      still.set(piece.model, list);
      return;
    }
    const obj = new Group();
    const clone = models(piece.model);
    clone.matrixAutoUpdate = false;
    clone.matrix.copy(inner);
    clone.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    obj.add(clone);
    root.add(obj);
    movers.push({ piece, obj, index: i });
  });
  for (const [name, list] of still) {
    const g = instanceModel(boundsOf(name).model, list, { receiveShadow: true });
    instanced.push(g);
    root.add(g);
  }

  // 도는 막대 아래 기둥(발판 윗면에서 막대 가운데까지)
  const bars = course.filter((p) => p.model === 'sweeper');
  if (bars.length) {
    const postGeo = own(new CylinderGeometry(0.18, 0.24, 1, 12));
    const posts = new InstancedMesh(postGeo, postMat, bars.length);
    bars.forEach((b, i) => {
      const h = b.half[1] + 0.4;
      posts.setMatrixAt(i, new Matrix4().compose(new Vector3(b.pos[0], b.pos[1] - h / 2, b.pos[2]), new Quaternion(), new Vector3(1, h, 1)));
    });
    own(posts);
    root.add(posts);
  }

  // 출발선과 결승선: 남색·흰색 체크 띠
  const lineTex = own(stripes('#ffffff', NAVY, 16, 64, 4));
  const lineMat = own(new MeshBasicMaterial({ map: lineTex, toneMapped: false }));
  const lineGeo = own(new PlaneGeometry(1, 0.7).rotateX(-Math.PI / 2));
  const lines = new InstancedMesh(lineGeo, lineMat, 2);
  own(lines);
  const start = course[0];
  const goal = course.find((p) => p.goal);
  lines.setMatrixAt(0, new Matrix4().compose(new Vector3(start.pos[0], topOf(start) + 0.02, startLineZ(course)), new Quaternion(), new Vector3(start.half[0] * 2, 1, 1)));
  lines.setMatrixAt(1, new Matrix4().compose(new Vector3(goal.pos[0], topOf(goal) + 0.02, goal.pos[2] + goal.half[2] - 0.6), new Quaternion(), new Vector3(goal.half[0] * 2, 1, 1)));
  root.add(lines);

  // 체크포인트: 바닥 고리(닿으면 노랑) + 반쯤 내려간 깃발(닿으면 올라간다). 골: 다 올라간 깃발
  const cps = course.filter((p) => p.checkpoint);
  const ringMat = own(new MeshBasicMaterial({ transparent: true, opacity: 0.85, toneMapped: false }));
  const ringGeo = own(new RingGeometry(1.1, 1.45, 40).rotateX(-Math.PI / 2));
  const rings = new InstancedMesh(ringGeo, ringMat, Math.max(1, cps.length));
  rings.count = cps.length;
  own(rings);
  root.add(rings);
  const flags = cps.map((p, i) => {
    rings.setMatrixAt(i, new Matrix4().makeTranslation(p.pos[0], topOf(p) + 0.03, p.pos[2]));
    rings.setColorAt(i, RING_OFF);
    const f = flagObject(models('flag'), dresser);
    f.position.set(p.pos[0] - p.half[0] + 0.6, topOf(p) - FLAG_LOW, p.pos[2] + p.half[2] - 0.8);
    f.rotation.y = Math.PI / 2;
    root.add(f);
    return { obj: f, top: topOf(p) };
  });
  if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
  if (goal) {
    const f = flagObject(models('flag'), dresser);
    f.position.set(goal.pos[0] + 1.8, topOf(goal), goal.pos[2] - goal.half[2] + 1.2);
    f.rotation.y = -Math.PI / 2;
    f.scale.setScalar(1.4);
    root.add(f);
  }

  // 장식(그림자 없음)
  for (const name of new Set(DECOR.map((d) => d.model))) {
    const list = DECOR.filter((d) => d.model === name).map((d) => {
      const { box } = boundsOf(name);
      const c = box.getCenter(new Vector3());
      return poseMatrix(d.x, d.y, d.z, d.rot, d.s).multiply(new Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
    });
    const g = instanceModel(boundsOf(name).model, list);
    instanced.push(g);
    root.add(g);
  }

  return {
    root,
    sun: lights.sun,
    flags,
    /** 움직이는 조각을 시각 clock 자리로 */
    update(clock) {
      for (const m of movers) {
        const p = piecePose(m.piece, clock);
        m.obj.position.set(p.x, p.y, p.z);
        m.obj.rotation.y = p.rotY;
      }
    },
    /** n번째(1부터) 체크포인트 고리를 노랗게. 깃발 올리기는 부르는 쪽이 juice.tween으로 */
    lightRing(n) {
      if (n < 1 || n > cps.length) return;
      rings.setColorAt(n - 1, RING_ON);
      rings.instanceColor.needsUpdate = true;
    },
    reset() {
      flags.forEach((f, i) => {
        f.obj.position.y = f.top - FLAG_LOW;
        rings.setColorAt(i, RING_OFF);
      });
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
    },
    dispose() {
      for (const g of instanced) disposeInstances(g);
      for (const o of owned) o.dispose();
      lights.dispose();
      scene.remove(root);
      sky.dispose();
    },
  };
}
