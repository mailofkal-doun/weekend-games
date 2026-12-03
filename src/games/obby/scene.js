import { Group, Vector3 } from 'three';
import { assetUrl, loadModel } from '../../kit/assets.js';
import { drawingFor } from '../../kit/drawings.js';
import { createClipPlayer } from '../../kit/anim.js';
import { createFollowCamera } from '../../kit/follow-camera.js';
import { OBBY } from './rules.js';
import { DECOR } from './course.js';
import { createStage } from './stage.js';

const PLAYER = 'models/characters/character-k.glb';
const GHOST = 'models/characters/character-a.glb';
const GHOST_OPACITY = 0.5;
const STAND = OBBY.halfHeight + OBBY.radius;
// 모델 키 2.7(모델 단위) → 캡슐 키 1.6m
const CHAR_SCALE = (2 * STAND) / 2.7;
const FOV = 55;
const WALK = 0.4;
const SPRINT = 3.8;
const LAND_SQUASH = 6;

/** 쓰는 플랫포머 모델 이름(도는 막대 'sweeper'는 코드로 그린다) */
function modelNames(course) {
  const names = new Set(['flag', ...DECOR.map((d) => d.model)]);
  for (const p of course) if (p.model !== 'sweeper') names.add(p.model);
  return [...names];
}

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
  body.rotation.y = Math.PI;

  const clips = model.userData.animations ?? [];
  const anim = createClipPlayer(model, { fade: 0.15 });
  const act = (name) => anim.action(clips.find((c) => c.name === name));
  const idle = act('idle');
  const walk = act('walk');
  const sprint = act('sprint');
  anim.fadeTo(idle);
  const byName = new Map([['idle', idle], ['walk', walk], ['sprint', sprint]]);
  const sq = { v: 0 };

  return {
    root,
    model,
    sq,
    /** speed는 수평 속도(m/s). 공중이면 지금 동작을 그대로 둔다 */
    update(dt, speed, grounded, vx, vz) {
      if (grounded) {
        const cur = anim.current;
        const fast = cur === sprint ? speed > SPRINT * 0.8 : speed > SPRINT;
        const moving = cur === idle ? speed > WALK : speed > WALK * 0.5;
        anim.fadeTo(fast ? sprint : moving ? walk : idle);
        if (walk) walk.timeScale = Math.min(1.4, Math.max(0.6, speed / 2.5));
        if (sprint) sprint.timeScale = Math.min(1.3, Math.max(0.8, speed / 6));
      }
      if (speed > 0.5) {
        let diff = Math.atan2(vx, vz) - body.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        body.rotation.y += diff * Math.min(1, dt * 14);
      }
      // sq.v > 0: 위로 늘어남(점프), < 0: 납작(착지)
      squash.scale.set(1 - 0.18 * sq.v, 1 + 0.25 * sq.v, 1 - 0.18 * sq.v);
      anim.update(dt);
    },
    face(yaw) {
      body.rotation.y = yaw;
    },
    get yaw() {
      return body.rotation.y;
    },
    get animName() {
      if (anim.current === sprint) return 'sprint';
      if (anim.current === walk) return 'walk';
      return 'idle';
    },
    /** 다른 폰에서 받은 동작·방향 그대로(유령). 모르는 동작 이름은 idle */
    mimic(dt, name, yaw) {
      anim.fadeTo(byName.get(name) ?? idle);
      body.rotation.y = yaw;
      anim.update(dt);
    },
    dispose() {
      anim.dispose();
    },
  };
}

/**
 * 각자 폰에서 친구를 보여 주는 반투명 캐릭터(character-a). 재질은 이 유령만 쓰도록 복제하고, 그림자는 드리우지 않는다.
 * update(dt, pose): pose = {x, y, z(캡슐 가운데), ry, anim} 또는 null(숨김).
 */
export function createGhostView(engine) {
  let rig = null;
  let disposed = false;
  const mats = new Map();
  const ghostMat = (m) => {
    if (!mats.has(m)) {
      const c = m.clone();
      c.transparent = true;
      c.opacity = GHOST_OPACITY;
      mats.set(m, c);
    }
    return mats.get(m);
  };

  const ready = loadModel(assetUrl(GHOST)).then((model) => {
    if (disposed) return;
    rig = createRig(model);
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.material = Array.isArray(o.material) ? o.material.map(ghostMat) : ghostMat(o.material);
    });
    rig.root.visible = false;
    engine.scene.add(rig.root);
  });

  return {
    ready,
    update(dt, pose) {
      if (!rig) return;
      rig.root.visible = Boolean(pose);
      if (!pose) return;
      rig.root.position.set(pose.x, pose.y - STAND - 0.02, pose.z);
      rig.mimic(dt, pose.anim, pose.ry);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (rig) {
        engine.scene.remove(rig.root);
        rig.dispose();
        rig = null;
      }
      for (const m of mats.values()) m.dispose();
      mats.clear();
    },
  };
}

/**
 * 장애물 코스 3D 화면. 그리기만 하고 규칙·물리 상태는 바꾸지 않는다.
 * update(dt, character, clock): 캐릭터와 움직이는 조각을 옮기고 카메라·그림자 빛이 따라간다.
 * playEvents(events, juice, sound): sim·규칙 이벤트 연출.
 */
export function createObbyView(engine, course) {
  const { camera } = engine;
  camera.fov = FOV;
  camera.far = 140;
  camera.updateProjectionMatrix();
  const follow = createFollowCamera(camera);
  let stage = null;
  let rig = null;
  let disposed = false;
  const target = new Vector3();
  const at = new Vector3();

  const names = modelNames(course);
  const ready = Promise.all([loadModel(assetUrl(PLAYER)), drawingFor('flag', 0), ...names.map((n) => loadModel(assetUrl(`models/platformer/${n}.glb`)))])
    .then(([player, drawing, ...protos]) => {
      if (disposed) return;
      const byName = Object.fromEntries(names.map((n, i) => [n, protos[i]]));
      const used = new Set();
      // 처음 한 번은 받은 복제본을, 그다음부터는 그것을 다시 복제(geometry/material 공유)
      const models = (n) => {
        if (!used.has(n)) {
          used.add(n);
          return byName[n];
        }
        return byName[n].clone();
      };
      stage = createStage(engine, course, models, drawing);
      rig = createRig(player);
      stage.root.add(rig.root);
    });

  function place(ch) {
    target.set(ch.position.x, ch.position.y, ch.position.z);
    rig.root.position.set(target.x, target.y - STAND - 0.02, target.z);
    const sun = stage.sun;
    sun.position.set(target.x + 6, target.y + 14, target.z + 8);
    sun.target.position.copy(target);
  }

  return {
    ready,
    update(dt, ch, clock) {
      if (!rig) return;
      stage.update(clock);
      place(ch);
      rig.update(dt, Math.hypot(ch.velocity.x, ch.velocity.z), ch.grounded, ch.velocity.x, ch.velocity.z);
      follow.update(target, dt);
    },
    /** 카메라를 바로 그 자리로(시작, 다시 태어날 때). 캐릭터는 앞(-z)을 본다 */
    snap(ch) {
      if (!rig) return;
      place(ch);
      rig.face(Math.PI);
      follow.snap(target);
    },
    reset() {
      stage?.reset();
    },
    /** 다른 폰에 보낼 내 자세: 캡슐 가운데, 몸 방향, 동작 이름 */
    pose(ch) {
      if (!rig) return null;
      return { x: ch.position.x, y: ch.position.y, z: ch.position.z, ry: rig.yaw, anim: rig.animName };
    },
    playEvents(events, juice, sound) {
      if (!rig) return;
      for (const e of events) {
        switch (e.type) {
          case 'jump':
            rig.sq.v = 1;
            juice.tween(rig.sq, 'v', 0, 260);
            break;
          case 'land':
            if (e.speed < LAND_SQUASH) break;
            rig.sq.v = -Math.min(1, e.speed / 16);
            juice.tween(rig.sq, 'v', 0, 220);
            break;
          case 'bonk':
            juice.shake(0.15);
            juice.vibrate(25);
            sound.play('obby-bonk', { volume: 0.4, rate: 1.2 });
            break;
          case 'checkpoint': {
            const f = stage.flags[e.index - 1];
            if (!f) break;
            stage.lightRing(e.index);
            juice.tween(f.obj.position, 'y', f.top, 650, 'outBack');
            juice.burst(at.set(f.obj.position.x, f.top + 1.5, f.obj.position.z), { color: 0xffd23f, count: 30 });
            juice.burst(at, { color: 0xffffff, count: 16 });
            sound.play('obby-checkpoint', { volume: 0.7 });
            break;
          }
          case 'fall':
            if (e.index !== undefined) {
              juice.flash(rig.model, 120);
              juice.shake(0.3);
              juice.vibrate(40);
            }
            sound.play('obby-fall', { volume: 0.7 });
            break;
          case 'finish':
            at.copy(target).setY(target.y + 1);
            juice.burst(at, { color: 0xffd23f, count: 40 });
            juice.burst(at, { color: 0xffffff, count: 30 });
            juice.shake(0.2);
            juice.vibrate([40, 30, 40]);
            sound.play('obby-finish', { volume: 0.8 });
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
      stage?.dispose();
      rig = null;
      stage = null;
    },
  };
}
