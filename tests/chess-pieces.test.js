import { test, expect, afterAll } from 'vitest';
import { BufferGeometry, Color } from 'three';
import { STYLES, STYLE_LABEL, PIECE_HEIGHT, pieceGeometry, disposePieceGeometries } from '../src/games/chess/pieces.js';

const TYPES = ['P', 'N', 'B', 'R', 'Q', 'K'];
const TARGET = { P: 0.55, R: 0.7, N: 0.75, B: 0.8, Q: 0.92, K: 1.0 };
const ARMY = { P: 8, R: 2, N: 2, B: 2, Q: 1, K: 1 };
const ALL = STYLES.flatMap((s) => TYPES.flatMap((t) => ['w', 'b'].map((c) => [s, t, c])));
const BODY = { w: new Color().setHex(0xf2ead6), b: new Color().setHex(0x232a48) };

const tris = (g) => g.attributes.position.count / 3;

/** 삼각형마다 넓이와 면 법선(넓이 0이면 null) */
function faces(g) {
  const p = g.attributes.position.array;
  const out = [];
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2];
    const bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
    const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const len = Math.hypot(...n);
    out.push({ i, area: len / 2, n: len > 1e-9 ? n : null });
  }
  return out;
}

/** 넓이로 가중한 평균 밝기(선형 색) */
function luminance(g) {
  const c = g.attributes.color.array;
  let sum = 0;
  let total = 0;
  for (const { i, area } of faces(g)) {
    let l = 0;
    for (let k = 0; k < 9; k += 3) l += (0.2126 * c[i + k] + 0.7152 * c[i + k + 1] + 0.0722 * c[i + k + 2]) / 3;
    sum += area * l;
    total += area;
  }
  return sum / total;
}

/** 넓이가 가장 큰 색 */
function mainColor(g) {
  const c = g.attributes.color.array;
  const areas = new Map();
  for (const { i, area } of faces(g)) {
    const key = [c[i], c[i + 1], c[i + 2]].map((v) => v.toFixed(4)).join(',');
    areas.set(key, (areas.get(key) ?? 0) + area);
  }
  return [...areas].sort((a, b) => b[1] - a[1])[0][0];
}
const key = (col) => [col.r, col.g, col.b].map((v) => v.toFixed(4)).join(',');

afterAll(() => disposePieceGeometries());

test('모양 3가지와 한글 이름', () => {
  expect(STYLES).toEqual(['classic', 'animal', 'robot']);
  expect(STYLE_LABEL).toEqual({ classic: '정통', animal: '동물', robot: '로봇' });
  expect(PIECE_HEIGHT).toEqual(TARGET);
});

test.each(ALL)('%s %s %s: position·normal·color 수가 같고 삼각형 1200개 이하', (style, type, color) => {
  const g = pieceGeometry(style, type, color);
  expect(g).toBeInstanceOf(BufferGeometry);
  const { position, normal, color: col } = g.attributes;
  expect(position).toBeDefined();
  expect(normal).toBeDefined();
  expect(col).toBeDefined();
  expect(col.itemSize).toBe(3);
  expect(normal.count).toBe(position.count);
  expect(col.count).toBe(position.count);
  expect(position.count % 3).toBe(0);
  expect(tris(g)).toBeLessThanOrEqual(1200);
  expect(position.array.every(Number.isFinite)).toBe(true);
  expect(col.array.every((v) => v >= 0 && v <= 1)).toBe(true);
});

test.each(ALL)('%s %s %s: 바닥 y = 0, 칸 안에 들어가고 높이가 목표 ±0.1', (style, type, color) => {
  const g = pieceGeometry(style, type, color);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  expect(Math.abs(min.y)).toBeLessThanOrEqual(0.01);
  for (const v of [min.x, max.x, min.z, max.z]) expect(Math.abs(v)).toBeLessThanOrEqual(0.42);
  expect(Math.abs(max.y - TARGET[type])).toBeLessThanOrEqual(0.1);
});

// 앞면만 그리므로 면이 뒤집힌 부품은 화면에서 사라진다
test.each(ALL)('%s %s %s: 모든 면의 감김 방향이 법선과 같은 쪽', (style, type, color) => {
  const g = pieceGeometry(style, type, color);
  const n = g.attributes.normal.array;
  const flipped = faces(g).filter(({ i, n: f }) => {
    if (!f) return false;
    const vn = [0, 1, 2].map((a) => n[i + a] + n[i + 3 + a] + n[i + 6 + a]);
    return f[0] * vn[0] + f[1] * vn[1] + f[2] * vn[2] <= 0;
  });
  expect(flipped).toHaveLength(0);
});

test.each(STYLES)('%s: 킹이 가장 높고 폰이 가장 낮다', (style) => {
  const h = Object.fromEntries(TYPES.map((t) => [t, pieceGeometry(style, t, 'w').boundingBox.max.y]));
  for (const t of TYPES) {
    if (t !== 'K') expect(h.K).toBeGreaterThan(h[t]);
    if (t !== 'P') expect(h.P).toBeLessThan(h[t]);
  }
});

test.each(STYLES)('%s: 흰 팀과 검은 팀이 색으로 확실히 구분되고, 팀 몸 색이 가장 넓다', (style) => {
  for (const t of TYPES) {
    const w = pieceGeometry(style, t, 'w');
    const b = pieceGeometry(style, t, 'b');
    expect(luminance(w) - luminance(b)).toBeGreaterThan(0.4);
    expect(mainColor(w)).toBe(key(BODY.w));
    expect(mainColor(b)).toBe(key(BODY.b));
  }
});

test.each(STYLES)('%s: 시작 배치 32개 삼각형 합이 40,000개 이하', (style) => {
  let total = 0;
  for (const t of TYPES) {
    for (const c of ['w', 'b']) total += tris(pieceGeometry(style, t, c)) * ARMY[t];
  }
  expect(total).toBeLessThanOrEqual(40000);
});

test('같은 인자는 같은 객체, disposePieceGeometries 뒤에는 새로 만든다', () => {
  const a = pieceGeometry('robot', 'Q', 'b');
  expect(pieceGeometry('robot', 'Q', 'b')).toBe(a);
  expect(pieceGeometry('robot', 'Q', 'w')).not.toBe(a);
  let disposed = 0;
  a.addEventListener('dispose', () => disposed++);
  disposePieceGeometries();
  expect(disposed).toBe(1);
  const b = pieceGeometry('robot', 'Q', 'b');
  expect(b).not.toBe(a);
  expect(pieceGeometry('robot', 'Q', 'b')).toBe(b);
});

test('모르는 모양·종류·팀은 오류', () => {
  expect(() => pieceGeometry('lego', 'P', 'w')).toThrow();
  expect(() => pieceGeometry('classic', 'X', 'w')).toThrow();
  expect(() => pieceGeometry('classic', 'P', 'red')).toThrow();
});
