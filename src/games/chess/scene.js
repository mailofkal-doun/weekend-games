import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Plane,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import { createLights, createSky } from '../../kit/scenery.js';
import { pieceGeometry, disposePieceGeometries } from './pieces.js';

/**
 * 체스 3D 화면. 규칙 상태를 그리기만 하고 바꾸지 않는다.
 * 칸 s(0~63, a1=0)의 가운데는 x = 파일 - 3.5, z = 3.5 - 랭크. 흰색 쪽이 +z(흰색 카메라 쪽)다.
 * 잡힌 말은 판 옆 받침에 작게 줄 세운다(흰 말은 왼쪽, 검은 말은 오른쪽).
 */

const LIGHT = '#c9d4ee';
const DARK = '#6d84bb';
const FRAME = '#1b2340';
const ACCENT = '#ffd23f';
// 말 모델은 지름 약 0.72라 칸(1.0)에 비해 작아 보여 키운다
export const PIECE_SCALE = 1.3;
const TRAY_SCALE = 0.55 * PIECE_SCALE;
const TRAY_STEP = 0.62;
const MOVE_TIME = 0.32;
const SLIDE_TIME = 0.22;
const POP_TIME = 0.18;
const CAM_TURN = 1.1;
// 말은 보는 사람 쪽을 본다. 나이트만 옆모습이 보이게 비스듬히 돌린다
const KNIGHT_TURN = 1.1;
export function facing(c, t, angle) {
  return angle + (t === 'N' ? (c === 'w' ? -KNIGHT_TURN : KNIGHT_TURN) : 0);
}
const FILES = 'abcdefgh';

export function squareCenter(s) {
  return { x: (s % 8) - 3.5, z: 3.5 - Math.floor(s / 8) };
}

/** 판 위 점(x, z)이 들어 있는 칸. 판 밖이면 -1 */
export function squareAt(x, z) {
  const file = Math.floor(x + 4);
  const rank = Math.floor(4 - z);
  if (!(file >= 0 && file < 8 && rank >= 0 && rank < 8)) return -1;
  return rank * 8 + file;
}

/** 잡힌 말 받침 자리. color: 잡힌 말의 색, i: 잡힌 순서 */
export function trayPos(color, i) {
  const col = Math.floor(i / 8);
  const row = i % 8;
  const side = color === 'w' ? -1 : 1;
  return { x: side * (4.9 + col * TRAY_STEP), z: -side * (3.5 - row * 0.9) };
}

/** 말 id → 놓일 자리 {x, z, scale, tray}. 판에도 받침에도 없는 말은 들어 있지 않다 */
export function layout(state) {
  const out = new Map();
  state.board.forEach((p, s) => {
    if (!p) return;
    const { x, z } = squareCenter(s);
    out.set(p.id, { x, z, scale: PIECE_SCALE, tray: false, piece: p });
  });
  for (const c of ['w', 'b']) {
    state.captured[c].forEach((p, i) => {
      const { x, z } = trayPos(c, i);
      out.set(p.id, { x, z, scale: TRAY_SCALE, tray: true, piece: p });
    });
  }
  return out;
}

/** 보는 쪽(w/b)의 카메라 각도(라디안). 흰색 0, 검은색 π */
export const sideAngle = (side) => (side === 'b' ? Math.PI : 0);

/** 가로/세로 비율에 맞춰 판 전체가 들어오게 하는 거리와 높이 */
export function cameraRig(aspect) {
  const narrow = Math.max(0, 2 - Math.min(2, aspect));
  return { dist: 6.9 + narrow * 4.2, height: 8.6 + narrow * 4.5, lookZ: 0.15 };
}

function boardTexture() {
  const size = 1024;
  const cell = size / 9;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = FRAME;
  g.fillRect(0, 0, size, size);
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      g.fillStyle = (r + f) % 2 === 0 ? DARK : LIGHT;
      g.fillRect(cell * (0.5 + f), cell * (0.5 + (7 - r)), cell, cell);
    }
  }
  g.fillStyle = ACCENT;
  g.font = `bold ${Math.round(cell * 0.3)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const edge = cell * 0.25;
  for (let i = 0; i < 8; i++) {
    const mid = cell * (1 + i);
    // 아래·왼쪽은 흰색 쪽에서, 위·오른쪽은 검은색 쪽에서 바로 읽히게 쓴다
    label(g, FILES[i], mid, size - edge, 0);
    label(g, FILES[i], mid, edge, Math.PI);
    label(g, String(8 - i), edge, mid, 0);
    label(g, String(8 - i), size - edge, mid, Math.PI);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function label(g, text, x, y, rot) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillText(text, 0, 0);
  g.restore();
}

function boxTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = ACCENT;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = FRAME;
  g.fillRect(54, 0, 20, 128);
  g.fillRect(0, 54, 128, 20);
  g.fillStyle = '#ffffff';
  g.font = 'bold 64px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('?', 64, 68);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * engine: kit/engine.js, juice: kit/juice.js. style: pieces.js STYLES 중 하나.
 * show(state, events): 이번 수의 이벤트대로 말을 움직인 뒤 state 모양에 맞춘다. events가 없으면 바로 맞춘다.
 * mark({selected, targets, last, check, danger, picks}): 칸 표시. targets: [{sq, capture}], picks: 아이템 대상 칸
 */
export function createChessView(engine, { style = 'classic', juice = null, side = 'w' } = {}) {
  const { scene, camera } = engine;
  const root = new Group();
  scene.add(root);
  const sky = createSky(scene, { top: '#33467e', bottom: '#1b2340', near: 40, far: 90 });
  const lights = createLights(root, {
    box: { left: -8, right: 8, top: 8, bottom: -8, near: 2, far: 40 },
    mapSize: 1024,
    sunPos: [4, 14, 7],
  });

  const disposables = [];
  const keep = (x) => {
    disposables.push(x);
    return x;
  };

  // 판: 윗면(칸·좌표 그림) + 두께
  const boardTex = keep(boardTexture());
  const top = new Mesh(keep(new PlaneGeometry(9, 9)), keep(new MeshStandardMaterial({ map: boardTex, roughness: 0.8 })));
  top.rotation.x = -Math.PI / 2;
  top.receiveShadow = true;
  const base = new Mesh(keep(new BoxGeometry(9, 0.35, 9)), keep(new MeshStandardMaterial({ color: FRAME, roughness: 0.7 })));
  base.position.y = -0.176;
  const table = new Mesh(keep(new BoxGeometry(16, 0.2, 12)), keep(new MeshStandardMaterial({ color: '#2b3a6b', roughness: 0.9 })));
  table.position.y = -0.45;
  table.receiveShadow = true;
  root.add(top, base, table);

  // 칸 색칠(선택·마지막 수·체크·위험): 한 번에 그린다
  const MAX_TINT = 64;
  const tintMat = keep(new MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }));
  const tintGeo = keep(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const tints = new InstancedMesh(tintGeo, tintMat, MAX_TINT);
  tints.count = 0;
  tints.position.y = 0.004;
  tints.renderOrder = 1;
  tints.frustumCulled = false;
  tints.setColorAt(0, new Color(ACCENT));
  // 갈 수 있는 칸: 빈 칸은 점, 잡는 칸은 고리
  const dotMat = keep(new MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
  const dots = new InstancedMesh(keep(new CircleGeometry(0.15, 20).rotateX(-Math.PI / 2)), dotMat, 64);
  const rings = new InstancedMesh(keep(new RingGeometry(0.36, 0.46, 28).rotateX(-Math.PI / 2)), dotMat, 64);
  for (const m of [dots, rings]) {
    m.count = 0;
    m.position.y = 0.008;
    m.renderOrder = 2;
    m.frustumCulled = false;
  }
  root.add(tints, dots, rings);

  // 아이템 상자와 방패 거품
  const boxTex = keep(boxTexture());
  const boxGeo = keep(new BoxGeometry(0.6, 0.6, 0.6));
  const boxMat = keep(new MeshStandardMaterial({ map: boxTex, roughness: 0.5 }));
  const boxes = new Map();
  const shieldGeo = keep(new SphereGeometry(0.5, 20, 14));
  const shieldMat = keep(new MeshBasicMaterial({ color: '#9fdcff', transparent: true, opacity: 0.32, depthWrite: false }));
  const shields = new Map();

  // 말
  const pieceMat = keep(new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 }));
  const meshes = new Map();
  const anims = new Map();
  let curStyle = style;
  let last = null;
  let clock = 0;

  function meshFor(p) {
    let m = meshes.get(p.id);
    const key = `${curStyle}:${p.t}:${p.c}`;
    if (!m) {
      m = new Mesh(pieceGeometry(curStyle, p.t, p.c), pieceMat);
      m.castShadow = true;
      m.userData.id = p.id;
      m.userData.c = p.c;
      root.add(m);
      meshes.set(p.id, m);
    }
    if (m.userData.key !== key) {
      m.geometry = pieceGeometry(curStyle, p.t, p.c);
      m.userData.key = key;
      m.userData.t = p.t;
    }
    return m;
  }

  function place(m, spot) {
    m.position.set(spot.x, 0, spot.z);
    m.scale.setScalar(spot.scale);
    m.visible = true;
  }

  /** 단계: {kind:'arc'|'slide'|'out'|'in'|'bounce', to:{x,z,scale}, dur, height, at} */
  function queue(id, steps) {
    anims.set(id, { steps, i: 0, t: 0, from: null });
  }

  function show(state, events = null) {
    last = state;
    const spots = layout(state);
    const moved = new Map();
    const blocked = new Map();
    const popped = new Set();
    const revived = new Set();
    for (const e of events ?? []) {
      if (e.type === 'move') moved.set(e.id, e);
      else if (e.type === 'castle') moved.set(e.id, { ...e, slide: true });
      else if (e.type === 'swap') {
        moved.set(e.a.id, e.a);
        moved.set(e.b.id, e.b);
      } else if (e.type === 'capture') popped.add(e.id);
      else if (e.type === 'block') blocked.set(e.attacker, e);
      else if (e.type === 'revive') revived.add(e.id);
    }
    for (const [id, m] of meshes) {
      if (!spots.has(id)) {
        m.visible = false;
        anims.delete(id);
      }
    }
    for (const [id, spot] of spots) {
      const m = meshFor(spot.piece);
      if (!events || !m.visible || revived.has(id)) {
        anims.delete(id);
        place(m, spot);
        if (events && revived.has(id)) {
          m.scale.setScalar(0.01);
          queue(id, [{ kind: 'in', to: spot, dur: POP_TIME * 1.5 }]);
        }
        continue;
      }
      const target = { x: spot.x, z: spot.z, scale: spot.scale };
      if (popped.has(id)) {
        queue(id, [
          { kind: 'wait', dur: MOVE_TIME * 0.8 },
          { kind: 'out', dur: POP_TIME, burst: true },
          { kind: 'jump', to: target },
          { kind: 'in', to: target, dur: POP_TIME },
        ]);
      } else if (blocked.has(id)) {
        const e = blocked.get(id);
        const hit = spots.get(e.id);
        const at = hit ? { x: lerp(m.position.x, hit.x, 0.6), z: lerp(m.position.z, hit.z, 0.6), scale: spot.scale } : target;
        queue(id, [
          { kind: 'arc', to: at, dur: MOVE_TIME * 0.7, height: 0.6 },
          { kind: 'arc', to: target, dur: MOVE_TIME * 0.8, height: 0.3, shieldPop: e.id },
        ]);
      } else if (moved.has(id)) {
        const e = moved.get(id);
        const knight = spot.piece.t === 'N';
        queue(id, [{ kind: e.slide ? 'slide' : 'arc', to: target, dur: e.slide ? MOVE_TIME : MOVE_TIME, height: knight ? 1.1 : 0.45 }]);
      } else if (m.position.x !== target.x || m.position.z !== target.z || m.scale.x !== target.scale) {
        queue(id, [{ kind: 'slide', to: target, dur: SLIDE_TIME }]);
      }
    }
    syncBoxes(state, events);
    syncShields(state);
  }

  function syncBoxes(state, events) {
    const want = new Set(state.item?.boxes ?? []);
    for (const [sq, m] of boxes) {
      if (!want.has(sq)) {
        const { x, z } = squareCenter(sq);
        juice?.burst(new Vector3(x, 0.4, z), { count: 14, color: 0xffd23f });
        root.remove(m);
        boxes.delete(sq);
      }
    }
    for (const sq of want) {
      if (boxes.has(sq)) continue;
      const m = new Mesh(boxGeo, boxMat);
      const { x, z } = squareCenter(sq);
      m.position.set(x, 0.42, z);
      m.castShadow = true;
      m.userData.born = events ? 0 : 1;
      root.add(m);
      boxes.set(sq, m);
    }
  }

  function syncShields(state) {
    const want = new Set();
    for (const p of state.board) if (p?.shield) want.add(p.id);
    for (const [id, m] of shields) {
      if (!want.has(id)) {
        root.remove(m);
        shields.delete(id);
      }
    }
    for (const id of want) {
      if (shields.has(id)) continue;
      const m = new Mesh(shieldGeo, shieldMat);
      m.renderOrder = 3;
      root.add(m);
      shields.set(id, m);
    }
  }

  function stepAnim(id, a, dt) {
    const m = meshes.get(id);
    if (!m) return true;
    let left = dt;
    while (left > 0 && a.i < a.steps.length) {
      const s = a.steps[a.i];
      if (!a.from) a.from = { x: m.position.x, z: m.position.z, scale: m.scale.x };
      const dur = s.dur ?? 0;
      a.t += left;
      const k = dur > 0 ? Math.min(1, a.t / dur) : 1;
      left = dur > 0 ? Math.max(0, a.t - dur) : left;
      const e = smooth(k);
      if (s.kind === 'arc' || s.kind === 'slide') {
        m.position.x = lerp(a.from.x, s.to.x, e);
        m.position.z = lerp(a.from.z, s.to.z, e);
        m.position.y = s.kind === 'arc' ? Math.sin(Math.PI * k) * (s.height ?? 0.4) : 0;
        m.scale.setScalar(lerp(a.from.scale, s.to.scale, e));
      } else if (s.kind === 'out') {
        m.scale.setScalar(lerp(a.from.scale, 0.01, e));
        m.userData.spin = e * 3;
      } else if (s.kind === 'in') {
        m.position.set(s.to.x, 0, s.to.z);
        m.scale.setScalar(lerp(0.01, s.to.scale, Math.min(1, e * 1.1)));
      } else if (s.kind === 'jump') {
        m.position.set(s.to.x, 0, s.to.z);
      }
      if (k < 1) break;
      if (s.kind === 'out' && s.burst) {
        juice?.burst(m.position.clone().setY(0.4), { count: 16, color: 0xffffff });
        m.userData.spin = 0;
      }
      if (s.shieldPop !== undefined) {
        const sh = meshes.get(s.shieldPop);
        if (sh) juice?.burst(sh.position.clone().setY(0.5), { count: 18, color: 0x9fdcff });
      }
      a.i += 1;
      a.t = 0;
      a.from = null;
      if (left <= 0) break;
    }
    if (a.i >= a.steps.length) {
      m.position.y = 0;
      return true;
    }
    return false;
  }

  // 카메라: 보는 쪽 각도로 천천히 돈다
  let angle = sideAngle(side);
  let angleTo = angle;
  let aspect = 0;
  const look = new Vector3();
  function aimCamera() {
    const rig = cameraRig(camera.aspect);
    camera.position.set(Math.sin(angle) * rig.dist, rig.height, Math.cos(angle) * rig.dist);
    look.set(Math.sin(angle) * rig.lookZ, 0, Math.cos(angle) * rig.lookZ);
    camera.lookAt(look);
  }
  aimCamera();

  function tick(dt) {
    clock += dt;
    if (camera.aspect !== aspect || angle !== angleTo) {
      aspect = camera.aspect;
      if (angle !== angleTo) {
        const d = angleTo - angle;
        const stepA = Math.sign(d) * Math.min(Math.abs(d), dt * CAM_TURN * Math.PI);
        angle = Math.abs(d) < 1e-3 ? angleTo : angle + stepA;
      }
      aimCamera();
    }
    for (const [id, a] of anims) if (stepAnim(id, a, dt)) anims.delete(id);
    for (const [, m] of meshes) m.rotation.y = facing(m.userData.c, m.userData.t, angle) + (m.userData.spin ?? 0);
    for (const [, m] of boxes) {
      m.userData.born = Math.min(1, (m.userData.born ?? 1) + dt * 3);
      m.scale.setScalar(smooth(m.userData.born));
      m.rotation.y += dt * 1.2;
      m.position.y = 0.42 + Math.sin(clock * 3 + m.position.x) * 0.06;
    }
    for (const [id, sh] of shields) {
      const m = meshes.get(id);
      if (!m) continue;
      sh.visible = m.visible;
      sh.position.set(m.position.x, m.position.y + 0.45, m.position.z);
      sh.scale.setScalar(m.scale.x * (1 + Math.sin(clock * 4) * 0.04));
    }
  }
  const off = engine.onUpdate(tick);

  const tmpM = new Matrix4();
  const tmpO = new Object3D();
  const tintColors = {
    selected: new Color(ACCENT),
    last: new Color('#ffe9a0'),
    check: new Color('#ff5a5a'),
    danger: new Color('#ff9a3c'),
    pick: new Color('#ffffff'),
    target: new Color(ACCENT),
  };

  function mark({ selected = -1, targets = [], last: lastMove = null, check = -1, danger = [], picks = [] } = {}) {
    const list = [];
    if (lastMove) list.push([lastMove.from, 'last'], [lastMove.to, 'last']);
    for (const s of danger) list.push([s, 'danger']);
    for (const s of picks) list.push([s, 'pick']);
    // 잡는 칸·아이템 대상은 말 받침에 고리가 가려지므로 칸도 칠한다
    for (const t of targets) if (t.capture) list.push([t.sq, 'target']);
    if (check >= 0) list.push([check, 'check']);
    if (selected >= 0) list.push([selected, 'selected']);
    let n = 0;
    for (const [s, kind] of list) {
      if (!(s >= 0 && s < 64) || n >= MAX_TINT) continue;
      const { x, z } = squareCenter(s);
      tmpO.position.set(x, 0, z);
      tmpO.updateMatrix();
      tints.setMatrixAt(n, tmpO.matrix);
      tints.setColorAt(n, tintColors[kind]);
      n += 1;
    }
    tints.count = n;
    tints.instanceMatrix.needsUpdate = true;
    if (tints.instanceColor) tints.instanceColor.needsUpdate = true;
    let nd = 0;
    let nr = 0;
    for (const t of targets) {
      const { x, z } = squareCenter(t.sq);
      tmpM.makeTranslation(x, 0, z);
      if (t.capture) rings.setMatrixAt(nr++, tmpM);
      else dots.setMatrixAt(nd++, tmpM);
    }
    dots.count = nd;
    rings.count = nr;
    dots.instanceMatrix.needsUpdate = true;
    rings.instanceMatrix.needsUpdate = true;
  }

  const ray = new Raycaster();
  const ndc = new Vector2();
  const floor = new Plane(new Vector3(0, 1, 0), 0);
  const hitPt = new Vector3();

  /** 화면 좌표의 칸. 말을 먼저 보고(뒤 칸을 가린 머리), 없으면 판 위 점. 없으면 -1 */
  function pick(clientX, clientY) {
    const el = engine.renderer.domElement;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return -1;
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const onBoard = [...meshes.values()].filter((m) => m.visible && m.scale.x > PIECE_SCALE * 0.9);
    const hit = ray.intersectObjects(onBoard, false)[0];
    if (hit) return squareAt(hit.object.position.x, hit.object.position.z);
    if (!ray.ray.intersectPlane(floor, hitPt)) return -1;
    return squareAt(hitPt.x, hitPt.z);
  }

  return {
    show,
    mark,
    pick,
    /** 말이 움직이는 중이면 true */
    busy: () => anims.size > 0,
    setSide(s, instant = false) {
      angleTo = sideAngle(s);
      if (instant) angle = angleTo;
    },
    setStyle(s) {
      curStyle = s;
      if (last) for (const [, spot] of layout(last)) meshFor(spot.piece);
    },
    dispose() {
      off();
      for (const m of [...meshes.values(), ...boxes.values(), ...shields.values()]) root.remove(m);
      meshes.clear();
      boxes.clear();
      shields.clear();
      anims.clear();
      tints.dispose();
      dots.dispose();
      rings.dispose();
      for (const d of disposables) d.dispose();
      disposePieceGeometries();
      lights.dispose();
      sky.dispose();
      scene.remove(root);
    },
  };
}
