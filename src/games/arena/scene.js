import {
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { assetUrl, loadModel } from '../../kit/assets.js';
import { ARENA } from './rules.js';
import { createStage } from './stage.js';
import { createCharacter, GUN_Y, CHEST_Y, HEAD_TOP } from './characters.js';

const BASE_FOV = 50;
const MIN_ASPECT = 1.9;

/** 보통 가로 폰(가로/세로 ≥ 1.9)은 50도. 더 좁은 화면은 세로 시야를 넓혀 경기장 좌우가 잘리지 않게 한다. */
export function fitFov(aspect) {
  if (!(aspect < MIN_ASPECT)) return BASE_FOV;
  const half = Math.atan((Math.tan((BASE_FOV * Math.PI) / 360) * MIN_ASPECT) / aspect);
  return (half * 360) / Math.PI;
}

export const PLAYER_COLORS = [0xffd23f, 0xffffff];
const CHARACTERS = ['models/characters/character-d.glb', 'models/characters/character-h.glb'];
const BLASTERS = ['models/blaster/blaster-g.glb', 'models/blaster/blaster-a.glb'];
const PROPS = {
  bullet: 'models/blaster/bullet-foam.glb',
  crate: 'models/blaster/crate-medium.glb',
  fence: 'models/platformer/fence.glb',
  tree: 'models/platformer/tree.glb',
  flowers: 'models/platformer/flowers.glb',
  rocks: 'models/platformer/rocks.glb',
};

const MAX_BULLETS = 32;
const DART_SCALE = 22;
const TELEPORT = 2;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function firstMesh(obj) {
  let found = null;
  obj.traverse((o) => {
    if (!found && o.isMesh) found = o;
  });
  return found;
}

/**
 * 총알: 폼 다트 + 쏜 사람 색(1P 노랑, 2P 흰색) 빛 꼬리. 둘 다 InstancedMesh 하나씩(그리기 호출 2번).
 * 다트는 빛을 받지 않는 밝은 재질로 다시 칠한다(모델 재질은 공유본이라 바꾸지 않는다).
 */
function createBullets(parent, dartMesh) {
  const dartMat = new MeshBasicMaterial({ map: dartMesh.material.map ?? null, toneMapped: false });
  const dart = new InstancedMesh(dartMesh.geometry, dartMat, MAX_BULLETS);
  const glowGeo = new SphereGeometry(0.3, 10, 6);
  const glowMat = new MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
  const glow = new InstancedMesh(glowGeo, glowMat, MAX_BULLETS);
  for (const m of [dart, glow]) {
    m.count = 0;
    m.frustumCulled = false;
    parent.add(m);
  }
  dart.castShadow = true;
  const colors = PLAYER_COLORS.map((c) => new Color(c));
  for (let i = 0; i < MAX_BULLETS; i++) glow.setColorAt(i, colors[0]);
  // 다트 모델은 꼬리가 원점이고 +y로 0.05m: 가운데로 옮긴다
  const center = new Matrix4().makeTranslation(0, -0.025, 0);
  const m = new Matrix4();
  const pos = new Vector3();
  const dir = new Vector3();
  const qa = new Quaternion();
  const yAxis = new Vector3(0, 1, 0);
  const zAxis = new Vector3(0, 0, 1);
  const dartScale = new Vector3(DART_SCALE, DART_SCALE, DART_SCALE);
  const glowScale = new Vector3(1, 1, 2.4);

  return {
    draw(list) {
      const n = Math.min(list.length, MAX_BULLETS);
      for (let i = 0; i < n; i++) {
        const b = list[i];
        dir.set(num(b.vx), 0, num(b.vz));
        if (dir.lengthSq() < 1e-9) dir.set(1, 0, 0);
        dir.normalize();
        pos.set(num(b.x), GUN_Y, num(b.z));
        qa.setFromUnitVectors(yAxis, dir);
        dart.setMatrixAt(i, m.compose(pos, qa, dartScale).multiply(center));
        pos.addScaledVector(dir, -0.45);
        qa.setFromUnitVectors(zAxis, dir);
        glow.setMatrixAt(i, m.compose(pos, qa, glowScale));
        glow.setColorAt(i, colors[b.owner === 1 ? 1 : 0]);
      }
      dart.count = n;
      glow.count = n;
      if (n) {
        dart.instanceMatrix.needsUpdate = true;
        glow.instanceMatrix.needsUpdate = true;
        glow.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      dart.dispose();
      glow.dispose();
      dartMat.dispose();
      glowGeo.dispose();
      glowMat.dispose();
    },
  };
}

/**
 * 아레나 3D 화면. 규칙 상태(ArenaState)를 그리기만 하고 상태를 바꾸지 않는다(작업 12 손님 폰도 사용).
 * - sync(state, alpha): 그려진 위치를 state 쪽으로 alpha(0~1)만큼 옮긴다. 1이면 그대로 맞춘다.
 * - playEvents(events, juice, sound): 이번 프레임 이벤트의 연출.
 * - ready: 모델을 다 받으면 끝나는 Promise. 그 전 sync는 상태만 기억한다.
 */
export function createArenaView(engine, state) {
  const { scene, camera } = engine;
  camera.position.set(0, 18, 12);
  camera.lookAt(0, 0, 0);
  let aspect = 0;

  const stage = createStage(engine, state.walls);
  const actors = new Group();
  scene.add(actors);

  let rigs = [];
  let bullets = null;
  let last = state;
  let disposed = false;
  const shown = [new Vector3(), new Vector3()];
  const prev = [new Vector3(), new Vector3()];
  const speed = [0, 0];
  let first = true;

  const ready = Promise.all([
    Promise.all(CHARACTERS.map((p) => loadModel(assetUrl(p)))),
    Promise.all(BLASTERS.map((p) => loadModel(assetUrl(p)))),
    Promise.all(Object.values(PROPS).map((p) => loadModel(assetUrl(p)))),
  ]).then(([chars, guns, props]) => {
    if (disposed) return;
    const m = Object.fromEntries(Object.keys(PROPS).map((k, i) => [k, props[i]]));
    stage.addModels(m);
    bullets = createBullets(actors, firstMesh(m.bullet));
    rigs = chars.map((model, i) => {
      const rig = createCharacter({ model, blaster: guns[i], clips: model.userData.animations ?? [], color: PLAYER_COLORS[i] });
      actors.add(rig.root, rig.streak);
      return rig;
    });
    first = true;
    sync(last, 1);
  });

  function sync(s, alpha = 1) {
    last = s;
    if (!rigs.length) return;
    const a = Math.min(1, Math.max(0, num(alpha)));
    s.players.forEach((p, i) => {
      const x = num(p.x);
      const z = num(p.z);
      const v = shown[i];
      if (first || Math.hypot(x - v.x, z - v.z) > TELEPORT) {
        v.set(x, 0, z);
        prev[i].copy(v);
      } else {
        v.x += (x - v.x) * a;
        v.z += (z - v.z) * a;
      }
      rigs[i].root.position.copy(v);
      rigs[i].sync(p, v.x, v.z);
    });
    first = false;
    bullets.draw(s.phase === 'fight' ? s.bullets : []);
  }

  function tick(dt) {
    if (camera.aspect !== aspect) {
      aspect = camera.aspect;
      camera.fov = fitFov(aspect);
      camera.updateProjectionMatrix();
    }
    if (!rigs.length) return;
    rigs.forEach((rig, i) => {
      if (dt > 0) {
        const d = shown[i].distanceTo(prev[i]);
        speed[i] += ((d / dt) - speed[i]) * Math.min(1, dt * 12);
        prev[i].copy(shown[i]);
      }
      rig.update(dt, speed[i]);
    });
  }
  const unsubscribe = engine.onUpdate(tick);

  const at = new Vector3();
  const at2 = new Vector3();

  function playEvents(events, juice, sound) {
    if (!rigs.length) return;
    for (const e of events) {
      const who = e.who === 1 ? 1 : 0;
      const rig = rigs[who];
      const p = last.players[who];
      switch (e.type) {
        case 'fire':
          rig.fire();
          sound.play('arena-fire', { volume: 0.35, rate: 0.92 + Math.random() * 0.16 });
          break;
        case 'hit':
          at.set(num(e.x), CHEST_Y, num(e.z));
          juice.flash(rig.model, 110);
          juice.burst(at, { color: PLAYER_COLORS[1 - who], count: 14 });
          juice.shake(0.2);
          juice.hitstop(60);
          juice.vibrate(30);
          juice.popup(`-${ARENA.bulletDamage}`, at2.set(num(e.x), HEAD_TOP + 0.4, num(e.z)));
          sound.play('arena-hit', { volume: 0.6, rate: 0.9 + Math.random() * 0.2 });
          break;
        case 'ko': {
          const o = last.players[1 - who];
          rig.knockOut(num(p.x) - num(o.x), num(p.z) - num(o.z));
          juice.tween(rig.ko, 'h', 1, 700, 'linear');
          at.set(num(p.x), CHEST_Y, num(p.z));
          juice.burst(at, { color: 0xffffff, count: 30 });
          juice.burst(at, { color: PLAYER_COLORS[1 - who], count: 24 });
          juice.shake(0.45, 350);
          juice.vibrate([60, 40, 60]);
          sound.play('arena-ko', { volume: 0.7 });
          break;
        }
        case 'skill':
          at.set(num(e.x), 0.4, num(e.z));
          if (p.skill === 'dash') {
            juice.burst(at, { color: 0xffffff, count: 18 });
            sound.play('arena-dash', { volume: 0.5, rate: 1.3 });
          } else if (p.skill === 'shield') {
            juice.burst(at.setY(CHEST_Y), { color: 0x9be9ff, count: 16 });
            sound.play('arena-shield', { volume: 0.6 });
          } else if (p.skill === 'heal') {
            juice.burst(at.setY(CHEST_Y), { color: 0x7dff9a, count: 22 });
            juice.popup('+30', at2.set(num(e.x), HEAD_TOP + 0.4, num(e.z)));
            sound.play('arena-heal', { volume: 0.6, rate: 1.2 });
          }
          break;
        case 'round':
          sound.play('arena-round', { volume: 0.7 });
          break;
        case 'match':
          sound.play('arena-match', { volume: 0.8 });
          break;
        default:
          break;
      }
    }
  }

  return {
    ready,
    sync,
    playEvents,
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      for (const rig of rigs) rig.dispose();
      bullets?.dispose();
      scene.remove(actors);
      stage.dispose();
      rigs = [];
    },
  };
}
