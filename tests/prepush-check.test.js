import { test, expect } from 'vitest';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync, unlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parsePushLines, rangeArgs, isBinaryPath, scanPush } from '../tools/prepush-check.mjs';

const Z = '0'.repeat(40);
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);

test('push 줄을 나눈다 (1줄, 2줄)', () => {
  expect(parsePushLines(`refs/heads/main ${A} refs/heads/main ${B}\n`)).toEqual([
    { localRef: 'refs/heads/main', localSha: A, remoteRef: 'refs/heads/main', remoteSha: B },
  ]);
  expect(parsePushLines(`r1 ${A} r2 ${B}\nr3 ${B} r4 ${Z}\n`)).toHaveLength(2);
  expect(parsePushLines('')).toEqual([]);
});

test('원격 브랜치 삭제는 건너뛴다', () => {
  expect(rangeArgs({ localSha: Z, remoteSha: B })).toBeNull();
});

test('새 브랜치는 전체, 기존 브랜치는 범위', () => {
  expect(rangeArgs({ localSha: A, remoteSha: Z })).toEqual([A]);
  expect(rangeArgs({ localSha: A, remoteSha: B })).toEqual([`${B}..${A}`]);
});

test('바이너리 확장자 판별', () => {
  expect(isBinaryPath('public/assets/a.PNG')).toBe(true);
  expect(isBinaryPath('x/model.glb')).toBe(true);
  expect(isBinaryPath('a.woff2')).toBe(true);
  expect(isBinaryPath('src/main.js')).toBe(false);
});

// 가짜 git: commits = { sha: { message, files: { path: blobId } } }, blobs = { blobId: text }
function fakeGit(commits, blobs, calls = []) {
  return (args) => {
    calls.push(args);
    if (args[0] === 'rev-list') return Object.keys(commits).join('\n') + '\n';
    if (args[0] === 'log') {
      const c = commits[args[args.length - 1]];
      return args.includes('--format=%B') ? c.message : (c.who ?? 'weekend-games\ndev@weekend-games.invalid\nweekend-games\ndev@weekend-games.invalid');
    }
    if (args[0] === 'ls-tree') {
      const files = commits[args[args.length - 1]].files;
      return Object.entries(files).map(([p, id]) => `100644 blob ${id}\t${p}`).join('\n') + '\n';
    }
    if (args[0] === 'cat-file') return blobs[args[args.length - 1]];
    throw new Error(`예상 밖 git 호출: ${args}`);
  };
}
const oneLine = [{ localSha: A, remoteSha: Z }];

test('파일에서 걸리면 커밋 파일:줄 단어로 보고', () => {
  const git = fakeGit({ [A]: { message: '깨끗', files: { 'src/a.js': 'b1' } } }, { b1: '안녕\n나는 홍길동' });
  const r = scanPush({ lines: oneLine, words: ['홍길동'], git });
  expect(r.ok).toBe(false);
  expect(r.output).toEqual([`${A.slice(0, 7)} src/a.js:2 홍길동`, '금지어가 있어 올리지 않았어요']);
});

test('커밋 메시지에서 걸리면 보고', () => {
  const git = fakeGit({ [A]: { message: '홍길동 추가', files: { 'a.js': 'b1' } } }, { b1: 'ok' });
  const r = scanPush({ lines: oneLine, words: ['홍길동'], git });
  expect(r.ok).toBe(false);
  expect(r.output[0]).toBe(`${A.slice(0, 7)} 커밋메시지 홍길동`);
});

test('같은 blob은 한 번만 검사', () => {
  const calls = [];
  const git = fakeGit(
    { [A]: { message: 'm', files: { 'a.js': 'b1' } }, [B]: { message: 'm', files: { 'a.js': 'b1', 'b.js': 'b2' } } },
    { b1: 'x', b2: 'y' },
    calls,
  );
  const r = scanPush({ lines: oneLine, words: ['zz'], git });
  expect(calls.filter((c) => c[0] === 'cat-file')).toHaveLength(2);
  expect(r).toMatchObject({ ok: true, commits: 2, files: 2 });
});

test('바이너리는 읽지 않는다', () => {
  const calls = [];
  const git = fakeGit({ [A]: { message: 'm', files: { 'a.png': 'b1', 'a.js': 'b2' } } }, { b2: 'x' }, calls);
  const r = scanPush({ lines: oneLine, words: ['zz'], git });
  expect(calls.filter((c) => c[0] === 'cat-file')).toHaveLength(1);
  expect(r.files).toBe(1);
});

test('파일 이름에서 걸리면 보고', () => {
  const git = fakeGit({ [A]: { message: 'm', files: { 'assets/홍길동.txt': 'b1' } } }, { b1: 'x' });
  const r = scanPush({ lines: oneLine, words: ['홍길동'], git });
  expect(r.ok).toBe(false);
  expect(r.output[0]).toBe(`${A.slice(0, 7)} 파일이름 홍길동`);
});

test('package-lock.json 내용은 읽지 않는다', () => {
  const calls = [];
  const git = fakeGit({ [A]: { message: 'm', files: { 'package-lock.json': 'lock1', 'a.js': 'b2' } } }, { lock1: 'zz', b2: 'x' }, calls);
  const r = scanPush({ lines: oneLine, words: ['zz'], git });
  expect(calls.filter((c) => c[0] === 'cat-file').map((c) => c[2])).toEqual(['b2']);
  expect(r).toMatchObject({ ok: true, files: 1 });
});

test('package-lock.json 파일 이름은 여전히 검사', () => {
  const git = fakeGit({ [A]: { message: 'm', files: { 'package-lock.json': 'lock1' } } }, { lock1: 'x' });
  const r = scanPush({ lines: oneLine, words: ['package'], git });
  expect(r.ok).toBe(false);
  expect(r.output[0]).toBe(`${A.slice(0, 7)} 파일이름 package`);
});

test('작성자 이름·이메일에서 걸리면 보고', () => {
  const who = '깨끗\nhong@example.invalid\n깨끗\nx@x.invalid';
  const git = fakeGit({ [A]: { message: 'm', who, files: { 'a.js': 'b1' } } }, { b1: 'x' });
  const r = scanPush({ lines: oneLine, words: ['hong@example'], git });
  expect(r.ok).toBe(false);
  expect(r.output[0]).toBe(`${A.slice(0, 7)} 작성자 hong@example`);
});

test('push 범위에 녹음 파일(x/voice.m4a)이 있으면 읽지 않고 막는다', () => {
  const calls = [];
  const git = fakeGit({ [A]: { message: 'm', files: { 'x/voice.m4a': 'v1', 'a.js': 'b1' } } }, { b1: 'x' }, calls);
  const r = scanPush({ lines: oneLine, words: ['zz'], git, readBlob: () => expect.unreachable() });
  expect(r.ok).toBe(false);
  expect(r.output).toEqual(['사진·영상·녹음 파일은 올릴 수 없어요: x/voice.m4a', '올릴 수 없는 파일이 있어 올리지 않았어요']);
  expect(calls.filter((c) => c[0] === 'cat-file').map((c) => c[2])).toEqual(['b1']);
});

test('범위 안 모든 커밋의 트리를 본다: 중간 커밋에만 있던 사진과 메타데이터 PNG도 막고, 같은 PNG는 한 번만 읽는다', () => {
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const chunk = (type, len = 0) => [0, 0, 0, len, ...Buffer.from(type, 'latin1'), ...Array(len).fill(0), 0, 0, 0, 0];
  const clean = Buffer.from([...PNG, ...chunk('IHDR', 13), ...chunk('IDAT', 2), ...chunk('IEND')]);
  const meta = Buffer.from([...PNG, ...chunk('IHDR', 13), ...chunk('tEXt', 3), ...chunk('IEND')]);
  const pngs = { p1: clean, p2: meta };
  const read = [];
  const git = fakeGit(
    {
      [A]: { message: 'm', files: { 'public/icons/i.png': 'p1', 'a.js': 'b1' } },
      [B]: { message: 'm', files: { 'public/icons/i.png': 'p1', 'public/assets/drawings/d.png': 'p2', 'x/IMG_1.HEIC': 'h1' } },
    },
    { b1: 'x' },
  );
  const r = scanPush({
    lines: oneLine,
    words: ['zz'],
    git,
    readBlob: (blob) => {
      read.push(blob);
      return pngs[blob];
    },
  });
  expect(r.ok).toBe(false);
  expect(r.output).toEqual([
    'PNG에 메타데이터가 있어요: public/assets/drawings/d.png',
    '사진·영상·녹음 파일은 올릴 수 없어요: x/IMG_1.HEIC',
    '올릴 수 없는 파일이 있어 올리지 않았어요',
  ]);
  expect(read).toEqual(['p1', 'p2']);
});

test('push 줄이 없으면 검사할 커밋 없음', () => {
  const r = scanPush({ lines: [], words: ['zz'], git: () => '' });
  expect(r).toEqual({ ok: true, commits: 0, files: 0, output: ['검사할 커밋 없음'] });
});

test('금지어가 0개면 막는다', () => {
  const r = scanPush({ lines: oneLine, words: [], git: () => '' });
  expect(r).toEqual({ ok: false, output: ['금지어 목록이 비어 있어 올릴 수 없어요: private/blocklist.txt를 채워 주세요'] });
});

test('깨끗하면 통과 문구', () => {
  const git = fakeGit({ [A]: { message: 'm', files: { 'a.js': 'b1' } } }, { b1: 'x' });
  const r = scanPush({ lines: oneLine, words: ['zz', 'yy'], git });
  expect(r).toEqual({ ok: true, commits: 1, files: 1, output: ['금지어 2개로 커밋 1개, 파일 1개 검사: 통과'] });
});

// 진짜 git 저장소로 스크립트를 실행하는 통합 시험
test('실제 저장소: 걸리면 1, 깨끗하면 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-prepush-'));
  try {
    const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...a], { cwd: dir, encoding: 'utf8' }).trim();
    git('init', '-q');
    git('config', 'core.autocrlf', 'false');
    writeFileSync(join(dir, 'a.txt'), '첫째 줄\n');
    git('add', '.');
    git('commit', '-q', '-m', 'one');
    writeFileSync(join(dir, 'b.txt'), '안녕\n비밀단어xyz\n');
    git('add', '.');
    git('commit', '-q', '-m', 'two');
    const head = git('rev-parse', 'HEAD');
    const list = join(dir, '..', `wg-list-${Date.now()}.txt`);
    const script = resolve('tools/hooks/pre-push.mjs');
    const run = (word) => {
      writeFileSync(list, `${word}\n`);
      return spawnSync('node', [script], {
        cwd: dir,
        input: `refs/heads/main ${head} refs/heads/main ${Z}\n`,
        env: { ...process.env, WG_BLOCKLIST: list },
        encoding: 'utf8',
      });
    };
    const hit = run('비밀단어xyz');
    expect(hit.status).toBe(1);
    expect(hit.stdout).toContain(`${head.slice(0, 7)} b.txt:2 비밀단어xyz`);
    const clean = run('zzqxv');
    expect(clean.status).toBe(0);
    expect(clean.stdout).toContain('금지어 1개로 커밋 2개, 파일 2개 검사: 통과');
    rmSync(list, { force: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// 링크(junction)로 경로가 달라져도 훅 진입 파일이 항상 검사를 돈다
function viaLink(entry, env) {
  const dir = mkdtempSync(join(tmpdir(), 'wg-link-'));
  const link = join(dir, 'repo');
  const list = join(dir, 'empty.txt');
  try {
    symlinkSync(resolve('.'), link, 'junction');
    writeFileSync(list, '');
    return spawnSync('node', [join(link, 'tools', 'hooks', entry)], {
      cwd: resolve('.'),
      input: '',
      env: { ...process.env, ...env, WG_BLOCKLIST: list },
      encoding: 'utf8',
    });
  } finally {
    // 링크 자체만 먼저 지운다 (재귀 삭제가 저장소 안으로 따라 들어가지 않게)
    if (existsSync(link)) unlinkSync(link);
    rmSync(dir, { recursive: true, force: true });
  }
}

test('링크 경로로 pre-push를 실행해도 빈 목록이면 막는다', () => {
  const r = viaLink('pre-push.mjs');
  expect(r.status).toBe(1);
  expect(r.stdout).toContain('금지어 목록이 비어 있어 올릴 수 없어요');
});

test('링크 경로로 pre-commit을 실행해도 경고가 나온다', () => {
  const r = viaLink('pre-commit.mjs');
  expect(r.status).toBe(0);
  expect(r.stdout).toContain('금지어 0개');
});
