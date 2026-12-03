import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileProblem, findHits, isSkippedContentPath, loadBlocklist } from './privacy-check.mjs';

const BINARY_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.ico', '.glb', '.gltf', '.bin', '.ogg', '.mp3', '.wav', '.ttf', '.woff', '.woff2', '.wasm']);
const ZERO = /^0+$/;

export function parsePushLines(text) {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => {
      const [localRef, localSha, remoteRef, remoteSha] = l.trim().split(/\s+/);
      return { localRef, localSha, remoteRef, remoteSha };
    });
}

export function rangeArgs({ localSha, remoteSha }) {
  if (ZERO.test(localSha)) return null;
  if (ZERO.test(remoteSha)) return [localSha];
  return [`${remoteSha}..${localSha}`];
}

export function isBinaryPath(path) {
  return BINARY_EXT.has(extname(path).toLowerCase());
}

// git(args) -> stdout(글), readBlob(blobId) -> 바이트(정해진 폴더의 PNG만 읽는다)는 밖에서 넣어 준다 (시험에서는 가짜)
export function scanPush({ lines, words, git, readBlob }) {
  if (words.length === 0) {
    return { ok: false, output: ['금지어 목록이 비어 있어 올릴 수 없어요: private/blocklist.txt를 채워 주세요'] };
  }
  if (lines.length === 0) return { ok: true, commits: 0, files: 0, output: ['검사할 커밋 없음'] };
  const commits = new Set();
  for (const line of lines) {
    const range = rangeArgs(line);
    if (!range) continue;
    for (const sha of git(['rev-list', ...range]).split(/\r?\n/).filter(Boolean)) commits.add(sha);
  }

  const output = [];
  const problems = new Set();
  const seenBlobs = new Set();
  const pngBytes = new Map();
  const readPng = (blob) => {
    if (!pngBytes.has(blob)) pngBytes.set(blob, readBlob(blob));
    return pngBytes.get(blob);
  };
  for (const sha of commits) {
    const short = sha.slice(0, 7);
    const message = git(['log', '-1', '--format=%B', sha]);
    for (const word of new Set(findHits(message, words).map((h) => h.word))) output.push(`${short} 커밋메시지 ${word}`);
    const who = git(['log', '-1', '--format=%an%n%ae%n%cn%n%ce', sha]);
    for (const word of new Set(findHits(who, words).map((h) => h.word))) output.push(`${short} 작성자 ${word}`);
    for (const entry of git(['ls-tree', '-r', sha]).split(/\r?\n/).filter(Boolean)) {
      const tab = entry.indexOf('\t');
      const blob = entry.slice(0, tab).split(' ')[2];
      const path = entry.slice(tab + 1);
      for (const word of new Set(findHits(path, words).map((h) => h.word))) output.push(`${short} 파일이름 ${word}`);
      // 범위 안 모든 커밋의 트리를 본다. 중간 커밋에만 있던 사진도 push되면 공개된다
      const problem = fileProblem(path, () => readPng(blob));
      if (problem) {
        problems.add(problem);
        continue;
      }
      if (isBinaryPath(path) || isSkippedContentPath(path) || seenBlobs.has(blob)) continue;
      seenBlobs.add(blob);
      for (const hit of findHits(git(['cat-file', 'blob', blob]), words)) output.push(`${short} ${path}:${hit.line} ${hit.word}`);
    }
  }

  if (output.length > 0 || problems.size > 0) {
    const tail = [];
    if (output.length > 0) tail.push('금지어가 있어 올리지 않았어요');
    if (problems.size > 0) tail.push('올릴 수 없는 파일이 있어 올리지 않았어요');
    return { ok: false, commits: commits.size, files: seenBlobs.size, output: [...output, ...problems, ...tail] };
  }
  return {
    ok: true,
    commits: commits.size,
    files: seenBlobs.size,
    output: [`금지어 ${words.length}개로 커밋 ${commits.size}개, 파일 ${seenBlobs.size}개 검사: 통과`],
  };
}

export function main() {
  const root = resolve(fileURLToPath(import.meta.url), '..', '..');
  const listPath = process.env.WG_BLOCKLIST || resolve(root, '..', 'private', 'blocklist.txt');
  if (!existsSync(listPath)) {
    console.log('금지어 목록 파일이 없어 올릴 수 없어요: private/blocklist.txt');
    process.exit(1);
  }
  const words = loadBlocklist(readFileSync(listPath, 'utf8'));
  const git = (args) =>
    execFileSync('git', ['-c', 'core.quotepath=false', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const readBlob = (blob) => execFileSync('git', ['cat-file', 'blob', blob], { maxBuffer: 64 * 1024 * 1024 });
  const result = scanPush({ lines: parsePushLines(readFileSync(0, 'utf8')), words, git, readBlob });
  for (const line of result.output) console.log(line);
  process.exit(result.ok ? 0 : 1);
}
