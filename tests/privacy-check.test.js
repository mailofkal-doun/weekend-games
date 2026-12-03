import { test, expect } from 'vitest';
import sharp from 'sharp';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { crc32 } from 'node:zlib';
import {
  loadBlocklist,
  findHits,
  scanStaged,
  isSkippedContentPath,
  isMediaPath,
  pngMetadata,
  fileProblem,
} from '../tools/privacy-check.mjs';
import { processDrawing } from '../tools/drawing.mjs';

test('주석과 빈 줄을 빼고 소문자로', () => {
  expect(loadBlocklist('# 주석\n홍길동\n\n  OO초등학교 \n')).toEqual(['홍길동', 'oo초등학교']);
});
test('줄 번호와 단어를 돌려준다', () => {
  expect(findHits('안녕\n나는 홍길동이야', ['홍길동'])).toEqual([{ line: 2, word: '홍길동' }]);
});
test('대소문자 무시', () => {
  expect(findHits('ABC', ['abc'])).toEqual([{ line: 1, word: 'abc' }]);
});
test('걸리는 것 없으면 빈 배열', () => {
  expect(findHits('깨끗한 문장', ['홍길동'])).toEqual([]);
});

test.each([
  // 기존 예시
  ['Zork', 'zork', true],
  ["zork's", 'zork', true],
  ['(zork)', 'zork', true],
  ['zork_blip', 'zork', true],
  ['zorkal', 'zork', false],
  ['xzorkz', 'zork', false],
  ['sha512-abcZorKdef==', 'zork', false],
  ['010-1234-5678', '5678', true],
  ['tel 5678', '5678', true],
  ['456789', '5678', false],
  ['a5678', '5678', false],
  ['gildong@example.com', 'gildong', true],
  ['zorkal zork', 'zork', true],
  // 1. 문장부호가 가장자리에 있는 금지어
  ['zork.blip', 'zork.', true],
  ['a-blip', '-blip', true],
  // 2. 숫자가 영문 가장자리에 붙은 경우는 경계
  ['zork99', 'zork', true],
  ['99zork', 'zork', true],
  // 3. camelCase (원래 대소문자 줄로 본다)
  ['blipZork', 'zork', true],
  ['ZorkBlip', 'zork', true],
  ['xZorkZ', 'zork', true],
  ['ZORKAL', 'zork', false],
  // 띄어쓰기가 있는 금지어
  ['Zork Blip said', 'zork blip', true],
  // 영문과 한글이 섞인 금지어는 부분 문자열
  ['zork나비가 왔다', 'zork나비', true],
  ['myzork나비', 'zork나비', true],
])('영어 금지어 단어 단위 검사: %s / %s -> %s', (line, word, expected) => {
  const hits = findHits(line, [word]);
  expect(hits.length > 0).toBe(expected);
});

test('공백만 있는 금지어는 건너뛴다', () => {
  expect(findHits('아무 말이나   있다', ['   '])).toEqual([]);
});

test.each([
  ['나비가 말했다', '나비'],
  ['노랑나비', '나비'],
  ['"나비"', '나비'],
])('한글 금지어는 부분 문자열로 검사: %s', (line, word) => {
  expect(findHits(line, [word])).toEqual([{ line: 1, word }]);
});

test('NFD로 분해된 한글 줄도 NFC 금지어와 맞는다', () => {
  const nfdLine = '나비가 말했다'.normalize('NFD');
  expect(findHits(nfdLine, ['나비'.normalize('NFC')])).toEqual([{ line: 1, word: '나비' }]);
});

test('목록의 금지어가 NFD여도 NFC 줄과 맞는다', () => {
  const nfdWord = '나비'.normalize('NFD');
  expect(findHits('나비가 말했다', [nfdWord])).toEqual([{ line: 1, word: nfdWord }]);
});

test('package-lock.json만 내용 검사에서 뺀다', () => {
  expect(isSkippedContentPath('package-lock.json')).toBe(true);
  expect(isSkippedContentPath('package.json')).toBe(false);
});

test('커밋 검사는 package-lock.json을 읽지도 검사하지도 않는다', () => {
  const shown = [];
  const show = (file) => {
    shown.push(file);
    return 'zork';
  };
  const out = scanStaged({ files: ['package-lock.json', 'a.js'], words: ['zork'], show });
  expect(shown).toEqual(['a.js']);
  expect(out).toEqual(['a.js:1 zork']);
});

// ---- 사진·영상·녹음, PNG 검사 ----

/** 깨끗한 PNG(sharp가 만든 4x4)와, IHDR 바로 뒤에 조각 하나를 끼운 PNG */
const cleanPng = () => sharp({ create: { width: 4, height: 4, channels: 4, background: '#ff0000' } }).png().toBuffer();
function withChunk(png, type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), Buffer.from(data)]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(body.length - 4);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  const at = 8 + 12 + png.readUInt32BE(8);
  return Buffer.concat([png.subarray(0, at), len, body, crc, png.subarray(at)]);
}

test.each(['a.jpg', 'a.JPEG', 'x/b.HEIC', 'c.heif', 'd.webp', 'e.gif', 'f.MP4', 'g.mov', 'voice.m4a', 'h.3gp', 'i.wav', 'j.mp3', 'k.aac', 'l.AMR'])(
  '사진·영상·녹음 확장자는 대소문자 없이 막는다: %s',
  (path) => {
    expect(isMediaPath(path)).toBe(true);
    expect(fileProblem(path, () => expect.unreachable())).toBe(`사진·영상·녹음 파일은 올릴 수 없어요: ${path}`);
  },
);

test('사진이 아닌 파일은 읽지 않고 통과', () => {
  for (const path of ['src/a.js', 'public/assets/audio/click_001.ogg', 'public/assets/models/a.glb', 'public/fonts/a.ttf']) {
    expect(fileProblem(path, () => expect.unreachable())).toBe(null);
  }
});

test('pngMetadata: eXIf·tEXt·iTXt·zTXt가 있으면 meta, 깨끗하면 null, PNG가 아니면 bad', async () => {
  const png = await cleanPng();
  expect(pngMetadata(png)).toBe(null);
  for (const type of ['eXIf', 'tEXt', 'iTXt', 'zTXt']) expect(pngMetadata(withChunk(png, type, 'x\0y'))).toBe('meta');
  expect(pngMetadata(withChunk(png, 'pHYs', Buffer.alloc(9)))).toBe(null);
  expect(pngMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 0, 0, 0, 0, 0]))).toBe('bad'); // 이름만 .png인 JPEG
  expect(pngMetadata(png.subarray(0, 40))).toBe('bad'); // IEND 전에 끝남
});

test('PNG는 정해진 폴더에만, 그 폴더에서도 메타데이터가 있으면 막는다', async () => {
  const png = await cleanPng();
  const meta = withChunk(png, 'tEXt', 'Comment\0hello');
  expect(fileProblem('public/assets/drawings/star.png', () => png)).toBe(null);
  expect(fileProblem('public/icons/icon-192.png', () => png)).toBe(null);
  expect(fileProblem('public/assets/models/x/Textures/t.PNG', () => png)).toBe(null);
  expect(fileProblem('public/assets/drawings/star.png', () => meta)).toBe('PNG에 메타데이터가 있어요: public/assets/drawings/star.png');
  expect(fileProblem('public/assets/a.png', () => expect.unreachable())).toBe(
    'PNG는 public/icons, public/assets/models, public/assets/drawings 안에만 둘 수 있어요: public/assets/a.png',
  );
});

test('커밋 검사: 사진은 막고, tEXt가 있는 PNG는 막고, 깨끗한 그림 PNG는 바이트로만 한 번 읽고 통과, 파일 이름도 본다', async () => {
  const png = await cleanPng();
  const bytes = {
    'public/assets/drawings/ok.png': png,
    'public/assets/drawings/note.png': withChunk(png, 'tEXt', 'Author\0x'),
  };
  const shown = [];
  const read = [];
  const out = scanStaged({
    files: ['public/assets/a.JPG', 'public/assets/drawings/ok.png', 'public/assets/drawings/note.png', 'docs/zork.txt', 'src/a.js'],
    words: ['zork'],
    show: (file) => {
      shown.push(file);
      return 'ok';
    },
    showBytes: (file) => {
      read.push(file);
      return bytes[file];
    },
  });
  expect(out).toEqual([
    '사진·영상·녹음 파일은 올릴 수 없어요: public/assets/a.JPG',
    'PNG에 메타데이터가 있어요: public/assets/drawings/note.png',
    '파일이름 zork',
  ]);
  expect(read).toEqual(['public/assets/drawings/ok.png', 'public/assets/drawings/note.png']);
  expect(shown).toEqual(['docs/zork.txt', 'src/a.js']);
});

test('그림 명령(processDrawing)이 만든 PNG는 EXIF가 있던 사진에서 만들어도 메타데이터가 없어 통과', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-drawing-png-'));
  try {
    const src = join(dir, 'photo.png');
    const out = join(dir, 'out.png');
    await sharp({ create: { width: 60, height: 60, channels: 3, background: '#ffffff' } })
      .composite([{ input: { create: { width: 20, height: 20, channels: 3, background: '#000000' } }, left: 20, top: 20 }])
      .withExif({ IFD0: { ImageDescription: 'gps-test' } })
      .png()
      .toFile(src);
    expect(pngMetadata(readFileSync(src))).toBe('meta');
    await processDrawing(src, out);
    expect(pngMetadata(readFileSync(out))).toBe(null);
    expect(fileProblem('public/assets/drawings/out.png', () => readFileSync(out))).toBe(null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('저장소에 있는 PNG(아이콘, 모델 텍스처)는 모두 통과', () => {
  const pngs = execFileSync('git', ['ls-files', '*.png', '*.PNG'], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
  expect(pngs.length).toBeGreaterThan(0);
  for (const path of pngs) expect(fileProblem(path, () => readFileSync(path))).toBe(null);
});

// 진짜 git 저장소에 훅 진입 파일을 복사해 commit 전 검사를 실행하는 통합 시험
test('실제 저장소: 사진·메타데이터 PNG·금지어 이름은 1로 막고, 깨끗한 그림 PNG는 0', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-precommit-'));
  try {
    const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...a], { cwd: dir, encoding: 'utf8' });
    git('init', '-q');
    git('config', 'core.autocrlf', 'false');
    mkdirSync(join(dir, 'tools', 'hooks'), { recursive: true });
    cpSync(resolve('tools/privacy-check.mjs'), join(dir, 'tools', 'privacy-check.mjs'));
    cpSync(resolve('tools/hooks/pre-commit.mjs'), join(dir, 'tools', 'hooks', 'pre-commit.mjs'));
    mkdirSync(join(dir, 'public', 'assets', 'drawings'), { recursive: true });
    const list = join(dir, '..', `wg-list-${Date.now()}.txt`);
    writeFileSync(list, 'zzqxv\n');
    const run = () =>
      spawnSync('node', [join(dir, 'tools', 'hooks', 'pre-commit.mjs')], {
        cwd: dir,
        env: { ...process.env, WG_BLOCKLIST: list },
        encoding: 'utf8',
      });
    const stage = (path, bytes) => {
      writeFileSync(join(dir, path), bytes);
      git('add', path);
    };
    const unstage = (path) => git('rm', '-q', '--cached', path);
    const png = await cleanPng();
    try {
      stage('public/assets/a.JPG', Buffer.from([0xff, 0xd8, 0xff, 0xe1]));
      let r = run();
      expect(r.status).toBe(1);
      expect(r.stdout).toContain('사진·영상·녹음 파일은 올릴 수 없어요: public/assets/a.JPG');
      unstage('public/assets/a.JPG');

      stage('public/assets/drawings/note.png', withChunk(png, 'tEXt', 'Comment\0x'));
      r = run();
      expect(r.status).toBe(1);
      expect(r.stdout).toContain('PNG에 메타데이터가 있어요: public/assets/drawings/note.png');
      unstage('public/assets/drawings/note.png');

      stage('public/assets/drawings/zzqxv.txt', 'ok\n');
      r = run();
      expect(r.status).toBe(1);
      expect(r.stdout).toContain('파일이름 zzqxv');
      unstage('public/assets/drawings/zzqxv.txt');

      stage('public/assets/drawings/star.png', png);
      r = run();
      expect(r.stdout).toBe('');
      expect(r.status).toBe(0);
    } finally {
      rmSync(list, { force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
