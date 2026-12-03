import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { TextureLoader, SRGBColorSpace } from 'three';
import { BASE } from '../config.js';

export function assetUrl(path) {
  return `${BASE}assets/${path.replace(/^\/+/, '')}`;
}

let gltfLoader;
let textureLoader;
const gltfCache = new Map();
const textureCache = new Map();
// 다 받은 원본. releaseGpu가 바로 훑을 수 있게 따로 둔다
const loadedScenes = new Set();
const loadedTextures = new Set();

/** 같은 URL은 한 번만 받고, 호출마다 복제본을 돌려준다. 클립은 userData.animations. */
export async function loadModel(url) {
  if (!gltfCache.has(url)) {
    gltfLoader ??= new GLTFLoader();
    const p = gltfLoader.loadAsync(url);
    gltfCache.set(url, p);
    p.then(
      (gltf) => loadedScenes.add(gltf.scene),
      () => gltfCache.delete(url),
    );
  }
  const gltf = await gltfCache.get(url);
  const obj = clone(gltf.scene);
  obj.userData.animations = gltf.animations;
  return obj;
}

export function loadTexture(url) {
  if (!textureCache.has(url)) {
    textureLoader ??= new TextureLoader();
    const p = textureLoader.loadAsync(url).then((t) => {
      t.colorSpace = SRGBColorSpace;
      return t;
    });
    textureCache.set(url, p);
    p.then(
      (t) => loadedTextures.add(t),
      () => textureCache.delete(url),
    );
  }
  return textureCache.get(url);
}

/**
 * 캐시한 모델(재질·텍스처·지오메트리)과 텍스처의 GPU 자원을 놓는다. 렌더러를 버리기 직전에 부른다.
 * dispose()가 렌더러가 달아 둔 'dispose' 리스너를 떼므로 지난 렌더러가 메모리에 남지 않는다.
 * 캐시와 원본 데이터는 그대로라 다음 렌더러가 처음 쓸 때 다시 올린다.
 */
export function releaseGpu() {
  const used = new Set(loadedTextures);
  for (const scene of loadedScenes) {
    scene.traverse((o) => {
      if (o.geometry) used.add(o.geometry);
      for (const m of [o.material].flat()) {
        if (!m) continue;
        used.add(m);
        for (const v of Object.values(m)) if (v?.isTexture) used.add(v);
      }
    });
  }
  for (const r of used) r.dispose();
}
