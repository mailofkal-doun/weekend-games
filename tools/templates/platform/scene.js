import { Group, Vector3 } from 'three';
import { assetUrl, loadModel } from '../../kit/assets.js';
import { drawingFor } from '../../kit/drawings.js';
import { createClipPlayer } from '../../kit/anim.js';
import { createFollowCamera } from '../../kit/follow-camera.js';
import { BODY, COURSE } from './rules.js';
import { createStage } from './stage.js';

const PLAYER = 'models/characters/character-a.glb';
const STAND = BODY.halfHeight + BODY.radius;
const CHAR_SCALE = (2 * STAND) / 2.7; // 모델 키 2.7 → 캡슐 키 1.6m
const WALK = 0.4; // 이보다 빠르면 걷기(m/s)
const SPRINT = 3.8; // 이보다 빠르면 달리기(m/s)
const LAND_SQUASH = 6; // 이보다 빠르게 떨어져 닿으면 납작해진다(m/s)

/** 캐릭터: 움직이는 쪽을 보고, 땅에서는 빠르기에 따라 서기·걷기·달리기. sq.v > 0이면 위로 늘어나고 < 0이면 납작해진다 */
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
    /** 공중에서는 지금 동작을 그대로 둔다 */
    update(dt, vx, vz, grounded) {
      const speed = Math.hypot(vx, vz);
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

/**
 * 3D 화면. 물리 캐릭터(ch)를 따라 그리기만 한다.
 * ready: 모델을 다 받으면 끝나는 Promise. update(dt, ch), snap(ch), playEvents(events, juice, sound).
 */
export function createView(engine) {
  const { camera } = engine;
  camera.fov = 55;
  camera.far = 140;
  camera.updateProjectionMatrix();
  const follow = createFollowCamera(camera);
  const target = new Vector3();
  const at = new Vector3();
  let stage = null;
  let rig = null;
  let disposed = false;

  const names = [...new Set([...COURSE.map((p) => p.model), 'flag'])];
  const ready = Promise.all([loadModel(assetUrl(PLAYER)), drawingFor('flag', 0), ...names.map((n) => loadModel(assetUrl(`models/platformer/${n}.glb`)))])
    .then(([player, drawing, ...props]) => {
      if (disposed) return;
      stage = createStage(engine, Object.fromEntries(names.map((n, i) => [n, props[i]])), drawing);
      rig = createRig(player);
      stage.root.add(rig.root);
    });

  function place(ch) {
    target.set(ch.position.x, ch.position.y, ch.position.z);
    rig.root.position.set(target.x, target.y - STAND - 0.02, target.z);
    stage.sun.position.set(target.x + 6, target.y + 14, target.z + 8);
    stage.sun.target.position.copy(target);
  }

  return {
    ready,
    update(dt, ch) {
      if (!rig) return;
      place(ch);
      rig.update(dt, ch.velocity.x, ch.velocity.z, ch.grounded);
      follow.update(target, dt);
    },
    /** 카메라를 바로 그 자리로(시작, 떨어져서 다시 설 때). 캐릭터는 앞(-z)을 본다 */
    snap(ch) {
      if (!rig) return;
      place(ch);
      rig.face(Math.PI);
      rig.sq.v = 0;
      follow.snap(target);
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
            juice.burst(at.copy(target).setY(target.y - STAND), { color: 0xffffff, count: 10 });
            break;
          case 'fall':
            juice.shake(0.2);
            juice.vibrate(40);
            sound.play('__GAME_ID__-fall', { volume: 0.7 });
            break;
          case 'goal':
            at.copy(target).setY(target.y + 1);
            juice.burst(at, { color: 0xffd23f, count: 40 });
            juice.burst(at, { color: 0xffffff, count: 30 });
            juice.shake(0.2);
            juice.vibrate([40, 30, 40]);
            sound.play('__GAME_ID__-goal', { volume: 0.8 });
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
