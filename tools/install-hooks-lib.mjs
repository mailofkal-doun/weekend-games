import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * 훅이 돌지 않을 상황이면 한국어 경고, 괜찮으면 null.
 * hasGitDir: .git 폴더가 있는지, hooksPath: git 설정 core.hooksPath 값(없으면 빈 문자열)
 */
export function hookWarning({ hasGitDir, hooksPath }) {
  if (!hasGitDir) {
    return '경고: .git 폴더가 없어 commit·push 전 개인정보 검사 훅을 설치하지 못했어요. git clone으로 받은 폴더에서 npm install을 다시 실행하세요.';
  }
  if (hooksPath) {
    return `경고: git 설정 core.hooksPath(${hooksPath})가 있어 .git/hooks의 개인정보 검사 훅이 돌지 않아요. git config --unset core.hooksPath(전역 설정이면 --global도)로 지운 뒤 npm install을 다시 실행하세요.`;
  }
  return null;
}

/** git 설정 core.hooksPath 값. 없으면 git이 1로 끝나므로 빈 문자열 */
export function readHooksPath(root) {
  try {
    return execFileSync('git', ['config', '--get', 'core.hooksPath'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

/** .git/hooks에 commit·push 전 검사 훅을 쓰고, 훅이 돌지 않을 상황이면 경고를 돌려준다 */
export function installHooks(root, { hooksPath = readHooksPath } = {}) {
  const gitDir = resolve(root, '.git');
  const hasGitDir = existsSync(gitDir) && statSync(gitDir).isDirectory();
  if (hasGitDir) {
    const hooks = resolve(gitDir, 'hooks');
    mkdirSync(hooks, { recursive: true });
    writeFileSync(resolve(hooks, 'pre-commit'), '#!/bin/sh\nnode tools/hooks/pre-commit.mjs\n', { mode: 0o755 });
    writeFileSync(resolve(hooks, 'pre-push'), '#!/bin/sh\nnode tools/hooks/pre-push.mjs\n', { mode: 0o755 });
  }
  return hookWarning({ hasGitDir, hooksPath: hasGitDir ? hooksPath(root) : '' });
}
