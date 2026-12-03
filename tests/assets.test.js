import { test, expect, vi } from 'vitest';
import { BoxGeometry, Group, Mesh } from 'three';

// 받는 쪽은 가짜로: url마다 미리 만든 장면·텍스처를 돌려주고 몇 번 받았는지 센다
const net = vi.hoisted(() => ({ scenes: new Map(), textures: new Map(), gltfLoads: 0 }));
vi.mock('three/addons/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    loadAsync(url) {
      net.gltfLoads += 1;
      return Promise.resolve({ scene: net.scenes.get(url), animations: [] });
    }
  },
}));
vi.mock('three', async (importOriginal) => ({
  ...(await importOriginal()),
  TextureLoader: class {
    loadAsync(url) {
      return Promise.resolve(net.textures.get(url));
    }
  },
}));

const { loadModel, loadTexture, releaseGpu } = await import('../src/kit/assets.js');

/** dispose 횟수를 세는 가짜 재질·텍스처 */
const fakeTexture = () => ({ isTexture: true, dispose: vi.fn() });
const fakeMaterial = (props = {}) => ({ isMaterial: true, dispose: vi.fn(), ...props });
const countedGeometry = () => {
  const g = new BoxGeometry();
  vi.spyOn(g, 'dispose');
  return g;
};

test('releaseGpu: 캐시한 모델의 재질·텍스처·지오메트리와 받은 텍스처를 한 번씩 dispose하고, 캐시는 그대로 쓴다', async () => {
  const map = fakeTexture();
  const shared = fakeMaterial({ map, normalMap: null });
  const other = fakeMaterial();
  const geoA = countedGeometry();
  const geoB = countedGeometry();
  const scene = new Group();
  // 재질 하나를 두 메시가 같이 쓰고, 한 메시는 재질 배열을 쓴다
  scene.add(new Mesh(geoA, shared), new Mesh(geoB, [shared, other]));
  net.scenes.set('m/a.glb', scene);
  const drawing = fakeTexture();
  net.textures.set('d/star.png', drawing);

  const first = await loadModel('m/a.glb');
  const second = await loadModel('m/a.glb');
  expect(net.gltfLoads).toBe(1);
  expect(first).not.toBe(second);
  expect(first.children[0].material).toBe(shared); // 복제본은 원본 재질을 같이 쓴다
  await loadTexture('d/star.png');

  releaseGpu();
  for (const r of [shared, other, map, geoA, geoB, drawing]) expect(r.dispose).toHaveBeenCalledTimes(1);

  // 다음 판: 다시 받지 않고 캐시에서 복제한다(렌더러가 처음 쓸 때 다시 올린다)
  const again = await loadModel('m/a.glb');
  expect(net.gltfLoads).toBe(1);
  expect(again.children[1].material[0]).toBe(shared);
});
