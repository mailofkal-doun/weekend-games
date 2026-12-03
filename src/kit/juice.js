import {
  BoxGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Vector3,
} from 'three';

export const ease = {
  linear: (t) => t,
  outCubic: (t) => 1 - (1 - t) ** 3,
  outBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
};

/** 시간 t(ms)에서의 흔들림 오프셋. 시간이 지날수록 약해지고 duration에서 정확히 0. */
export function shakeOffset(t, duration, intensity, seed) {
  if (!(t < duration) || !(duration > 0)) return { x: 0, y: 0 };
  const k = intensity * (1 - t / duration);
  const a = Math.sin(t * 0.09 + seed * 12.9898) * Math.cos(t * 0.053 + seed * 78.233);
  const b = Math.sin(t * 0.071 + seed * 37.719) * Math.cos(t * 0.047 + seed * 4.581);
  // |a|,|b| <= 1 이므로 길이가 k를 넘지 않게 정규화한다
  const len = Math.hypot(a, b);
  const s = len > 1 ? 1 / len : 1;
  return { x: a * s * k, y: b * s * k };
}

const MAX_PARTICLES = 200;
const PARTICLE_LIFE = 0.5;
const GRAVITY = 9;
const POPUP_LIFE = 0.8;

export function createJuice(engine) {
  const { scene, camera } = engine;

  // 흔들림: 마지막에 적용한 오프셋과 그 결과 위치를 기억해 카메라가 밀리지 않게 한다
  let shakeState = null; // {t, duration, intensity, seed}
  let appliedOffset = new Vector3();
  let appliedPos = null;

  // 히트스톱
  let hitstopTimer = null;
  let hitstopEnd = 0;

  // 번쩍임
  let whiteMat = null;
  const flashes = new Map(); // obj -> {left, originals: Map(mesh -> material)}

  // 파티클
  const geo = new BoxGeometry(0.12, 0.12, 0.12);
  const mat = new MeshBasicMaterial({ color: 0xffffff });
  const mesh = new InstancedMesh(geo, mat, MAX_PARTICLES);
  mesh.frustumCulled = false;
  const hidden = new Matrix4().makeScale(0, 0, 0);
  const tmpColor = new Color();
  const particles = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles.push({ life: 0, pos: new Vector3(), vel: new Vector3() });
    mesh.setMatrixAt(i, hidden);
    mesh.setColorAt(i, tmpColor.set(0xffd23f));
  }
  scene.add(mesh);
  let nextSlot = 0;
  const m4 = new Matrix4();

  // 팝업
  const popups = [];

  const tweens = [];
  let disposed = false;

  function shake(intensity = 0.3, ms = 200) {
    if (disposed) return;
    shakeState = { t: 0, duration: ms, intensity, seed: Math.random() * 100 };
  }

  function hitstop(ms = 70) {
    if (disposed) return;
    const end = Date.now() + ms;
    if (hitstopTimer !== null) {
      if (end <= hitstopEnd) return;
      clearTimeout(hitstopTimer);
    } else {
      engine.setTimeScale(0);
    }
    hitstopEnd = end;
    hitstopTimer = setTimeout(() => {
      hitstopTimer = null;
      engine.setTimeScale(1);
    }, ms);
  }

  function flash(obj, ms = 100) {
    if (disposed) return;
    const left = ms / 1000;
    const existing = flashes.get(obj);
    if (existing) {
      existing.left = Math.max(existing.left, left);
      return;
    }
    if (!whiteMat) whiteMat = new MeshBasicMaterial({ color: 0xffffff });
    const originals = new Map();
    obj.traverse((o) => {
      if (o.isMesh) {
        originals.set(o, o.material);
        o.material = whiteMat;
      }
    });
    flashes.set(obj, { left, originals });
  }

  function burst(pos, opts = {}) {
    if (disposed) return;
    const count = Math.min(opts.count ?? 12, MAX_PARTICLES);
    tmpColor.set(opts.color ?? 0xffd23f);
    for (let n = 0; n < count; n++) {
      const i = nextSlot;
      nextSlot = (nextSlot + 1) % MAX_PARTICLES;
      const p = particles[i];
      p.life = PARTICLE_LIFE;
      p.pos.copy(pos);
      p.vel.set(Math.random() - 0.5, Math.random() * 0.8 + 0.4, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 3);
      mesh.setColorAt(i, tmpColor);
    }
    mesh.instanceColor.needsUpdate = true;
  }

  function popup(text, pos) {
    const host = engine.renderer?.domElement?.parentElement;
    if (disposed || !host || typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.textContent = text;
    el.style.cssText =
      "position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;" +
      "font-family:'Black Han Sans',system-ui,sans-serif;font-size:28px;color:#ffd23f;" +
      "text-shadow:-2px -2px 0 #1b2340,2px -2px 0 #1b2340,-2px 2px 0 #1b2340,2px 2px 0 #1b2340;";
    host.append(el);
    popups.push({ el, pos: pos.clone(), age: 0 });
  }

  function vibrate(pattern) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // 진동 미지원 기기에서는 무시
    }
  }

  /** dispose 뒤에는 끝나지 않는 Promise를 돌려준다(해제된 장면을 다시 건드리지 않게). */
  function tween(obj, prop, to, ms, easing = 'outCubic') {
    const from = obj[prop];
    const fn = ease[easing] ?? ease.outCubic;
    return new Promise((resolve) => {
      if (disposed) return;
      tweens.push({ obj, prop, from, to, ms, t: 0, fn, resolve });
    });
  }

  function updateShake(dt) {
    // 게임이 카메라를 다시 썼다면 지난 오프셋은 이미 사라진 상태다
    const untouched = appliedPos && camera.position.equals(appliedPos);
    if (untouched) camera.position.sub(appliedOffset);
    appliedOffset.set(0, 0, 0);
    appliedPos = null;
    if (!shakeState) return;
    shakeState.t += dt * 1000;
    const o = shakeOffset(shakeState.t, shakeState.duration, shakeState.intensity, shakeState.seed);
    if (o.x === 0 && o.y === 0) {
      shakeState = null;
      return;
    }
    appliedOffset.set(o.x, o.y, 0).applyQuaternion(camera.quaternion);
    camera.position.add(appliedOffset);
    appliedPos = camera.position.clone();
  }

  function updateFlashes(dt) {
    for (const [obj, f] of flashes) {
      f.left -= dt;
      if (f.left <= 0) {
        for (const [m, orig] of f.originals) m.material = orig;
        flashes.delete(obj);
      }
    }
  }

  function updateParticles(dt) {
    let any = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (p.life <= 0) continue;
      any = true;
      p.life -= dt;
      if (p.life <= 0) {
        mesh.setMatrixAt(i, hidden);
        continue;
      }
      p.vel.y -= GRAVITY * dt;
      p.pos.addScaledVector(p.vel, dt);
      const s = p.life / PARTICLE_LIFE;
      m4.makeScale(s, s, s).setPosition(p.pos);
      mesh.setMatrixAt(i, m4);
    }
    if (any) mesh.instanceMatrix.needsUpdate = true;
  }

  const v = new Vector3();
  function updatePopups(dt) {
    const w = engine.renderer?.domElement?.clientWidth ?? 0;
    const h = engine.renderer?.domElement?.clientHeight ?? 0;
    // 흔들림이 방금 카메라를 옮겼으므로 행렬을 새로 계산한 뒤 투영한다
    if (popups.length) camera.updateMatrixWorld();
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      p.age += dt;
      if (p.age >= POPUP_LIFE) {
        p.el.remove();
        popups.splice(i, 1);
        continue;
      }
      const k = p.age / POPUP_LIFE;
      v.copy(p.pos).project(camera);
      // z > 1이면 카메라 뒤(또는 너무 멀리): 거울상으로 보이지 않게 숨긴다
      p.el.style.visibility = v.z > 1 ? 'hidden' : 'visible';
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h - k * 40;
      p.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      p.el.style.opacity = String(1 - k);
    }
  }

  function updateTweens(dt) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      tw.t += dt * 1000;
      const k = tw.ms > 0 ? Math.min(tw.t / tw.ms, 1) : 1;
      tw.obj[tw.prop] = tw.from + (tw.to - tw.from) * tw.fn(k);
      if (k >= 1) {
        tw.obj[tw.prop] = tw.to;
        tweens.splice(i, 1);
        tw.resolve();
      }
    }
  }

  function update(dt) {
    if (disposed) return;
    updateShake(dt);
    updateFlashes(dt);
    updateParticles(dt);
    updatePopups(dt);
    updateTweens(dt);
  }

  /** 타이머·팝업·파티클·흰 재질을 정리한다. 게임 dispose 뒤, engine.dispose 전에 부른다. */
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (hitstopTimer !== null) {
      clearTimeout(hitstopTimer);
      hitstopTimer = null;
      engine.setTimeScale(1);
    }
    if (appliedPos && camera.position.equals(appliedPos)) camera.position.sub(appliedOffset);
    shakeState = null;
    for (const f of flashes.values()) for (const [m, orig] of f.originals) m.material = orig;
    flashes.clear();
    whiteMat?.dispose();
    whiteMat = null;
    for (const p of popups) p.el.remove();
    popups.length = 0;
    tweens.length = 0;
    scene.remove(mesh);
    mesh.dispose();
    geo.dispose();
    mat.dispose();
  }

  return { shake, hitstop, flash, burst, popup, vibrate, tween, update, dispose };
}
