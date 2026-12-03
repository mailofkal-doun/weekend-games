import { Box3, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { assetUrl, loadModel } from '../../kit/assets.js';
import { createClipPlayer } from '../../kit/anim.js';
import { createFollowCamera } from '../../kit/follow-camera.js';
import { TUNE, hopHeight } from './rules.js';
import { createStage } from './stage.js';

const PLAYER = 'models/characters/character-a.glb';
const PROPS = ['coinGold', 'fence', 'tree', 'flowers'];
const CHAR_SCALE = 1.6 / 2.7; // 모델 키 2.7 → 1.6m
const BODY_Y = 0.8; // 카메라가 따라가는 높이(캐릭터 허리, m)
const COIN_SCALE = 2.5; // 모델 지름 0.4 → 1m
const COIN_Y = 0.9; // 동전 가운데 높이(m)
const WALK = 0.4; // 이보다 빠르면 걷기(m/s)
const SPRINT = 3.8; // 이보다 빠르면 달리기(m/s)
const up = new Vector3(0, 1, 0);

/** 캐릭터: 움직이는 쪽을 보고, 빠르기에 따라 서기·걷기·달리기. sq.v > 0이면 위로 늘어나고 < 0이면 납작해진다 */
function createRig(model) {
  const root = new Group();
  const body = new Group();
  const squash = new Group();
  model.scale.setScalar(CHAR_SCALE);
  model.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  squash.add(model);
  body.add(squash);
  root.add(body);

  const clips = model.userData.animations ?? [];
  const anim = createClipPlayer(model, { fade: 0.15 });
  const act = (name) => anim.action(clips.find((c) => c.name === name));
  const idle = act('idle');
  const walk = act('walk');
  const sprint = act('sprint');
  anim.fadeTo(idle);
  const sq = { v: 0 };

  return {
    root,
    sq,
    update(dt, vx, vz) {
      const speed = Math.hypot(vx, vz);
      const cur = anim.current;
      const fast = cur === sprint ? speed > SPRINT * 0.8 : speed > SPRINT;
      const moving = cur === idle ? speed > WALK : speed > WALK * 0.5;
      anim.fadeTo(fast ? sprint : moving ? walk : idle);
      if (walk) walk.timeScale = Math.min(1.4, Math.max(0.6, speed / 2.5));
      if (sprint) sprint.timeScale = Math.min(1.3, Math.max(0.8, speed / 6));
      if (speed > 0.5) {
        let diff = Math.atan2(vx, vz) - body.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        body.rotation.y += diff * Math.min(1, dt * 14);
      }
      squash.scale.set(1 - 0.18 * sq.v, 1 + 0.25 * sq.v, 1 - 0.18 * sq.v);
      anim.update(dt);
    },
    face(yaw) {
      body.rotation.y = yaw;
    },
    dispose() {
      anim.dispose();
    },
  };
}

/** 동전 count개를 메시마다 InstancedMesh 하나로 그린다. 동전마다 돌고 위아래로 흔들린다 */
function createCoins(model, count) {
  model.updateMatrixWorld(true);
  const c = new Box3().setFromObject(model).getCenter(new Vector3());
  // 모델 가운데가 원점에 오게 옮기는 행렬
  const toCenter = new Matrix4().makeTranslation(-c.x, -c.y, -c.z).multiply(model.matrixWorld.clone().invert());
  const group = new Group();
  const parts = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    const mesh = new InstancedMesh(o.geometry, o.material, count);
    mesh.castShadow = true;
    // 동전이 계속 움직이므로 화면 밖 판정(처음 자리 기준)을 끈다
    mesh.frustumCulled = false;
    parts.push({ mesh, local: toCenter.clone().multiply(o.matrixWorld) });
    group.add(mesh);
  });
  const m = new Matrix4();
  const tmp = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const s = new Vector3(COIN_SCALE, COIN_SCALE, COIN_SCALE);

  return {
    group,
    /** coins: 규칙의 동전 자리 목록, t: 초 */
    update(coins, t) {
      const n = Math.min(coins.length, count);
      for (let i = 0; i < n; i++) {
        q.setFromAxisAngle(up, t * 3 + i);
        p.set(coins[i].x, COIN_Y + 0.15 * Math.sin(t * 4 + i * 1.7), coins[i].z);
        m.compose(p, q, s);
        for (const part of parts) part.mesh.setMatrixAt(i, tmp.multiplyMatrices(m, part.local));
      }
      for (const part of parts) {
        part.mesh.count = n;
        part.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const part of parts) part.mesh.dispose();
    },
  };
}

/**
 * 3D 화면. 규칙 상태를 그리기만 하고 바꾸지 않는다.
 * ready: 모델을 다 받으면 끝나는 Promise. update(state, dt), reset(state), playEvents(events, juice, sound).
 */
export function createView(engine) {
  const { camera } = engine;
  camera.fov = 55;
  camera.far = 160;
  camera.updateProjectionMatrix();
  const follow = createFollowCamera(camera);
  const target = new Vector3();
  const at = new Vector3();
  let stage = null;
  let rig = null;
  let coins = null;
  let clock = 0;
  let disposed = false;

  const ready = Promise.all([loadModel(assetUrl(PLAYER)), ...PROPS.map((n) => loadModel(assetUrl(`models/platformer/${n}.glb`)))])
    .then(([player, coin, fence, tree, flowers]) => {
      if (disposed) return;
      stage = createStage(engine, { fence, tree, flowers });
      rig = createRig(player);
      coins = createCoins(coin, TUNE.coins);
      stage.root.add(rig.root, coins.group);
    });

  function place(state) {
    target.set(state.x, BODY_Y, state.z);
    rig.root.position.set(state.x, hopHeight(state), state.z);
    stage.sun.position.set(state.x + 6, 14, state.z + 8);
    stage.sun.target.position.set(state.x, 0, state.z);
  }

  return {
    ready,
    update(state, dt) {
      if (!rig) return;
      clock += dt;
      place(state);
      rig.update(dt, state.vx, state.vz);
      coins.update(state.coins, clock);
      follow.update(target, dt);
    },
    /** 새 판: 캐릭터는 앞(-z)을 보고 카메라는 바로 그 뒤로 */
    reset(state) {
      if (!rig) return;
      place(state);
      rig.face(Math.PI);
      rig.sq.v = 0;
      coins.update(state.coins, clock);
      follow.snap(target);
    },
    playEvents(events, juice, sound) {
      if (!rig) return;
      for (const e of events) {
        switch (e.type) {
          case 'pick':
            at.set(e.x, COIN_Y, e.z);
            juice.burst(at, { color: 0xffd23f, count: 16 });
            juice.popup('+1', at.setY(COIN_Y + 1));
            juice.vibrate(15);
            sound.play('__GAME_ID__-pick', { volume: 0.6, rate: 0.95 + Math.random() * 0.15 });
            break;
          case 'hop':
            rig.sq.v = 1;
            juice.tween(rig.sq, 'v', 0, 260);
            break;
          case 'land':
            rig.sq.v = -0.6;
            juice.tween(rig.sq, 'v', 0, 200);
            break;
          case 'end':
            at.copy(target).setY(BODY_Y + 1);
            juice.burst(at, { color: 0xffd23f, count: 40 });
            juice.burst(at, { color: 0xffffff, count: 24 });
            juice.vibrate([40, 30, 40]);
            sound.play('__GAME_ID__-end', { volume: 0.8 });
            break;
          default:
            break;
        }
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      rig?.dispose();
      coins?.dispose();
      stage?.dispose();
      rig = null;
      coins = null;
      stage = null;
    },
  };
}
