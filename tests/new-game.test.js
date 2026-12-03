import { test, expect, afterEach } from 'vitest';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_TAGLINE, USAGE, fillTokens, generate, insertEntry, parseArgs, validate } from '../tools/new-game-lib.mjs';
import { GAMES } from '../src/games/registry.js';

const repo = resolve(fileURLToPath(import.meta.url), '..', '..');
const REGISTRY = readFileSync(join(repo, 'src/games/registry.js'), 'utf8');
const MARKER_LINE = '  // new-game: 새 게임은 이 줄 위에 들어간다\n';

const MSG = {
  id: 'id는 영문 소문자로 시작하고 영문 소문자·숫자·-만 2~20자로 써 주세요',
  title: '제목은 1~12자, 특수문자 < > & " \' ` \\ 없이 써 주세요',
  tagline: '소개 문구는 1~20자, 특수문자 없이 써 주세요',
  template: '템플릿은 field 또는 platform 중 하나예요',
};

// ---- parseArgs ----

test('parseArgs: 앞의 두 값이 id와 제목, 나머지는 기본값', () => {
  expect(parseArgs(['race', '씽씽 레이싱'])).toEqual({
    id: 'race',
    title: '씽씽 레이싱',
    template: 'field',
    tagline: DEFAULT_TAGLINE,
    extra: [],
  });
  expect(DEFAULT_TAGLINE).toBe('새로 만든 게임!');
});

test('parseArgs: --template, --tagline은 어느 자리에 와도 된다', () => {
  expect(parseArgs(['--template', 'platform', 'jump', '점프 왕', '--tagline', '높이 뛰어!'])).toMatchObject({
    id: 'jump',
    title: '점프 왕',
    template: 'platform',
    tagline: '높이 뛰어!',
    extra: [],
  });
});

test('parseArgs: 값이 빠진 옵션은 빈 값, 모르는 옵션과 남는 값은 extra', () => {
  expect(parseArgs(['race', 'x', '--template']).template).toBe('');
  expect(parseArgs(['race', 'x', '--tagline']).tagline).toBe('');
  expect(parseArgs(['race', '씽씽', '레이싱', '--fast']).extra).toEqual(['레이싱', '--fast']);
  expect(parseArgs([])).toMatchObject({ id: undefined, title: undefined });
});

// ---- validate ----

const ok = { id: 'race', title: '씽씽 레이싱', tagline: DEFAULT_TAGLINE, template: 'field' };
const existing = { existingIds: ['arena', 'obby'], existingDirs: ['arena', 'obby'], existingTests: ['arena-rules.test.js'] };
const errorOf = (patch) => validate({ ...ok, ...patch }, existing).error;

test('validate: 맞는 입력은 오류 없음, 제목·문구는 앞뒤 공백을 뗀 값', () => {
  expect(validate(ok, existing)).toEqual({ error: null, value: ok });
  const r = validate({ ...ok, title: '  씽씽 레이싱 ', tagline: ' 달려! ', template: 'platform' }, existing);
  expect(r.error).toBe(null);
  expect(r.value).toEqual({ id: 'race', title: '씽씽 레이싱', tagline: '달려!', template: 'platform' });
  expect(validate({ id: 'race', title: '씽씽' }, existing).value).toMatchObject({ tagline: DEFAULT_TAGLINE, template: 'field' });
});

test('validate: id 형식', () => {
  for (const id of ['ab', 'a1', 'a-b', `a${'b'.repeat(19)}`]) expect(errorOf({ id })).toBe(null);
  for (const id of ['a', 'Race', '1abc', '-abc', 'ra_ce', 'ra ce', '레이싱', `a${'b'.repeat(20)}`]) {
    expect(errorOf({ id })).toBe(MSG.id);
  }
});

test('validate: 쓸 수 없는 id', () => {
  for (const id of ['hub', 'play', 'kit', 'template', 'templates']) {
    expect(errorOf({ id })).toBe(`그 id는 쓸 수 없어요: ${id}`);
  }
});

test('validate: 목록에 있거나, 폴더나 규칙 테스트 파일이 있으면 이미 있는 게임', () => {
  const none = { existingIds: [], existingDirs: [], existingTests: [] };
  expect(errorOf({ id: 'arena' })).toBe('이미 있는 게임이에요: arena');
  expect(validate({ ...ok, id: 'race' }, { ...none, existingIds: ['race'] }).error).toBe('이미 있는 게임이에요: race');
  expect(validate({ ...ok, id: 'race' }, { ...none, existingDirs: ['race'] }).error).toBe('이미 있는 게임이에요: race');
  expect(validate({ ...ok, id: 'race' }, { ...none, existingTests: ['race-rules.test.js'] }).error).toBe('이미 있는 게임이에요: race');
  expect(validate({ ...ok, id: 'race' }, { ...none, existingTests: ['race.test.js', 'racer-rules.test.js'] }).error).toBe(null);
});

test('validate: 제목은 1~12자, 특수문자와 줄바꿈 없이', () => {
  expect(errorOf({ title: '가나다라마바사아자차카타' })).toBe(null);
  expect(errorOf({ title: 'Go! 1등 $1?' })).toBe(null);
  for (const title of ['', '   ', '가나다라마바사아자차카타파', '줄\n바꿈', '줄\r바꿈', '줄\u2028바꿈']) {
    expect(errorOf({ title })).toBe(MSG.title);
  }
  for (const c of ['<', '>', '&', '"', "'", '`', '\\']) expect(errorOf({ title: `a${c}b` })).toBe(MSG.title);
});

test('validate: 소개 문구는 1~20자, 같은 문자 규칙', () => {
  expect(errorOf({ tagline: '가'.repeat(20) })).toBe(null);
  for (const tagline of ['', '  ', '가'.repeat(21), "it's", '<b>', '두\n줄']) expect(errorOf({ tagline })).toBe(MSG.tagline);
});

test('validate: 템플릿은 field 또는 platform', () => {
  expect(errorOf({ template: 'platform' })).toBe(null);
  for (const template of ['', 'race', 'Field']) expect(errorOf({ template })).toBe(MSG.template);
});

test('validate: id나 제목이 없거나 남는 값이 있으면 사용법', () => {
  expect(USAGE).toContain('npm run new-game -- <id> <제목>');
  expect(validate({ ...ok, id: undefined }, existing).error).toBe(USAGE);
  expect(validate({ ...ok, title: undefined }, existing).error).toBe(USAGE);
  expect(validate({ ...ok, extra: ['레이싱'] }, existing).error).toBe(USAGE);
});

// ---- fillTokens ----

test('fillTokens: 모든 자리를 글자 그대로 바꾸고 __GAME_을 남기지 않는다', () => {
  const src = "// __GAME_TITLE__\nsetBest('__GAME_ID__', s);\n.__GAME_ID__-hud {}\n'__GAME_ID__-pick'";
  const out = fillTokens(src, { id: 'race', title: '1등 $& $1' });
  expect(out).toBe("// 1등 $& $1\nsetBest('race', s);\n.race-hud {}\n'race-pick'");
  expect(out).not.toContain('__GAME_');
});

test('fillTokens: 모르는 토큰이 남으면 멈춘다', () => {
  expect(() => fillTokens('__GAME_NAME__', { id: 'race', title: 'x' })).toThrow('__GAME_');
});

// ---- insertEntry ----

const entry = { id: 'race', title: '씽씽 레이싱', tagline: '달려!' };
const entryText = (color) =>
  '  {\n' +
  "    id: 'race',\n" +
  "    title: '씽씽 레이싱',\n" +
  "    tagline: '달려!',\n" +
  `    color: '${color}',\n` +
  "    modes: ['solo'],\n" +
  "    load: () => import('./race/index.js'),\n" +
  '  },\n';

// 남색 카드는 남색 허브 바탕에서 안 보여서 노랑·흰색만 번갈아 쓴다
const COLORS = ['#ffd23f', '#ffffff'];

test('insertEntry: 실제 registry.js의 표시 줄 바로 위에 넣고 기존 내용은 한 글자도 바꾸지 않는다', () => {
  const at = REGISTRY.indexOf(MARKER_LINE);
  expect(at).toBeGreaterThan(0);
  const out = insertEntry(REGISTRY, entry);
  expect(out).toBe(REGISTRY.slice(0, at) + entryText(COLORS[GAMES.length % 2]) + REGISTRY.slice(at));
});

test('insertEntry: 표시 줄이 없거나 두 번 있으면 멈춘다', () => {
  expect(() => insertEntry(REGISTRY.replace(MARKER_LINE, ''), entry)).toThrow();
  expect(() => insertEntry(REGISTRY.replace(MARKER_LINE, MARKER_LINE + MARKER_LINE), entry)).toThrow();
});

test('insertEntry: 색은 들어 있는 항목 수 % 2에 따라 노랑, 흰색을 번갈아, 남색은 쓰지 않는다', () => {
  let src = `export const GAMES = [\n${MARKER_LINE}];\n`;
  for (const [i, id] of ['aa', 'bb', 'cc', 'dd', 'ee'].entries()) {
    src = insertEntry(src, { ...entry, id });
    expect(src).toContain(`color: '${COLORS[i % 2]}',\n    modes: ['solo'],\n    load: () => import('./${id}/index.js')`);
  }
  expect(src).not.toContain('#1b2340');
});

test('registry.js: 표시 줄은 한 번, arena와 obby는 그대로', () => {
  expect(REGISTRY.split(MARKER_LINE).length).toBe(2);
  expect(GAMES.map((g) => g.id)).toEqual(expect.arrayContaining(['arena', 'obby']));
});

// ---- generate (임시 폴더) ----

const temps = [];
afterEach(() => {
  for (const dir of temps.splice(0)) {
    chmodSync(join(dir, 'src/games/registry.js'), 0o644);
    rmSync(dir, { recursive: true, force: true });
  }
});

/** 저장소 일부(목록 파일, 두 틀, 기존 게임 폴더)를 복사한 임시 루트 */
function tempRoot() {
  const root = mkdtempSync(join(tmpdir(), 'wg-new-game-'));
  temps.push(root);
  mkdirSync(join(root, 'src/games/arena'), { recursive: true });
  mkdirSync(join(root, 'src/games/obby'));
  mkdirSync(join(root, 'tests'));
  cpSync(join(repo, 'src/games/registry.js'), join(root, 'src/games/registry.js'));
  cpSync(join(repo, 'tools/templates'), join(root, 'tools/templates'), { recursive: true });
  return root;
}

const read = (root, path) => readFileSync(join(root, path), 'utf8');

/** 바뀌었는지 비교할 상태: 목록 파일 내용, 게임 폴더 목록, tests 폴더 목록 */
const snapshot = (root) => ({
  registry: read(root, 'src/games/registry.js'),
  games: readdirSync(join(root, 'src/games')).sort(),
  tests: readdirSync(join(root, 'tests')).sort(),
});

for (const template of ['field', 'platform']) {
  test(`generate(${template}): 틀 파일을 채워 쓰고, 테스트 import를 고치고, 목록에 넣는다`, () => {
    const root = tempRoot();
    const result = generate({ root, id: 'zz-race', title: ' 씽씽 레이싱 ', tagline: '달려!', template });

    const tplFiles = readdirSync(join(root, 'tools/templates', template)).filter((f) => f !== 'rules.test.js').sort();
    expect(tplFiles).toEqual(expect.arrayContaining(['index.js', 'rules.js']));
    expect(readdirSync(join(root, 'src/games/zz-race')).sort()).toEqual(tplFiles);
    for (const f of tplFiles) expect(read(root, `src/games/zz-race/${f}`)).not.toContain('__GAME_');
    expect(read(root, 'src/games/zz-race/index.js')).toContain('씽씽 레이싱');

    const testFile = read(root, 'tests/zz-race-rules.test.js');
    expect(testFile).toContain("from '../src/games/zz-race/rules.js'");
    expect(testFile).not.toContain("'./rules.js'");
    expect(testFile).not.toContain('__GAME_');

    expect(read(root, 'src/games/registry.js')).toBe(insertEntry(REGISTRY, { id: 'zz-race', title: '씽씽 레이싱', tagline: '달려!' }));
    expect(result).toEqual({
      id: 'zz-race',
      title: '씽씽 레이싱',
      template,
      address: '#/play/zz-race/solo',
      files: [...tplFiles.map((f) => `src/games/zz-race/${f}`), 'tests/zz-race-rules.test.js', 'src/games/registry.js'],
    });
  });
}

test('generate: 목록에 있는 id나 이미 있는 폴더면 오류, 아무것도 바뀌지 않는다', () => {
  const root = tempRoot();
  mkdirSync(join(root, 'src/games/zz-kart'));
  const before = snapshot(root);
  expect(() => generate({ root, id: 'obby', title: '또 점프' })).toThrow('이미 있는 게임이에요: obby');
  expect(() => generate({ root, id: 'zz-kart', title: '카트' })).toThrow('이미 있는 게임이에요: zz-kart');
  expect(() => generate({ root, id: 'zz-race', title: '<b>' })).toThrow(MSG.title);
  expect(snapshot(root)).toEqual(before);
});

test('generate: 규칙 테스트 파일만 남아 있어도 이미 있는 게임, 그 파일과 나머지는 그대로', () => {
  const root = tempRoot();
  const stale = join(root, 'tests/zz-race-rules.test.js');
  writeFileSync(stale, '// 지난번에 남은 파일\n');
  const before = snapshot(root);
  expect(() => generate({ root, id: 'zz-race', title: '씽씽 레이싱' })).toThrow('이미 있는 게임이에요: zz-race');
  expect(snapshot(root)).toEqual(before);
  expect(readFileSync(stale, 'utf8')).toBe('// 지난번에 남은 파일\n');
});

test('generate: 쓰다가 실패하면 쓴 것을 지우고 목록 파일은 그대로 둔다', () => {
  const root = tempRoot();
  const before = snapshot(root);
  chmodSync(join(root, 'src/games/registry.js'), 0o444);
  expect(() => generate({ root, id: 'zz-race', title: '씽씽 레이싱' })).toThrow('되돌렸어요');
  expect(existsSync(join(root, 'src/games/zz-race'))).toBe(false);
  expect(existsSync(join(root, 'tests/zz-race-rules.test.js'))).toBe(false);
  expect(snapshot(root)).toEqual(before);
});

// ---- 틀 규칙 ----

for (const template of ['field', 'platform']) {
  test(`틀(${template}): CSS 클래스·애니메이션 이름은 __GAME_ID__-로 시작하고, 제목은 주석에만 들어간다`, () => {
    const dir = join(repo, 'tools/templates', template);
    for (const name of readdirSync(dir)) {
      const text = readFileSync(join(dir, name), 'utf8');
      if (name.endsWith('.css')) {
        const names = [...text.matchAll(/(?:\.|@keyframes\s+)(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]);
        expect(names.length).toBeGreaterThan(0);
        for (const n of names) expect(n).toMatch(/^__GAME_ID__-/);
      }
      for (const line of text.split('\n').filter((l) => l.includes('__GAME_TITLE__'))) expect(line.trim()).toMatch(/^\/\//);
    }
  });
}
