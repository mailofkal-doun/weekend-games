import { Box3, Group, Matrix4, Vector3 } from 'three';
import { flagDresser } from '../../kit/drawing-flag.js';
import { createLights, createSky, disposeInstances, instanceModel } from '../../kit/scenery.js';
import { COURSE, GOAL, padBox } from './rules.js';

const FLAG_H = 3; // 골 깃발 높이(m)

/** 모델 경계 상자를 발판 상자에 꼭 맞추는 행렬 */
function fitMatrix(bounds, pad) {
  const { pos, half } = padBox(pad);
  const size = bounds.getSize(new Vector3());
  const c = bounds.getCenter(new Vector3());
  return new Matrix4()
    .makeTranslation(pos.x, pos.y, pos.z)
    .multiply(new Matrix4().makeScale((2 * half.x) / size.x, (2 * half.y) / size.y, (2 * half.z) / size.z))
    .multiply(new Matrix4().makeTranslation(-c.x, -c.y, -c.z));
}

/** 깃대가 원점에 오고 깃발이 -z로 날리는 모델(flag.glb)을 높이 FLAG_H로 */
function flagObject(model, dresser) {
  const g = new Group();
  const k = FLAG_H / 0.9;
  model.scale.setScalar(k);
  model.position.set(-0.5 * k, 0, 0.5 * k);
  model.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  g.add(model);
  dresser?.dress(g, k);
  return g;
}

/**
 * 움직이지 않는 세상: 하늘, 빛, 발판(모델마다 InstancedMesh 하나), 골 깃발.
 * models: 이름 → loadModel 복제본(COURSE에 쓴 모델과 flag)
 * drawing: 아이 그림 텍스처(없으면 null이라 기본 깃발). 공유 텍스처라 여기서 dispose하지 않는다.
 */
export function createStage(engine, models, drawing = null) {
  const { scene } = engine;
  const root = new Group();
  scene.add(root);
  const sky = createSky(scene, { near: 30, far: 95 });
  const lights = createLights(root, { box: { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 50 } });
  root.add(lights.sun.target);

  const instanced = [];
  for (const name of new Set(COURSE.map((p) => p.model))) {
    const model = models[name];
    model.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(model);
    const list = COURSE.filter((p) => p.model === name).map((p) => fitMatrix(bounds, p));
    const g = instanceModel(model, list, { castShadow: true, receiveShadow: true });
    instanced.push(g);
    root.add(g);
  }

  const dresser = flagDresser(drawing);
  const flag = flagObject(models.flag, dresser);
  flag.position.set(GOAL.x, GOAL.top, GOAL.z - GOAL.hz + 1);
  flag.rotation.y = -Math.PI / 2;
  root.add(flag);

  return {
    root,
    sun: lights.sun,
    dispose() {
      for (const g of instanced) disposeInstances(g);
      dresser?.dispose();
      lights.dispose();
      scene.remove(root);
      sky.dispose();
    },
  };
}
