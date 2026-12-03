import {
  CanvasTexture,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  SRGBColorSpace,
} from 'three';

function skyTexture(top, bottom) {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** 하늘 그라데이션 배경과 아래쪽 색 안개. dispose는 원래 배경·안개로 돌린다 */
export function createSky(scene, { top = '#7fcaf5', bottom = '#dff4ff', near = 32, far = 80 } = {}) {
  const sky = skyTexture(top, bottom);
  const prevBackground = scene.background;
  const prevFog = scene.fog;
  scene.background = sky;
  scene.fog = new Fog(bottom, near, far);
  return {
    dispose() {
      sky.dispose();
      if (scene.background === sky) scene.background = prevBackground;
      scene.fog = prevFog;
    },
  };
}

/** 반구광 1 + 그림자 방향광 1(작은 그림자 맵). box는 그림자 카메라 범위 */
export function createLights(parent, { box = { left: -18, right: 18, top: 14, bottom: -14, near: 2, far: 60 }, mapSize = 1024, sunPos = [8, 20, 10] } = {}) {
  const hemi = new HemisphereLight(0xeaf7ff, 0x7bbf8a, 1.5);
  const sun = new DirectionalLight(0xfff3dc, 2.4);
  sun.position.set(...sunPos);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mapSize, mapSize);
  Object.assign(sun.shadow.camera, box);
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  parent.add(hemi, sun);
  return {
    hemi,
    sun,
    dispose() {
      sun.dispose();
      hemi.dispose();
    },
  };
}

const tmp = new Matrix4();

/** 같은 모델 여러 개를 메시(재질)마다 InstancedMesh 하나로 그린다. geometry/material은 공유본이라 해제하지 않는다. */
export function instanceModel(model, matrices, { castShadow = false, receiveShadow = false } = {}) {
  const group = new Group();
  model.updateMatrixWorld(true);
  const inv = new Matrix4().copy(model.matrixWorld).invert();
  model.traverse((o) => {
    if (!o.isMesh) return;
    const local = new Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const inst = new InstancedMesh(o.geometry, o.material, matrices.length);
    matrices.forEach((m, i) => inst.setMatrixAt(i, tmp.multiplyMatrices(m, local)));
    inst.castShadow = castShadow;
    inst.receiveShadow = receiveShadow;
    inst.computeBoundingSphere();
    group.add(inst);
  });
  return group;
}

/** instanceModel로 만든 묶음의 InstancedMesh만 해제한다 */
export function disposeInstances(group) {
  group.traverse((o) => o.isInstancedMesh && o.dispose());
}
