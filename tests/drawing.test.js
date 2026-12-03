import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import sharp from 'sharp';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, Texture } from 'three';
import { processDrawing, validateName, registerDrawing, runCli } from '../tools/drawing.mjs';
import { pickDrawing, drawingFor } from '../src/kit/drawings.js';
import { flagDresser } from '../src/kit/drawing-flag.js';
import drawings from '../src/data/drawings.json';

const loadTexture = vi.hoisted(() => vi.fn());
vi.mock('../src/kit/assets.js', () => ({
  assetUrl: (p) => `assets/${p}`,
  loadTexture,
}));

const repo = resolve(fileURLToPath(import.meta.url), '..', '..');
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drawing-test-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** 흰 바탕 w×h에 검은 사각형(가운데 box×box). exif를 붙여 저장 */
async function makeInput(file, { w = 100, h = 100, box = 20, boxH = box, color = { r: 0, g: 0, b: 0 }, exif = true } = {}) {
  let img = sharp({ create: { width: w, height: h, channels: 3, background: '#ffffff' } }).composite([
    {
      input: { create: { width: box, height: boxH, channels: 3, background: color } },
      left: Math.floor((w - box) / 2),
      top: Math.floor((h - boxH) / 2),
    },
  ]);
  if (exif) img = img.withExif({ IFD0: { ImageDescription: 'gps-test' } });
  await img.png().toFile(file);
}
const pixel = async (file, x, y) => {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return [...data.subarray(i, i + info.channels)];
};

// ---- processDrawing ----

test('processDrawing: 흰 배경을 지우고 그림만 남기며 EXIF를 없앤다', async () => {
  const inPath = join(dir, 'in.png');
  const outPath = join(dir, 'out.png');
  await makeInput(inPath);
  expect((await sharp(inPath).metadata()).exif).toBeDefined(); // 입력에는 EXIF가 있다
  const { width, height } = await processDrawing(inPath, outPath);
  expect(Math.abs(width - 20)).toBeLessThanOrEqual(2);
  expect(Math.abs(height - 20)).toBeLessThanOrEqual(2);
  const meta = await sharp(outPath).metadata();
  expect(meta.exif).toBeUndefined();
  expect(meta.hasAlpha).toBe(true);
  expect(meta.width).toBe(width);
  expect((await pixel(outPath, Math.floor(width / 2), Math.floor(height / 2)))[3]).toBe(255);
  for (const [x, y] of [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1], [0, 5], [width - 1, 5], [5, 0], [5, height - 1]]) {
    expect((await pixel(outPath, x, y))[3]).toBe(0);
  }
});

test('processDrawing: threshold-25~threshold 사이 픽셀은 알파가 단계적으로 준다', async () => {
  const inPath = join(dir, 'soft.png');
  const outPath = join(dir, 'soft-out.png');
  // 회색 값 g: 230 이상 -> 알파 0, 205 이하 -> 255, 사이는 선형(217이면 약 133)
  const cases = [{ g: 205 }, { g: 217 }, { g: 230 }];
  const strips = await Promise.all(
    cases.map(({ g }) => sharp({ create: { width: 10, height: 10, channels: 3, background: { r: g, g, b: g } } }).png().toBuffer()),
  );
  await sharp({ create: { width: 40, height: 10, channels: 3, background: '#ffffff' } })
    .composite(strips.map((input, i) => ({ input, left: i * 10, top: 0 })))
    .png()
    .toFile(inPath);
  await processDrawing(inPath, outPath, { maxSize: 4000 });
  const { data, info } = await sharp(outPath).raw().toBuffer({ resolveWithObject: true });
  // 회색 205 칸이 맨 왼쪽(투명 여백 1px 때문에 +1)
  const alphaAt = (x) => data[((5 + 1) * info.width + x + 1) * 4 + 3];
  expect(alphaAt(2)).toBe(255);
  const mid = alphaAt(12);
  expect(mid).toBeGreaterThan(125);
  expect(mid).toBeLessThan(140);
});

test('processDrawing: 긴 변이 maxSize(기본 512)를 넘지 않게 줄인다', async () => {
  const inPath = join(dir, 'big.png');
  const outPath = join(dir, 'big-out.png');
  await makeInput(inPath, { w: 4000, h: 2000, box: 3000, boxH: 1000 });
  const { width, height } = await processDrawing(inPath, outPath);
  expect(Math.max(width, height)).toBeLessThanOrEqual(512);
  expect(Math.abs(width / height - 3)).toBeLessThan(0.1); // 가로세로 비율 3:1 유지
  const small = await processDrawing(inPath, join(dir, 'small.png'), { maxSize: 128 });
  expect(Math.max(small.width, small.height)).toBeLessThanOrEqual(128);
});

test('processDrawing: 이미 작은 그림은 키우지 않는다', async () => {
  const inPath = join(dir, 'tiny.png');
  await makeInput(inPath, { w: 60, h: 60, box: 10 });
  const { width } = await processDrawing(inPath, join(dir, 'tiny-out.png'));
  expect(width).toBeLessThanOrEqual(12);
});

test('processDrawing: 종이만 있고 그림이 없으면 오류', async () => {
  const inPath = join(dir, 'blank.png');
  await sharp({ create: { width: 30, height: 30, channels: 3, background: '#ffffff' } }).png().toFile(inPath);
  await expect(processDrawing(inPath, join(dir, 'blank-out.png'))).rejects.toThrow('그림');
});

// ---- 이름 검사, CLI ----

test('validateName: 영문 소문자·숫자·- 1~30자만', () => {
  for (const ok of ['star', 'my-flag-2', 'a', 'a'.repeat(30)]) expect(validateName(ok)).toBeNull();
  for (const bad of ['', 'Star', 'a b', '별', 'a_b', '../x', 'a'.repeat(31), 'a.png']) expect(validateName(bad)).toEqual(expect.any(String));
});

function fakeRepo() {
  const root = join(dir, 'repo');
  mkdirSync(join(root, 'src', 'data'), { recursive: true });
  mkdirSync(join(root, 'public', 'assets'), { recursive: true });
  writeFileSync(join(root, 'src', 'data', 'drawings.json'), '[]\n');
  return root;
}
const listOf = (root) => JSON.parse(readFileSync(join(root, 'src', 'data', 'drawings.json'), 'utf8'));

test('registerDrawing: 처리한 PNG를 만들고 목록에 한 줄 추가한다', async () => {
  const root = fakeRepo();
  const src = join(dir, 'photo.png');
  await makeInput(src);
  const r = await registerDrawing({ src, name: 'star', use: 'flag', root });
  expect(r.file).toBe('star.png');
  expect(existsSync(join(root, 'public', 'assets', 'drawings', 'star.png'))).toBe(true);
  expect(listOf(root)).toEqual([{ name: 'star', file: 'star.png', use: 'flag' }]);
  expect(readFileSync(join(root, 'src', 'data', 'drawings.json'), 'utf8')).toBe(
    '[\n  {\n    "name": "star",\n    "file": "star.png",\n    "use": "flag"\n  }\n]\n',
  );
});

test('registerDrawing: 같은 이름, 잘못된 이름·용도, public 안의 원본은 거절하고 아무것도 쓰지 않는다', async () => {
  const root = fakeRepo();
  const src = join(dir, 'photo.png');
  await makeInput(src);
  await registerDrawing({ src, name: 'star', use: 'flag', root });
  await expect(registerDrawing({ src, name: 'star', use: 'sticker', root })).rejects.toThrow('이미');
  await expect(registerDrawing({ src, name: 'Bad Name', use: 'flag', root })).rejects.toThrow('이름');
  await expect(registerDrawing({ src, name: 'ok', use: 'poster', root })).rejects.toThrow('용도');
  await expect(registerDrawing({ src: join(dir, 'none.png'), name: 'ok', use: 'flag', root })).rejects.toThrow('원본');
  const inside = join(root, 'public', 'assets', 'raw.png');
  await makeInput(inside);
  await expect(registerDrawing({ src: inside, name: 'ok', use: 'flag', root })).rejects.toThrow('public');
  expect(listOf(root)).toHaveLength(1);
  expect(existsSync(join(root, 'public', 'assets', 'drawings', 'ok.png'))).toBe(false);
});

test('registerDrawing: 처리에 실패하면 목록도 파일도 남지 않는다', async () => {
  const root = fakeRepo();
  const src = join(dir, 'blank.png');
  await sharp({ create: { width: 30, height: 30, channels: 3, background: '#ffffff' } }).png().toFile(src);
  await expect(registerDrawing({ src, name: 'blank', use: 'flag', root })).rejects.toThrow('그림');
  expect(listOf(root)).toEqual([]);
  expect(existsSync(join(root, 'public', 'assets', 'drawings', 'blank.png'))).toBe(false);
});

test('runCli: 인자가 모자라면 사용법과 종료 코드 1', async () => {
  const out = await runCli(['only-one'], fakeRepo());
  expect(out.code).toBe(1);
  expect(out.text).toContain('사용법');
  expect(out.text).toContain(String.raw`E:\Game\그림원본\별.jpg`); // 예시 경로의 역슬래시가 남는다
});

test('runCli: 성공하면 만든 것과 확인 안내를 한국어로 출력한다', async () => {
  const root = fakeRepo();
  const src = join(dir, 'photo.png');
  await makeInput(src);
  const out = await runCli([src, 'star', 'flag'], root);
  expect(out.code).toBe(0);
  expect(out.text).toContain('public/assets/drawings/star.png');
  expect(out.text).toContain('이름');
  expect(out.text).toContain('손글씨');
  expect(out.text).toContain('얼굴');
});

// ---- pickDrawing, drawingFor ----

const LIST = [
  { name: 'a', file: 'a.png', use: 'flag' },
  { name: 'b', file: 'b.png', use: 'sticker' },
  { name: 'c', file: 'c.png', use: 'flag' },
];

test('pickDrawing: 용도가 같은 항목 중 index번째, 없으면 null', () => {
  expect(pickDrawing(LIST, 'flag', 0).name).toBe('a');
  expect(pickDrawing(LIST, 'flag', 1).name).toBe('c');
  expect(pickDrawing(LIST, 'flag', 2)).toBeNull();
  expect(pickDrawing(LIST, 'skin')).toBeNull();
  expect(pickDrawing([], 'flag')).toBeNull();
  expect(pickDrawing(undefined, 'flag')).toBeNull();
  expect(pickDrawing([{ use: 'flag', file: '../x.png' }, { use: 'flag' }, null], 'flag')).toBeNull(); // 이상한 항목은 건너뛴다
});

test('drawingFor: 목록이 비면 null이고 텍스처를 받지 않는다', async () => {
  loadTexture.mockClear();
  expect(await drawingFor('flag', 0, [])).toBeNull();
  expect(await drawingFor('flag')).toBeNull(); // 실제 drawings.json이 비어 있을 때
  expect(loadTexture).not.toHaveBeenCalled();
});

test('drawingFor: 항목이 있으면 주소를 만들어 받고, 받기에 실패하면 던지지 않고 null', async () => {
  const tex = new Texture();
  loadTexture.mockReset().mockResolvedValueOnce(tex);
  expect(await drawingFor('flag', 1, LIST)).toBe(tex);
  expect(loadTexture).toHaveBeenCalledWith('assets/drawings/c.png');
  loadTexture.mockReset().mockRejectedValueOnce(new Error('404'));
  expect(await drawingFor('flag', 0, LIST)).toBeNull();
});

test('drawings.json의 모든 항목은 파일이 실제로 있다', () => {
  expect(Array.isArray(drawings)).toBe(true);
  for (const d of drawings) {
    expect(existsSync(join(repo, 'public', 'assets', 'drawings', d.file))).toBe(true);
    expect(['flag', 'sticker', 'skin']).toContain(d.use);
  }
});

// ---- flagDresser ----

function fakeFlag() {
  const pole = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ name: 'woodDark' }));
  const cloth = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ name: 'heart' }));
  const g = new Group();
  g.add(pole, cloth);
  return { g, pole, cloth };
}

test('flagDresser: 텍스처가 없으면 null(깃발은 그대로)', () => {
  expect(flagDresser(null)).toBeNull();
  expect(flagDresser(undefined)).toBeNull();
});

test('flagDresser: 천을 숨기고 그림 판을 붙인다. 공유 재질·지오메트리는 건드리지 않는다', () => {
  const tex = new Texture();
  tex.image = { width: 400, height: 200 };
  const d = flagDresser(tex);
  const { g, pole, cloth } = fakeFlag();
  const clothMat = cloth.material;
  const clothGeo = cloth.geometry;
  d.dress(g, 2);
  expect(cloth.visible).toBe(false);
  expect(pole.visible).toBe(true);
  expect(cloth.material).toBe(clothMat);
  expect(cloth.geometry).toBe(clothGeo);
  expect(clothMat.map).toBeNull();
  const plate = g.children.find((o) => o.userData.drawing);
  expect(plate.material.map).toBe(tex);
  expect(plate.material.alphaTest).toBeGreaterThan(0);
  expect(plate.material.transparent).toBe(false);
  expect(plate.material.side).toBe(2); // DoubleSide
  // 비율 2:1 유지, 천 상자(0.396×0.336)*k 안에 들어간다
  expect(plate.scale.x / plate.scale.y).toBeCloseTo(2, 5);
  expect(plate.scale.x).toBeLessThanOrEqual(0.396 * 2 + 1e-9);
  expect(plate.scale.y).toBeLessThanOrEqual(0.336 * 2 + 1e-9);
});

test('flagDresser: dispose는 자기 재질·지오메트리만 정리하고 텍스처는 남긴다', () => {
  const tex = new Texture();
  tex.image = { width: 10, height: 10 };
  const onTex = vi.fn();
  tex.addEventListener('dispose', onTex);
  const d = flagDresser(tex);
  d.dress(fakeFlag().g, 1);
  expect(() => d.dispose()).not.toThrow();
  expect(onTex).not.toHaveBeenCalled();
});
