import { DoubleSide, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';

// flag.glb(모델 단위, 높이 0.9). 깃대는 x=0.5, z=-0.5이고 천은 y 0.59~0.87, z -0.53~-0.856
// 천의 UV는 한 칸 안에 들어가지 않아 그림을 바로 씌울 수 없으므로, 천을 숨기고 그 자리에 그림 판을 붙인다
const CLOTH_W = 0.396; // 천(0.33)보다 조금 크게. 깃대 꼭대기(0.9)를 넘지 않는다
const CLOTH_H = 0.336;
const CLOTH_Y = 0.73;
const CLOTH_Z = -0.193; // 깃대 기준(깃대가 원점에 오게 옮긴 뒤)

/**
 * 그림 텍스처를 깃발에 씌우는 도구. 텍스처가 없으면 null을 돌려주니 `dresser?.dress(...)`로 쓴다.
 * 재질과 지오메트리는 하나를 여러 깃발이 나눠 쓴다. 텍스처는 공유라 dispose하지 않는다.
 */
export function flagDresser(texture) {
  if (!texture) return null;
  const img = texture.image;
  const aspect = img?.width && img?.height ? img.width / img.height : 1;
  const geo = new PlaneGeometry(1, 1);
  const mat = new MeshStandardMaterial({ map: texture, side: DoubleSide, alphaTest: 0.5, transparent: false, roughness: 0.8 });
  // 천 상자 안에 비율을 지켜 넣는다
  const w = Math.min(CLOTH_W, CLOTH_H * aspect);
  const h = w / aspect;
  return {
    /** flag: 깃대가 원점인 Group. k: 모델 단위 → m 배율 */
    dress(flag, k) {
      flag.traverse((o) => {
        if (o.isMesh && o.material?.name === 'heart') o.visible = false; // 복제본의 표시만 끈다. 공유 재질은 그대로
      });
      const plate = new Mesh(geo, mat);
      plate.userData.drawing = true;
      plate.scale.set(w * k, h * k, 1);
      plate.rotation.y = Math.PI / 2; // 가로가 깃발이 날리는 방향(z)
      plate.position.set(0, CLOTH_Y * k, CLOTH_Z * k);
      plate.castShadow = true;
      flag.add(plate);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
