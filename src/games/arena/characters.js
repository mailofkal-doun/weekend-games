import {
  AdditiveBlending,
  AnimationClip,
  Group,
  IcosahedronGeometry,
  LoopOnce,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
} from 'three';
import { createClipPlayer } from '../../kit/anim.js';
import { ARENA } from './rules.js';

export const CHAR_SCALE = 1.2;
// 모델 단위 높이: 어깨(팔 회전축) 1.8, 총열 1.92, 머리 끝 2.7
/** 총열 높이(m). 총알도 이 높이로 그리고, 상자는 이보다 높다(map.js WALL_HEIGHT). */
export const GUN_Y = 1.92 * CHAR_SCALE;
export const CHEST_Y = 1.5 * CHAR_SCALE;
export const HEAD_TOP = 2.7 * CHAR_SCALE;

const ARM = 'arm-right.';
const RUN_SPEED = 0.8;
const FLASH_TIME = 0.07;
const STREAK_FADE = 0.25;

function subClip(clip, keep, suffix) {
  return clip && new AnimationClip(clip.name + suffix, clip.duration, clip.tracks.filter(keep));
}

/**
 * 블래스터를 오른팔 끝에 쥐어 준다. 모델의 총구는 -z, 손잡이는 +z 아래쪽이다.
 * holding-right 자세에서 팔의 -y가 앞(+z)을 향하므로, 총구(-z)를 팔 -y로, 총 위(+y)를 팔 +z로 돌린다.
 */
function attachBlaster(model, blaster) {
  const arm = model.getObjectByName('arm-right') ?? model;
  blaster.rotation.set(Math.PI / 2, Math.PI, 0);
  blaster.position.set(-0.2, -1.13, 0.12);
  arm.add(blaster);
  const muzzle = new Object3D();
  muzzle.position.set(0, 0.06, -0.42);
  blaster.add(muzzle);
  return muzzle;
}

function createAnimator(model, clips) {
  const player = createClipPlayer(model, { fade: 0.15 });
  const find = (name) => clips.find((c) => c.name === name);
  const action = player.action;
  const notArm = (t) => !t.name.startsWith(ARM);
  const idle = action(subClip(find('idle'), notArm, '-body'));
  const run = action(subClip(find('sprint'), notArm, '-body'));
  const hold = action(find('holding-right'));
  const shoot = action(subClip(find('holding-right-shoot'), (t) => t.name.startsWith(ARM), '-arm'));
  const die = action(find('die'));
  // 쏘기 동작의 끝 자세는 holding-right와 같다. 끝에 멈춰 두면 hold로 돌아갈 때 팔이 한 프레임 내려가지 않는다
  for (const a of [shoot, die]) {
    if (!a) continue;
    a.setLoop(LoopOnce, 1);
    a.clampWhenFinished = true;
  }
  const fadeTo = player.fadeTo;

  function alive() {
    player.stopAll();
    fadeTo(idle);
    hold?.reset().play();
  }
  alive();

  return {
    move(speed) {
      const running = player.current === run ? speed > RUN_SPEED * 0.6 : speed > RUN_SPEED;
      fadeTo(running ? run : idle);
      if (run) run.timeScale = Math.min(1.3, Math.max(0.6, speed / ARENA.speed));
    },
    shoot() {
      if (!shoot) return;
      shoot.reset().play();
      hold?.setEffectiveWeight(0);
    },
    die() {
      shoot?.stop();
      hold?.fadeOut(0.1);
      player.current?.fadeOut(0.1);
      die?.reset().setEffectiveWeight(1).fadeIn(0.1).play();
      player.current = die;
    },
    alive,
    update(dt) {
      if (hold && player.current !== die && !shoot?.isRunning()) hold.setEffectiveWeight(1);
      player.update(dt);
    },
    dispose: player.dispose,
  };
}

/**
 * 캐릭터 한 명: 모델 + 오른손 블래스터 + 발밑 고리 + 방패 + 총구 번쩍임 + 대시 자국.
 * root는 경기장 위치, body는 바라보는 방향과 탈락 점프를 맡는다.
 * 모델·블래스터의 geometry/material은 다른 복제본과 공유하므로 해제하지 않는다.
 */
export function createCharacter({ model, blaster, clips, color }) {
  const root = new Group();
  const body = new Group();
  model.scale.setScalar(CHAR_SCALE);
  body.add(model);
  root.add(body);
  const muzzle = attachBlaster(model, blaster);
  model.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });

  const own = [];
  const mk = (geo, mat) => {
    own.push(geo, mat);
    return new Mesh(geo, mat);
  };

  const ring = mk(new RingGeometry(0.66, 1.0, 40), new MeshBasicMaterial({ color, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  root.add(ring);

  const shield = mk(
    new SphereGeometry(0.7 * HEAD_TOP, 24, 16),
    new MeshBasicMaterial({ color: 0x9be9ff, transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false }),
  );
  shield.position.y = HEAD_TOP / 2;
  shield.visible = false;
  root.add(shield);

  const flash = mk(
    new IcosahedronGeometry(0.4, 0),
    new MeshBasicMaterial({ color: 0xfff1a0, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  flash.visible = false;
  muzzle.add(flash);

  const streakGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const streak = mk(
    streakGeo,
    new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  streak.position.y = 0.05;
  streak.visible = false;

  const anim = createAnimator(model, clips);
  const ko = { h: 0, dx: 0, dz: 0 };
  let yaw = 0;
  let dead = false;
  let shieldT = 0;
  let flashT = 0;
  let clock = 0;
  const dash = { on: false, x0: 0, z0: 0, fade: 0 };

  function drawStreak(x1, z1) {
    const dx = x1 - dash.x0;
    const dz = z1 - dash.z0;
    const len = Math.hypot(dx, dz);
    streak.visible = len > 0.2;
    streak.position.set(dash.x0 + dx / 2, 0.05, dash.z0 + dz / 2);
    streak.rotation.y = Math.atan2(dx, dz);
    streak.scale.set(0.9, 1, len);
  }

  return {
    root,
    model,
    streak,
    ko,
    get dead() {
      return dead;
    },
    muzzleWorld(out) {
      return muzzle.getWorldPosition(out);
    },
    /** 상태값을 받아 둔다. 실제 그리기는 update(dt)에서. */
    sync(p, x, z) {
      const fx = Number(p.fx);
      const fz = Number(p.fz);
      if (!dead && Number.isFinite(fx) && Number.isFinite(fz) && (fx !== 0 || fz !== 0)) yaw = Math.atan2(fx, fz);
      shieldT = Number(p.shieldT) || 0;
      if (p.dashT > 0 && !dash.on) {
        dash.on = true;
        dash.x0 = x;
        dash.z0 = z;
        streak.material.opacity = 0.5;
      }
      if (dash.on) {
        drawStreak(x, z);
        if (!(p.dashT > 0)) {
          dash.on = false;
          dash.fade = STREAK_FADE;
        }
      }
      if (p.hp <= 0 && !dead) {
        dead = true;
        anim.die();
      } else if (p.hp > 0 && dead) {
        dead = false;
        ko.h = 0;
        body.position.set(0, 0, 0);
        model.rotation.y = 0;
        anim.alive();
      }
    },
    fire() {
      if (dead) return;
      anim.shoot();
      flashT = FLASH_TIME;
    },
    /** 탈락: 맞은 방향(dx, dz)으로 튕겨 오르며 한 바퀴. ko.h(0→1)는 juice.tween이 올린다. */
    knockOut(dx, dz) {
      const d = Math.hypot(dx, dz) || 1;
      ko.h = 0;
      ko.dx = dx / d;
      ko.dz = dz / d;
    },
    update(dt, speed) {
      clock += dt;
      if (!dead) anim.move(speed);
      anim.update(dt);

      // 바라보는 방향은 짧은 쪽으로 빠르게 돈다
      let diff = yaw - body.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      body.rotation.y += diff * Math.min(1, dt * 18);

      if (dead) {
        const h = ko.h;
        body.position.set(ko.dx * 1.4 * h, 3.2 * h * (1 - h), ko.dz * 1.4 * h);
        model.rotation.y = h * Math.PI * 2;
      }

      shield.visible = shieldT > 0 && (shieldT > 0.4 || Math.floor(clock * 12) % 2 === 0);
      if (shield.visible) shield.scale.setScalar(1 + Math.sin(clock * 10) * 0.04);

      flashT = Math.max(0, flashT - dt);
      flash.visible = flashT > 0;
      if (flash.visible) {
        const k = 1 + (1 - flashT / FLASH_TIME) * 0.8;
        flash.scale.setScalar(k);
        flash.rotation.set(clock * 7, clock * 11, 0);
      }

      if (!dash.on && dash.fade > 0) {
        dash.fade = Math.max(0, dash.fade - dt);
        streak.material.opacity = 0.5 * (dash.fade / STREAK_FADE);
        streak.visible = dash.fade > 0;
      }
    },
    dispose() {
      anim.dispose();
      for (const o of own) o.dispose();
    },
  };
}
