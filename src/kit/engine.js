import {
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  SRGBColorSpace,
  ACESFilmicToneMapping,
  PCFShadowMap,
} from 'three';
import { isDebug, createDebugOverlay } from './debug.js';

/** 프레임 간격(초). 백그라운드 복귀는 maxDt로 자르고, 시계 역행은 0. */
export function stepClock(prevMs, nowMs, maxDt = 0.1) {
  const dt = (nowMs - prevMs) / 1000;
  if (!(dt > 0)) return 0;
  return Math.min(dt, maxDt);
}

export function createEngine(container, opts = {}) {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
  container.append(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.1, 500);
  const subs = new Set();
  const debug = (opts.debug ?? isDebug()) ? createDebugOverlay(renderer) : null;

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  let timeScale = 1;
  let raf = 0;
  let disposed = false;
  let prev = 0;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = stepClock(prev, now) * timeScale;
    prev = now;
    for (const fn of [...subs]) fn(dt);
    renderer.render(scene, camera);
    debug?.tick(now);
  }

  return {
    renderer,
    scene,
    camera,
    onUpdate(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    start() {
      if (raf || disposed) return;
      prev = performance.now();
      raf = requestAnimationFrame(frame);
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    },
    setTimeScale(s) {
      timeScale = Math.max(0, s);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      this.stop();
      subs.clear();
      window.removeEventListener('resize', resize);
      debug?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
