import {
  BoxGeometry,
  BufferAttribute,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  IcosahedronGeometry,
  LatheGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const STYLES = ['classic', 'animal', 'robot'];
export const STYLE_LABEL = { classic: '정통', animal: '동물', robot: '로봇' };
/** 종류별 말 꼭대기 높이(칸 한 변 = 1.0) */
export const PIECE_HEIGHT = { P: 0.55, R: 0.7, N: 0.75, B: 0.8, Q: 0.92, K: 1.0 };

// 팀 색이 말 대부분을 덮는다. shade는 날개·바퀴 같은 보조 부품용
const TEAM = {
  w: { body: 0xf2ead6, shade: 0xd4c6a3, eye: 0x1b2340 },
  b: { body: 0x232a48, shade: 0x3b4673, eye: 0xffffff },
};
const ACCENT = 0xffd23f;
const DARK = 0x1b2340;
const PINK = 0xff8fa3;

const PI = Math.PI;
const UP = new Vector3(0, 1, 0);
const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();
const _c = new Color();

const lathe = (pts, seg = 16) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), seg);
const ball = (r, w = 12, h = 8) => new SphereGeometry(r, w, h);
const gem = (r) => new IcosahedronGeometry(r, 0);
const box = (w, h, d) => new BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 12, open = false) => new CylinderGeometry(rt, rb, h, seg, 1, open);
const cone = (r, h, seg = 8) => new ConeGeometry(r, h, seg);
const sides = [-1, 1];

/** 정통 말의 둥근 받침 단면. 바닥 모서리 점을 두 번 넣어 모서리 음영을 또렷하게 한다 */
const foot = (R) => [[0, 0], [R, 0], [R, 0], [R, 0.045], [R - 0.02, 0.07], [R - 0.06, 0.085], [R - 0.08, 0.105]];

/**
 * 부품을 크기(sc)→회전(rot: [x,y,z] 라디안 또는 Quaternion)→이동(at) 순서로 놓고 색을 칠해 모은다.
 * paint는 색 hex 또는 삼각형 위치(x, z는 중심, y는 위아래 끝의 가운데)를 받아 hex를 돌려주는 함수(띠 무늬용).
 * y를 위아래 끝의 가운데로 잡아야 돌림체 한 칸을 이루는 두 삼각형이 같은 색을 받는다.
 */
function createBuilder(color) {
  const parts = [];
  const t = TEAM[color];

  function add(geo, paint, at = [0, 0, 0], rot = [0, 0, 0], sc = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    const q = rot.isQuaternion ? rot : _q.setFromEuler(_e.set(rot[0], rot[1], rot[2]));
    const s = typeof sc === 'number' ? _s.setScalar(sc) : _s.set(sc[0], sc[1], sc[2]);
    g.applyMatrix4(_m.compose(_p.set(at[0], at[1], at[2]), q, s));

    const pos = g.attributes.position.array;
    const out = new Float32Array(pos.length);
    if (typeof paint !== 'function') _c.setHex(paint);
    for (let i = 0; i < pos.length; i += 9) {
      if (typeof paint === 'function') {
        const y0 = Math.min(pos[i + 1], pos[i + 4], pos[i + 7]);
        const y1 = Math.max(pos[i + 1], pos[i + 4], pos[i + 7]);
        _c.setHex(paint((pos[i] + pos[i + 3] + pos[i + 6]) / 3, (y0 + y1) / 2, (pos[i + 2] + pos[i + 5] + pos[i + 8]) / 3));
      }
      for (let j = 0; j < 9; j += 3) {
        out[i + j] = _c.r;
        out[i + j + 1] = _c.g;
        out[i + j + 2] = _c.b;
      }
    }
    g.setAttribute('color', new BufferAttribute(out, 3));
    parts.push(g);
  }

  /** a에서 b까지 이어지는 원기둥(굵기 ra→rb) */
  function limb(a, b, ra, rb, paint, seg = 8) {
    const A = new Vector3(...a);
    const dir = new Vector3(...b).sub(A);
    const len = dir.length();
    const q = new Quaternion().setFromUnitVectors(UP, dir.normalize());
    add(cyl(rb, ra, len, seg), paint, A.addScaledVector(dir, len / 2).toArray(), q);
  }

  function done() {
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }

  return { t, add, limb, done };
}

/* ---------- 정통(스톤턴 모양) ---------- */

const classic = {
  P({ t, add }) {
    add(lathe([...foot(0.29), [0.165, 0.13], [0.13, 0.17], [0.11, 0.23], [0.105, 0.29],
      [0.165, 0.3], [0.17, 0.32], [0.155, 0.34], [0.08, 0.35], [0, 0.355]], 14), t.body);
    add(ball(0.115), t.body, [0, 0.435, 0]);
  },
  R({ t, add }) {
    add(lathe([...foot(0.34), [0.25, 0.13], [0.215, 0.17], [0.2, 0.22], [0.19, 0.44], [0.215, 0.47],
      [0.255, 0.5], [0.255, 0.5], [0.255, 0.61], [0.255, 0.61], [0.185, 0.61], [0.185, 0.61],
      [0.185, 0.575], [0, 0.575]]), t.body);
    for (let i = 0; i < 6; i++) {
      const a = (i + 0.5) * PI / 3;
      add(box(0.11, 0.09, 0.07), t.body, [Math.sin(a) * 0.22, 0.655, Math.cos(a) * 0.22], [0, a, 0]);
    }
  },
  N({ t, add }) {
    add(lathe([...foot(0.34), [0.24, 0.13], [0.23, 0.16], [0.23, 0.16], [0, 0.165]]), t.body);
    add(cyl(0.1, 0.15, 0.42), t.body, [0, 0.34, -0.03], [0.18, 0, 0], [0.95, 1, 1]);
    add(box(0.17, 0.17, 0.34), t.body, [0, 0.58, 0.06], [0.55, 0, 0]);
    add(cyl(0.075, 0.075, 0.15), t.body, [0, 0.475, 0.2], [0, 0, PI / 2]);
    for (const s of sides) {
      add(cone(0.042, 0.13, 6), t.body, [s * 0.05, 0.7, -0.06], [-0.3, 0, -s * 0.18]);
      add(ball(0.028, 6, 4), t.eye, [s * 0.087, 0.6, 0.07]);
    }
    for (let i = 0; i < 3; i++) add(box(0.06, 0.08, 0.08), t.body, [0, 0.6 - i * 0.12, -0.12 - i * 0.025], [PI / 4, 0, 0]);
  },
  B({ t, add }) {
    add(lathe([...foot(0.32), [0.17, 0.14], [0.125, 0.22], [0.095, 0.34], [0.09, 0.41],
      [0.15, 0.425], [0.16, 0.445], [0.145, 0.465], [0.085, 0.475],
      [0.105, 0.5], [0.14, 0.55], [0.152, 0.6], [0.14, 0.65], [0.11, 0.7], [0.065, 0.74], [0.025, 0.762], [0, 0.765]]), t.body);
    add(ball(0.037, 8, 6), t.body, [0, 0.768, 0]);
    // 주교관의 비스듬한 홈: 모자 겉면 기울기를 따라 뒤로 눕힌다
    add(box(0.15, 0.028, 0.04), ACCENT, [0, 0.625, 0.135], [-0.4, 0, 0.6]);
  },
  Q({ t, add }) {
    const band = (x, y) => (y > 0.77 && y < 0.81 ? ACCENT : t.body);
    add(lathe([...foot(0.35), [0.2, 0.15], [0.15, 0.23], [0.115, 0.36], [0.1, 0.5], [0.095, 0.57],
      [0.155, 0.585], [0.165, 0.605], [0.15, 0.625], [0.09, 0.635],
      [0.1, 0.66], [0.14, 0.72], [0.17, 0.78], [0.175, 0.8], [0.15, 0.81], [0.11, 0.815],
      [0.08, 0.84], [0.04, 0.858], [0, 0.862]], 14), band);
    for (let i = 0; i < 8; i++) {
      const a = i * PI / 4;
      add(gem(0.036), t.body, [Math.sin(a) * 0.15, 0.835, Math.cos(a) * 0.15]);
    }
    add(ball(0.05, 8, 6), t.body, [0, 0.87, 0]);
  },
  K({ t, add }) {
    const band = (x, y) => (y > 0.82 && y < 0.86 ? ACCENT : t.body);
    add(lathe([...foot(0.36), [0.21, 0.15], [0.16, 0.24], [0.12, 0.4], [0.105, 0.56], [0.1, 0.64],
      [0.16, 0.655], [0.17, 0.675], [0.155, 0.695], [0.095, 0.705],
      [0.105, 0.73], [0.145, 0.79], [0.165, 0.83], [0.165, 0.83], [0.165, 0.86], [0.165, 0.86],
      [0.12, 0.865], [0.08, 0.885], [0.035, 0.9], [0, 0.903]], 14), band);
    add(box(0.055, 0.14, 0.055), ACCENT, [0, 0.93, 0]);
    add(box(0.15, 0.05, 0.055), ACCENT, [0, 0.95, 0]);
  },
};

/* ---------- 동물 ---------- */

/** 팀 색 받침 원판(위 면 y = 0.06) */
const disc = ({ t, add }) => add(cyl(0.33, 0.34, 0.06, 16), t.body, [0, 0.03, 0]);

/** 노란 왕관: 둘레 띠 + 뾰족 5개. y는 띠 바닥 */
function crown({ add }, y, r, bandH, spikeH) {
  add(cyl(r, r * 0.88, bandH, 12), ACCENT, [0, y + bandH / 2, 0]);
  for (let i = 0; i < 5; i++) {
    const a = i * 2 * PI / 5;
    add(cone(r * 0.32, spikeH, 6), ACCENT, [Math.sin(a) * r * 0.75, y + bandH + spikeH / 2 - 0.005, Math.cos(a) * r * 0.75]);
  }
}

const animal = {
  // 병아리
  P(k) {
    const { t, add } = k;
    disc(k);
    add(ball(0.16, 12, 8), t.body, [0, 0.215, 0], [0, 0, 0], [1, 0.95, 1]);
    add(ball(0.12, 12, 8), t.body, [0, 0.405, 0.02]);
    add(cone(0.028, 0.07, 6), t.body, [0, 0.525, -0.01], [-0.3, 0, 0]);
    add(cone(0.038, 0.075, 8), ACCENT, [0, 0.39, 0.17], [PI / 2, 0, 0]);
    for (const s of sides) {
      add(ball(0.024, 6, 4), t.eye, [s * 0.052, 0.435, 0.12]);
      add(ball(0.08, 8, 5), t.shade, [s * 0.15, 0.235, -0.01], [0, 0, s * 0.3], [0.4, 0.85, 1]);
      add(box(0.06, 0.025, 0.08), ACCENT, [s * 0.065, 0.072, 0.13]);
    }
  },
  // 조랑말 머리와 목
  N(k) {
    const { t, add, limb } = k;
    disc(k);
    add(ball(0.17, 10, 6), t.body, [0, 0.17, -0.02], [0, 0, 0], [0.85, 0.75, 1]);
    limb([0, 0.18, -0.04], [0, 0.56, 0.0], 0.13, 0.1, t.body, 12);
    add(ball(0.13, 12, 8), t.body, [0, 0.58, 0.06], [0.45, 0, 0], [0.85, 0.85, 1.25]);
    add(ball(0.095, 10, 6), t.body, [0, 0.5, 0.18], [0, 0, 0], [0.9, 0.8, 1]);
    for (const s of sides) {
      add(cone(0.04, 0.11, 8), t.body, [s * 0.055, 0.715, -0.01], [-0.15, 0, -s * 0.2]);
      add(ball(0.026, 6, 4), t.eye, [s * 0.083, 0.615, 0.11]);
      add(gem(0.015), DARK, [s * 0.035, 0.5, 0.272]);
    }
    for (let i = 0; i < 4; i++) add(ball(0.055, 6, 4), ACCENT, [0, 0.66 - i * 0.11, -0.07 - i * 0.03]);
    add(ball(0.045, 6, 4), ACCENT, [0, 0.69, 0.06]);
  },
  // 부엉이
  B(k) {
    const { t, add } = k;
    disc(k);
    add(ball(0.18, 12, 8), t.body, [0, 0.3, -0.01], [0, 0, 0], [1, 1.35, 0.95]);
    add(ball(0.155, 12, 8), t.body, [0, 0.6, 0], [0, 0, 0], [1.05, 0.9, 1]);
    add(cone(0.03, 0.07, 6), ACCENT, [0, 0.555, 0.155], [PI - 0.5, 0, 0]);
    for (const s of sides) {
      add(cone(0.045, 0.12, 6), t.body, [s * 0.085, 0.74, -0.01], [0, 0, -s * 0.35]);
      add(cyl(0.056, 0.056, 0.02, 12), ACCENT, [s * 0.062, 0.615, 0.138], [PI / 2, 0, 0]);
      add(cyl(0.028, 0.028, 0.02, 8), DARK, [s * 0.062, 0.615, 0.15], [PI / 2, 0, 0]);
      add(ball(0.15, 10, 6), t.shade, [s * 0.165, 0.32, -0.02], [0, 0, s * 0.12], [0.3, 1, 0.8]);
      add(box(0.06, 0.025, 0.07), ACCENT, [s * 0.06, 0.07, 0.15]);
    }
  },
  // 코끼리 + 등 위 작은 성
  R(k) {
    const { t, add, limb } = k;
    disc(k);
    add(ball(0.2, 12, 8), t.body, [0, 0.3, -0.04], [0, 0, 0], [1, 0.8, 1.2]);
    for (const s of sides) {
      for (const z of [0.09, -0.15]) add(cyl(0.065, 0.065, 0.16, 10), t.body, [s * 0.11, 0.14, z]);
      add(ball(0.13, 10, 6), t.shade, [s * 0.15, 0.4, 0.1], [0, s * 0.45, 0], [0.25, 1, 0.9]);
      add(ball(0.022, 6, 4), t.eye, [s * 0.065, 0.42, 0.285]);
    }
    add(ball(0.14, 12, 8), t.body, [0, 0.38, 0.17]);
    limb([0, 0.33, 0.27], [0, 0.11, 0.31], 0.048, 0.032, t.body, 8);
    add(box(0.26, 0.16, 0.24), t.body, [0, 0.5, -0.07]);
    add(box(0.275, 0.035, 0.255), ACCENT, [0, 0.565, -0.07]);
    for (const x of sides) {
      for (const z of sides) add(box(0.07, 0.1, 0.07), t.body, [x * 0.1, 0.63, -0.07 + z * 0.09]);
    }
  },
  // 여우 + 작은 왕관
  Q(k) {
    const { t, add } = k;
    disc(k);
    add(ball(0.16, 12, 8), t.body, [0, 0.29, -0.02], [0, 0, 0], [1, 1.45, 0.95]);
    add(ball(0.1, 10, 6), t.body, [0, 0.25, -0.22], [-0.6, 0, 0], [0.8, 1.6, 0.8]);
    add(ball(0.055, 8, 5), t.shade, [0, 0.38, -0.3]);
    add(ball(0.14, 12, 8), t.body, [0, 0.64, 0.02]);
    add(cone(0.07, 0.14, 10), t.body, [0, 0.6, 0.18], [PI / 2, 0, 0]);
    add(ball(0.02, 6, 4), DARK, [0, 0.6, 0.25]);
    for (const s of sides) {
      add(cone(0.055, 0.14, 8), t.body, [s * 0.085, 0.79, -0.01], [0, 0, -s * 0.28]);
      add(ball(0.024, 6, 4), t.eye, [s * 0.058, 0.67, 0.13]);
    }
    crown(k, 0.77, 0.075, 0.05, 0.1);
  },
  // 사자 + 노란 갈기 + 왕관. 갈기는 머리 뒤 납작한 공이라 앞에서는 얼굴 둘레 고리로 보인다
  K(k) {
    const { t, add } = k;
    disc(k);
    add(ball(0.17, 12, 8), t.body, [0, 0.3, -0.03], [0, 0, 0], [1, 1.35, 0.95]);
    add(ball(0.2, 12, 8), ACCENT, [0, 0.67, -0.04], [0, 0, 0], [1, 1, 0.7]);
    add(ball(0.14, 12, 8), t.body, [0, 0.67, 0.05]);
    for (const s of sides) {
      add(ball(0.045, 8, 5), t.body, [s * 0.1, 0.79, 0.05]);
      add(ball(0.05, 8, 5), t.shade, [s * 0.035, 0.61, 0.16]);
      add(ball(0.024, 6, 4), t.eye, [s * 0.055, 0.7, 0.17]);
    }
    add(ball(0.025, 6, 4), PINK, [0, 0.645, 0.2]);
    crown(k, 0.8, 0.09, 0.07, 0.13);
  },
};

/* ---------- 로봇 ---------- */

/** 팔각 받침(위 면 y = 0.06), 납작한 면이 앞을 본다 */
const plate = ({ t, add }) => add(cyl(0.33, 0.35, 0.06, 8), t.body, [0, 0.03, 0], [0, PI / 8, 0]);

const robot = {
  // 작은 상자 로봇
  P(k) {
    const { t, add } = k;
    plate(k);
    add(box(0.24, 0.04, 0.2), t.shade, [0, 0.08, 0]);
    add(box(0.2, 0.15, 0.17), t.body, [0, 0.175, 0]);
    add(box(0.28, 0.22, 0.24), t.body, [0, 0.35, 0]);
    add(box(0.22, 0.07, 0.02), ACCENT, [0, 0.365, 0.125]);
    add(cyl(0.012, 0.012, 0.06, 6), t.shade, [0, 0.49, 0]);
    add(ball(0.032, 8, 6), ACCENT, [0, 0.523, 0]);
    for (const s of sides) add(box(0.05, 0.1, 0.07), t.shade, [s * 0.125, 0.18, 0]);
  },
  // 탱크 바퀴 위 성탑
  R(k) {
    const { t, add } = k;
    plate(k);
    for (const s of sides) add(box(0.1, 0.14, 0.48), t.shade, [s * 0.19, 0.13, 0]);
    add(box(0.3, 0.12, 0.42), t.body, [0, 0.18, 0]);
    add(box(0.3, 0.36, 0.3), t.body, [0, 0.42, -0.02]);
    add(box(0.22, 0.06, 0.02), ACCENT, [0, 0.5, 0.135]);
    add(cyl(0.035, 0.04, 0.15, 10), t.shade, [0, 0.35, 0.2], [PI / 2, 0, 0]);
    for (const x of sides) {
      for (const z of sides) add(box(0.08, 0.1, 0.08), t.body, [x * 0.11, 0.65, -0.02 + z * 0.11]);
    }
  },
  // 각진 로봇 말 머리
  N(k) {
    const { t, add } = k;
    plate(k);
    add(box(0.24, 0.06, 0.26), t.shade, [0, 0.09, 0]);
    add(box(0.17, 0.42, 0.22), t.body, [0, 0.3, -0.04], [0.18, 0, 0]);
    add(box(0.17, 0.16, 0.36), t.body, [0, 0.58, 0.07], [0.5, 0, 0]);
    add(box(0.15, 0.12, 0.12), t.body, [0, 0.48, 0.21], [0.5, 0, 0]);
    for (const s of sides) {
      add(cone(0.045, 0.11, 4), t.body, [s * 0.05, 0.72, -0.05], [-0.2, PI / 4, 0]);
      add(box(0.02, 0.035, 0.07), ACCENT, [s * 0.087, 0.6, 0.08], [0.5, 0, 0]);
    }
    for (let i = 0; i < 4; i++) add(box(0.03, 0.08, 0.07), ACCENT, [0, 0.62 - i * 0.1, -0.12 - i * 0.025], [0.18, 0, 0]);
  },
  // 뾰족 원뿔 머리
  B(k) {
    const { t, add } = k;
    plate(k);
    add(cyl(0.12, 0.16, 0.1, 8), t.shade, [0, 0.11, 0], [0, PI / 8, 0]);
    add(cyl(0.15, 0.13, 0.3, 8), t.body, [0, 0.31, 0], [0, PI / 8, 0]);
    add(cyl(0.06, 0.06, 0.05, 8), t.shade, [0, 0.48, 0]);
    add(cone(0.15, 0.3, 8), t.body, [0, 0.65, 0], [0, PI / 8, 0]);
    // 원뿔 겉면보다 조금 크게 두른 노란 눈 띠(원뿔 반지름: y 0.5375에서 0.131, 0.5825에서 0.109)
    add(cyl(0.116, 0.139, 0.045, 8, true), ACCENT, [0, 0.56, 0], [0, PI / 8, 0]);
    add(ball(0.028, 8, 6), ACCENT, [0, 0.785, 0]);
    for (const s of sides) add(cyl(0.035, 0.035, 0.2, 8), t.shade, [s * 0.185, 0.32, 0], [0, 0, s * 0.15]);
  },
  // 치마형 몸 + 노란 왕관
  Q(k) {
    const { t, add } = k;
    plate(k);
    add(cyl(0.11, 0.2, 0.34, 8), t.body, [0, 0.23, 0], [0, PI / 8, 0]);
    add(cyl(0.14, 0.11, 0.16, 8), t.body, [0, 0.48, 0], [0, PI / 8, 0]);
    add(cyl(0.05, 0.05, 0.04, 8), t.shade, [0, 0.575, 0]);
    add(cyl(0.11, 0.11, 0.17, 12), t.body, [0, 0.675, 0]);
    add(box(0.16, 0.05, 0.03), ACCENT, [0, 0.68, 0.1]);
    for (const s of sides) {
      add(ball(0.045, 8, 6), t.shade, [s * 0.16, 0.52, 0]);
      add(cyl(0.03, 0.03, 0.18, 8), t.shade, [s * 0.175, 0.42, 0], [0, 0, s * 0.12]);
    }
    crown(k, 0.76, 0.1, 0.045, 0.11);
  },
  // 넓은 어깨 + 노란 십자 안테나
  K(k) {
    const { t, add } = k;
    plate(k);
    for (const s of sides) {
      add(box(0.1, 0.16, 0.13), t.shade, [s * 0.075, 0.14, 0]);
      add(box(0.08, 0.22, 0.1), t.shade, [s * 0.2, 0.38, 0]);
    }
    add(box(0.32, 0.3, 0.24), t.body, [0, 0.36, 0]);
    add(box(0.09, 0.09, 0.02), ACCENT, [0, 0.4, 0.125]);
    add(box(0.24, 0.18, 0.21), t.body, [0, 0.61, 0]);
    add(box(0.19, 0.05, 0.02), ACCENT, [0, 0.62, 0.11]);
    add(cyl(0.02, 0.02, 0.06, 6), t.shade, [0, 0.725, 0]);
    add(box(0.05, 0.25, 0.05), ACCENT, [0, 0.875, 0]);
    add(box(0.16, 0.05, 0.05), ACCENT, [0, 0.905, 0]);
  },
};

const BUILD = { classic, animal, robot };
const cache = new Map();

/** (모양, 종류, 팀)마다 합친 BufferGeometry 하나. 같은 인자는 같은 객체를 돌려준다 */
export function pieceGeometry(style, type, color) {
  const key = `${style}:${type}:${color}`;
  let geo = cache.get(key);
  if (geo) return geo;
  const make = Object.hasOwn(BUILD, style) && Object.hasOwn(BUILD[style], type) ? BUILD[style][type] : null;
  if (!make || !Object.hasOwn(TEAM, color)) throw new Error(`알 수 없는 말: ${key}`);
  const k = createBuilder(color);
  make(k);
  geo = k.done();
  cache.set(key, geo);
  return geo;
}

/** 만들어 둔 말 geometry를 모두 해제한다(게임을 나갈 때) */
export function disposePieceGeometries() {
  for (const geo of cache.values()) geo.dispose();
  cache.clear();
}
