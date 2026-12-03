import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP_EXT = new Set(['.png', '.jpg', '.glb', '.gltf', '.bin', '.ogg', '.mp3', '.wasm', '.woff2', '.ttf', '.woff', '.jpeg', '.webp', '.gif', '.ico', '.wav', '.mp4']);
// 기계가 만든 파일은 base64 해시 때문에 우연히 걸리므로 내용 검사에서 뺀다
const SKIP_CONTENT_PATHS = new Set(['package-lock.json']);
// 사진·영상·녹음(아이 얼굴, 목소리, 촬영 위치)은 저장소에 올리지 않는다
const MEDIA_EXT = new Set(['.jpg', '.jpeg', '.heic', '.heif', '.webp', '.gif', '.mp4', '.mov', '.m4a', '.3gp', '.wav', '.mp3', '.aac', '.amr']);
// PNG는 아이콘, 모델 텍스처, 처리한 아이 그림 자리에만 둔다
const PNG_DIRS = ['public/icons/', 'public/assets/models/', 'public/assets/drawings/'];
// 글·촬영 정보가 들어가는 PNG 조각
const PNG_META = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt']);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function loadBlocklist(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line && !line.startsWith('#'));
}

export function isSkippedContentPath(path) {
  return SKIP_CONTENT_PATHS.has(path);
}

export const isMediaPath = (path) => MEDIA_EXT.has(extname(path).toLowerCase());

/** PNG 조각을 훑는다. 메타데이터 조각이 있으면 'meta', PNG가 아니거나 IEND 전에 끝나면 'bad', 깨끗하면 null */
export function pngMetadata(bytes) {
  const buf = Buffer.from(bytes);
  if (buf.length < 8 || PNG_SIGNATURE.some((b, i) => buf[i] !== b)) return 'bad';
  for (let at = 8; at + 8 <= buf.length; at += 12 + buf.readUInt32BE(at)) {
    const type = buf.toString('latin1', at + 4, at + 8);
    if (PNG_META.has(type)) return 'meta';
    if (type === 'IEND') return null;
  }
  return 'bad';
}

/**
 * 올리면 안 되는 파일이면 안내 문구, 아니면 null. 사진·영상·녹음은 이름만 보고 막는다.
 * PNG는 정해진 폴더에만 두고, 메타데이터 조각이 없어야 한다. bytes()는 그 폴더의 PNG일 때만 부른다.
 */
export function fileProblem(path, bytes) {
  if (isMediaPath(path)) return `사진·영상·녹음 파일은 올릴 수 없어요: ${path}`;
  if (extname(path).toLowerCase() !== '.png') return null;
  if (!PNG_DIRS.some((dir) => path.startsWith(dir))) {
    return `PNG는 public/icons, public/assets/models, public/assets/drawings 안에만 둘 수 있어요: ${path}`;
  }
  const meta = pngMetadata(bytes());
  if (meta === 'meta') return `PNG에 메타데이터가 있어요: ${path}`;
  if (meta === 'bad') return `PNG 파일이 아니거나 깨졌어요: ${path}`;
  return null;
}

const ASCII_WORD = /^[a-z0-9._\- ]+$/;
const isLower = (c) => /^[a-z]$/.test(c);
const isUpper = (c) => /^[A-Z]$/.test(c);
const isAsciiLetter = (c) => /^[A-Za-z]$/.test(c);
const isAsciiDigit = (c) => /^[0-9]$/.test(c);

// 소문자로 바꾸되 글자 수(인덱스)는 그대로 둔다
function lowerSame(s) {
  return [...s]
    .map((c) => {
      const l = c.toLowerCase();
      return l.length === c.length ? l : c;
    })
    .join('');
}

// 금지어의 첫 글자가 영문·숫자일 때만 앞 글자를 본다
function startsAtBoundary(orig, at, first) {
  if (!/^[a-z0-9]$/.test(first) || at === 0) return true;
  const before = orig[at - 1];
  if (isLower(before) && isUpper(orig[at])) return true; // camelCase: blipZork
  if (isAsciiLetter(before)) return false;
  if (isAsciiDigit(before)) return !isAsciiDigit(first); // 영문 앞의 숫자는 경계
  return true;
}

// 금지어의 끝 글자가 영문·숫자일 때만 뒤 글자를 본다
function endsAtBoundary(orig, end, last) {
  if (!/^[a-z0-9]$/.test(last) || end >= orig.length) return true;
  const after = orig[end];
  if (isLower(orig[end - 1]) && isUpper(after)) return true; // camelCase: ZorkBlip
  if (isAsciiLetter(after)) return false;
  if (isAsciiDigit(after)) return !isAsciiDigit(last); // 영문 뒤의 숫자는 경계
  return true;
}

function lineHasWord(orig, lower, needle) {
  if (!ASCII_WORD.test(needle)) return lower.includes(needle);
  let at = lower.indexOf(needle);
  while (at !== -1) {
    if (startsAtBoundary(orig, at, needle[0]) && endsAtBoundary(orig, at + needle.length, needle[needle.length - 1])) return true;
    at = lower.indexOf(needle, at + 1);
  }
  return false;
}

export function findHits(content, words) {
  const needles = words.map((word) => ({ word, needle: lowerSame(word.normalize('NFC').trim()) })).filter(({ needle }) => needle);
  const hits = [];
  content.split(/\r?\n/).forEach((rawLine, i) => {
    const orig = rawLine.normalize('NFC');
    const lower = lowerSame(orig);
    for (const { word, needle } of needles) {
      if (lineHasWord(orig, lower, needle)) hits.push({ line: i + 1, word });
    }
  });
  return hits;
}

// show(file) -> 올라갈 내용(글), showBytes(file) -> 올라갈 내용(바이트, 정해진 폴더의 PNG만). 제외 대상은 읽지도 않는다.
// 파일 이름도 금지어로 검사한다(push 검사와 같은 방식).
export function scanStaged({ files, words, show, showBytes }) {
  const out = [];
  for (const file of files) {
    for (const word of new Set(findHits(file, words).map((h) => h.word))) out.push(`파일이름 ${word}`);
    const problem = fileProblem(file, () => showBytes(file));
    if (problem) {
      out.push(problem);
      continue;
    }
    if (SKIP_EXT.has(extname(file).toLowerCase()) || isSkippedContentPath(file)) continue;
    for (const hit of findHits(show(file), words)) out.push(`${file}:${hit.line} ${hit.word}`);
  }
  return out;
}

export function main() {
  const root = resolve(fileURLToPath(import.meta.url), '..', '..');
  const listPath = process.env.WG_BLOCKLIST || resolve(root, '..', 'private', 'blocklist.txt');
  if (!existsSync(listPath)) {
    console.log('금지어 목록 없음');
    process.exit(1);
  }
  const words = loadBlocklist(readFileSync(listPath, 'utf8'));
  if (words.length === 0) console.log('금지어 0개: private/blocklist.txt를 채워 주세요');
  const files = execFileSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '--no-renames', '--diff-filter=ACMT'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split(/\r?\n/)
    .filter(Boolean);

  // 작업 폴더 파일이 아니라 올라갈(stage된) 내용을 검사한다
  const lines = scanStaged({
    files,
    words,
    show: (file) =>
      execFileSync('git', ['-c', 'core.quotepath=false', 'show', `:${file}`], {
        cwd: root,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      }),
    showBytes: (file) => execFileSync('git', ['cat-file', 'blob', `:${file}`], { cwd: root, maxBuffer: 64 * 1024 * 1024 }),
  });
  for (const line of lines) console.log(line);
  process.exit(lines.length > 0 ? 1 : 0);
}
