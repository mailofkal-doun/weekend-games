import { closeSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_TAGLINE = '새로 만든 게임!';
const TEMPLATES = ['field', 'platform'];
const MARKER = '// new-game: 새 게임은 이 줄 위에 들어간다';
/** 허브 카드 색. 새 게임은 지금 항목 수 % 2 번째 색(남색은 허브 바탕과 같아 쓰지 않는다) */
const COLORS = ['#ffd23f', '#ffffff'];
const RESERVED = ['hub', 'play', 'kit', 'template', 'templates'];
const ID_RE = /^[a-z][a-z0-9-]{1,19}$/;
// 제목·문구가 JS 문자열과 주석에 그대로 들어가므로 따옴표, 역슬래시, 줄바꿈을 막는다
const BAD_CHAR_RE = /[<>&"'`\\\r\n\u2028\u2029]/;

export const USAGE = [
  '사용법: npm run new-game -- <id> <제목> [--template field|platform] [--tagline <문구>]',
  '예: npm run new-game -- race "씽씽 레이싱"',
  '제목이나 문구에 띄어쓰기가 있으면 따옴표로 감싸 주세요.',
].join('\n');

const MSG = {
  id: 'id는 영문 소문자로 시작하고 영문 소문자·숫자·-만 2~20자로 써 주세요',
  reserved: (id) => `그 id는 쓸 수 없어요: ${id}`,
  exists: (id) => `이미 있는 게임이에요: ${id}`,
  title: '제목은 1~12자, 특수문자 < > & " \' ` \\ 없이 써 주세요',
  tagline: '소개 문구는 1~20자, 특수문자 없이 써 주세요',
  template: '템플릿은 field 또는 platform 중 하나예요',
};

/** 명령줄 값 → {id, title, template, tagline, extra}. extra는 모르는 옵션과 남는 값 */
export function parseArgs(argv) {
  const opts = { id: undefined, title: undefined, template: 'field', tagline: DEFAULT_TAGLINE, extra: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--template' || arg === '--tagline') opts[arg.slice(2)] = argv[++i] ?? '';
    else if (arg.startsWith('--')) opts.extra.push(arg);
    else if (opts.id === undefined) opts.id = arg;
    else if (opts.title === undefined) opts.title = arg;
    else opts.extra.push(arg);
  }
  return opts;
}

const textOk = (s, max) => {
  const n = [...s].length;
  return n >= 1 && n <= max && !BAD_CHAR_RE.test(s);
};

const testFileName = (id) => `${id}-rules.test.js`;

/**
 * 쓰기 전에 모든 입력을 검사한다. 제목·문구는 앞뒤 공백을 떼고, 빠진 값은 기본값으로 채운다.
 * existingIds: registry.js의 id, existingDirs: src/games 안 이름, existingTests: tests 안 파일 이름
 * @returns {{error: string|null, value: {id, title, tagline, template}}}
 */
export function validate(opts, { existingIds, existingDirs, existingTests }) {
  const value = {
    id: opts.id,
    title: opts.title?.trim(),
    tagline: (opts.tagline ?? DEFAULT_TAGLINE).trim(),
    template: opts.template ?? 'field',
  };
  const { id } = value;
  let error = null;
  if (!id || value.title === undefined || opts.extra?.length) error = USAGE;
  else if (!ID_RE.test(id)) error = MSG.id;
  else if (RESERVED.includes(id)) error = MSG.reserved(id);
  else if (existingIds.includes(id) || existingDirs.includes(id) || existingTests.includes(testFileName(id))) error = MSG.exists(id);
  else if (!textOk(value.title, 12)) error = MSG.title;
  else if (!textOk(value.tagline, 20)) error = MSG.tagline;
  else if (!TEMPLATES.includes(value.template)) error = MSG.template;
  return { error, value };
}

/** __GAME_ID__ → id, __GAME_TITLE__ → title (글자 그대로, 모든 자리). 다른 __GAME_ 글자가 남으면 멈춘다 */
export function fillTokens(text, { id, title }) {
  const out = text.split('__GAME_ID__').join(id).split('__GAME_TITLE__').join(title);
  if (out.includes('__GAME_')) throw new Error('틀에 모르는 __GAME_ 토큰이 남아 있어요');
  return out;
}

/** registry.js 소스에 있는 게임 id 목록 */
function registryIds(source) {
  return [...source.matchAll(/^\s*id: '([^']+)'/gm)].map((m) => m[1]);
}

/** 표시 줄 바로 위에 새 항목을 넣은 registry.js 소스. 표시 줄이 없거나 여러 개면 멈춘다 */
export function insertEntry(source, { id, title, tagline }) {
  const count = source.split(MARKER).length - 1;
  if (count !== 1) throw new Error(`registry.js에 표시 줄(${MARKER})이 ${count}개 있어요. 1개여야 해요`);
  const at = source.lastIndexOf('\n', source.indexOf(MARKER)) + 1;
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const color = COLORS[registryIds(source).length % COLORS.length];
  const lines = [
    '  {',
    `    id: '${id}',`,
    `    title: '${title}',`,
    `    tagline: '${tagline}',`,
    `    color: '${color}',`,
    "    modes: ['solo'],",
    `    load: () => import('./${id}/index.js'),`,
    '  },',
  ];
  return source.slice(0, at) + lines.map((l) => l + eol).join('') + source.slice(at);
}

/** 없던 파일만 만든다(있으면 EEXIST로 멈춘다). 만든 뒤에 made에 적으므로 되돌릴 때 원래 있던 파일은 지우지 않는다 */
function createFile(path, text, made) {
  const fd = openSync(path, 'wx');
  made.push(path);
  try {
    writeFileSync(fd, text);
  } finally {
    closeSync(fd);
  }
}

/**
 * tools/templates/<template>/로 src/games/<id>/, tests/<id>-rules.test.js를 만들고 registry.js에 넣는다.
 * 검사와 내용 만들기를 모두 끝낸 뒤에 쓰고, 쓰다가 실패하면 쓴 것을 지우고 registry.js를 되돌린다.
 */
export function generate({ root, ...opts }) {
  const gamesDir = join(root, 'src/games');
  const registryPath = join(gamesDir, 'registry.js');
  const registry = readFileSync(registryPath, 'utf8');
  const { error, value } = validate(opts, {
    existingIds: registryIds(registry),
    existingDirs: readdirSync(gamesDir),
    existingTests: readdirSync(join(root, 'tests')),
  });
  if (error) throw new Error(error);
  const { id, title, tagline, template } = value;

  const tplDir = join(root, 'tools/templates', template);
  const names = readdirSync(tplDir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name !== 'rules.test.js')
    .map((d) => d.name)
    .sort();
  const files = names.map((name) => ({ path: `src/games/${id}/${name}`, text: fillTokens(readFileSync(join(tplDir, name), 'utf8'), value) }));
  const testSrc = fillTokens(readFileSync(join(tplDir, 'rules.test.js'), 'utf8'), value);
  if (!testSrc.includes("'./rules.js'")) throw new Error(`${template} 틀의 rules.test.js에 './rules.js' import가 없어요`);
  files.push({ path: `tests/${testFileName(id)}`, text: testSrc.split("'./rules.js'").join(`'../src/games/${id}/rules.js'`) });
  const nextRegistry = insertEntry(registry, value);

  // 되돌릴 때 지울 것: 이번에 새로 만든 폴더와 파일만
  const made = [];
  try {
    mkdirSync(join(gamesDir, id));
    made.push(join(gamesDir, id));
    for (const f of files) createFile(join(root, f.path), f.text, made);
    writeFileSync(registryPath, nextRegistry);
  } catch (err) {
    for (const path of made.reverse()) rmSync(path, { recursive: true, force: true });
    if (readFileSync(registryPath, 'utf8') !== registry) writeFileSync(registryPath, registry);
    throw new Error(`파일을 쓰지 못해 되돌렸어요: ${err.message}`, { cause: err });
  }
  return {
    id,
    title,
    template,
    address: `#/play/${id}/solo`,
    files: [...files.map((f) => f.path), 'src/games/registry.js'],
  };
}
