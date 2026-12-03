import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { createLights, createSky, disposeInstances, instanceModel } from '../../kit/scenery.js';
import { ARENA } from './rules.js';
import { DECOR, FENCE, ISLAND, WALL_HEIGHT } from './map.js';

const PX_PER_M = 24;
const TILE = 2;

/** 섬 전체 바닥 그림: 바깥은 잔디, 경기장은 2m 두 색 체크, 가운데 점선 */
function floorTexture(renderer) {
  const W = ISLAND.halfW * 2 * PX_PER_M;
  const H = ISLAND.halfD * 2 * PX_PER_M;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const px = (x) => (x + ISLAND.halfW) * PX_PER_M;
  const pz = (z) => (z + ISLAND.halfD) * PX_PER_M;
  g.fillStyle = '#5fc98c';
  g.fillRect(0, 0, W, H);

  const cols = (ARENA.halfW * 2) / TILE;
  const rows = (ARENA.halfD * 2) / TILE;
  const t = TILE * PX_PER_M;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      g.fillStyle = (i + j) % 2 ? '#86dba2' : '#97e5b0';
      g.fillRect(px(-ARENA.halfW) + i * t, pz(-ARENA.halfD) + j * t, t, t);
    }
  }
  g.strokeStyle = 'rgba(27, 35, 64, 0.08)';
  g.lineWidth = 2;
  for (let i = 0; i <= cols; i++) {
    g.beginPath();
    g.moveTo(px(-ARENA.halfW) + i * t, pz(-ARENA.halfD));
    g.lineTo(px(-ARENA.halfW) + i * t, pz(ARENA.halfD));
    g.stroke();
  }
  for (let j = 0; j <= rows; j++) {
    g.beginPath();
    g.moveTo(px(-ARENA.halfW), pz(-ARENA.halfD) + j * t);
    g.lineTo(px(ARENA.halfW), pz(-ARENA.halfD) + j * t);
    g.stroke();
  }

  g.setLineDash([PX_PER_M * 0.6, PX_PER_M * 0.5]);
  g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  g.lineWidth = PX_PER_M * 0.15;
  g.beginPath();
  g.moveTo(px(0), pz(-ARENA.halfD));
  g.lineTo(px(0), pz(ARENA.halfD));
  g.stroke();
  g.setLineDash([]);

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

const q = new Quaternion();
const up = new Vector3(0, 1, 0);

function place(x, z, rotY, sx, sy, sz, offset) {
  q.setFromAxisAngle(up, rotY);
  const m = new Matrix4().compose(new Vector3(x, 0, z), q, new Vector3(sx, sy, sz));
  return offset ? m.multiply(offset) : m;
}

// 플랫포머 모델은 원점이 1×1칸 모서리(x 0~1, z -1~0)라 칸 가운데로 옮긴다
const CELL_CENTER = new Matrix4().makeTranslation(-0.5, 0, 0.5);
// 울타리 판은 칸 안 x≈0.91에 z 방향으로 서 있다
const FENCE_CENTER = new Matrix4().makeTranslation(-0.91, 0, 0.5);

function fenceMatrices() {
  const out = [];
  const side = (len, fixed, alongX, sign) => {
    const n = Math.ceil(len / 2);
    const seg = len / n;
    for (let i = 0; i < n; i++) {
      const s = -len / 2 + seg * (i + 0.5);
      const x = alongX ? s : fixed * sign;
      const z = alongX ? fixed * sign : s;
      out.push(place(x, z, alongX ? Math.PI / 2 : 0, 2, 1.6, seg, FENCE_CENTER));
    }
  };
  for (const sign of [-1, 1]) {
    side(FENCE.halfD * 2, FENCE.halfW, false, sign);
    side(FENCE.halfW * 2, FENCE.halfD, true, sign);
  }
  return out;
}

// 상자 모델(블래스터 crate-medium)은 대략 가로 0.55 × 높이 0.37 × 세로 1.0
const CRATE = { w: 0.55, h: 0.37, d: 1.0 };

/** 벽의 hw/hd에 맞춰 상자를 늘린다. 긴 쪽이 x면 90도 돌려 상자의 긴 변을 맞춘다. */
export function crateMatrix(wall) {
  const alongX = wall.hw > wall.hd;
  const long = 2 * Math.max(wall.hw, wall.hd);
  const short = 2 * Math.min(wall.hw, wall.hd);
  return place(wall.x, wall.z, alongX ? Math.PI / 2 : 0, short / CRATE.w, WALL_HEIGHT / CRATE.h, long / CRATE.d);
}

/** 하늘·안개·빛·바닥은 바로 만들고, 모델이 필요한 울타리·상자·장식은 addModels에서 붙인다. */
export function createStage(engine, walls) {
  const { scene, renderer } = engine;
  const root = new Group();
  scene.add(root);
  const owned = [];

  const sky = createSky(scene, { near: 32, far: 80 });
  const lights = createLights(root);

  const floorTex = floorTexture(renderer);
  const floorGeo = new PlaneGeometry(ISLAND.halfW * 2, ISLAND.halfD * 2).rotateX(-Math.PI / 2);
  const floorMat = new MeshStandardMaterial({ map: floorTex, roughness: 1, metalness: 0 });
  const floor = new Mesh(floorGeo, floorMat);
  floor.receiveShadow = true;
  root.add(floor);

  const baseGeo = new BoxGeometry(ISLAND.halfW * 2, 3, ISLAND.halfD * 2);
  baseGeo.translate(0, -1.52, 0);
  const baseMat = new MeshStandardMaterial({ color: 0xd9a274, roughness: 1 });
  root.add(new Mesh(baseGeo, baseMat));
  owned.push(floorTex, floorGeo, floorMat, baseGeo, baseMat);

  const instanced = [];
  function addInstances(group) {
    instanced.push(group);
    root.add(group);
  }

  return {
    addModels({ crate, fence, tree, flowers, rocks }) {
      addInstances(instanceModel(crate, walls.map(crateMatrix), { castShadow: true, receiveShadow: true }));
      addInstances(instanceModel(fence, fenceMatrices(), { castShadow: true }));
      const decor = { tree, flowers, rocks };
      for (const [kind, model] of Object.entries(decor)) {
        const list = DECOR.filter((d) => d.kind === kind).map((d) => place(d.x, d.z, d.rot, d.s, d.s, d.s, CELL_CENTER));
        if (list.length) addInstances(instanceModel(model, list));
      }
    },
    dispose() {
      for (const g of instanced) disposeInstances(g);
      lights.dispose();
      for (const o of owned) o.dispose();
      scene.remove(root);
      sky.dispose();
    },
  };
}
