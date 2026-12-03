import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const USES = ['flag', 'sticker', 'skin'];
const NAME_RE = /^[a-z0-9-]{1,30}$/;
const FADE = 25; // threshold-FADE ~ threshold 구간은 알파를 단계적으로

export const USAGE = [
  '사용법: npm run drawing -- <원본경로> <이름> <flag|sticker|skin>',
  String.raw`예: npm run drawing -- E:\Game\그림원본\별.jpg star flag`,
  '이름은 영문 소문자·숫자·-만 1~30자. flag=깃발, sticker=스티커, skin=캐릭터 무늬',
].join('\n');

/**
 * 종이 사진 → 배경이 투명한 PNG. 사진 방향 보정, 흰 종이 지우기, 그림 부분만 자르기, 축소 순서.
 * 메타데이터(EXIF, GPS)는 붙이지 않으므로 결과에 남지 않는다.
 */
export async function processDrawing(input, output, { threshold = 230, maxSize = 512 } = {}) {
  const { data, info } = await sharp(input).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lightest = Math.min(data[i], data[i + 1], data[i + 2]);
      if (lightest >= threshold) data[i + 3] = 0;
      else if (lightest > threshold - FADE) data[i + 3] = Math.min(data[i + 3], Math.round((255 * (threshold - lightest)) / FADE));
      if (data[i + 3] > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) throw new Error('그림이 보이지 않아요. 종이 전체가 흰색으로 지워졌어요');
  // 줄인 다음 가장자리에 투명 한 줄을 붙인다(텍스처 보간 때 옆 색이 번지지 않게). 그래서 긴 변은 maxSize 이하
  const shrunk = await sharp(data, { raw: { width, height, channels: 4 } })
    .extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
    .resize({ width: maxSize - 2, height: maxSize - 2, fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer();
  const { data: out, info: outInfo } = await sharp(shrunk)
    .extend({ top: 1, bottom: 1, left: 1, right: 1, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer({ resolveWithObject: true });
  writeFileSync(output, out);
  return { width: outInfo.width, height: outInfo.height };
}

/** 문제 없으면 null, 있으면 한국어 안내 */
export function validateName(name) {
  return typeof name === 'string' && NAME_RE.test(name) ? null : '이름은 영문 소문자·숫자·-만 1~30자로 써 주세요';
}

const inside = (parent, child) => {
  const rel = relative(resolve(parent), resolve(child));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

/** 원본을 처리해 public/assets/drawings/<이름>.png 로 저장하고 src/data/drawings.json에 한 줄 추가 */
export async function registerDrawing({ src, name, use, root = ROOT }) {
  const bad = validateName(name);
  if (bad) throw new Error(bad);
  if (!USES.includes(use)) throw new Error(`용도는 ${USES.join(', ')} 중 하나예요`);
  if (!src || !existsSync(src)) throw new Error(`원본 파일이 없어요: ${src}`);
  if (inside(join(root, 'public'), src)) throw new Error('원본은 저장소의 public 폴더 안에 두면 안 돼요. 그림원본 폴더에 두세요');
  const listPath = join(root, 'src', 'data', 'drawings.json');
  const list = existsSync(listPath) ? JSON.parse(readFileSync(listPath, 'utf8')) : [];
  if (list.some((d) => d.name === name)) throw new Error(`이미 있는 이름이에요: ${name}`);
  const file = `${name}.png`;
  const dir = join(root, 'public', 'assets', 'drawings');
  const outPath = join(dir, file);
  if (existsSync(outPath)) throw new Error(`이미 있는 파일이에요: ${file}`);
  mkdirSync(dir, { recursive: true });
  try {
    const size = await processDrawing(src, outPath);
    list.push({ name, file, use });
    writeFileSync(listPath, `${JSON.stringify(list, null, 2)}\n`);
    return { file, ...size };
  } catch (e) {
    rmSync(outPath, { force: true });
    throw e;
  }
}

/** 명령줄 처리. 출력할 글과 종료 코드를 돌려준다 */
export async function runCli(argv, root = ROOT) {
  const [src, name, use, ...extra] = argv;
  if (!src || !name || !use || extra.length) return { code: 1, text: USAGE };
  try {
    const r = await registerDrawing({ src: resolve(src), name, use, root });
    return {
      code: 0,
      text: [
        `그림을 만들었어요: public/assets/drawings/${r.file} (${r.width}x${r.height}px, 용도 ${use})`,
        '목록에도 넣었어요: src/data/drawings.json',
        '쓰기 전에 그림을 직접 열어서 이름, 손글씨, 얼굴이 들어 있지 않은지 확인하세요. 있으면 쓰지 말고 삼촌에게 알려 주세요.',
      ].join('\n'),
    };
  } catch (e) {
    return { code: 1, text: `못 만들었어요: ${e.message}` };
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, text } = await runCli(process.argv.slice(2));
  (code ? console.error : console.log)(text);
  process.exitCode = code;
}
