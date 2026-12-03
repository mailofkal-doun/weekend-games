import { test, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hookWarning, installHooks, readHooksPath } from '../tools/install-hooks-lib.mjs';

const temps = [];
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-hooks-'));
  temps.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('hookWarning: .git이 없거나 core.hooksPath가 있으면 경고, 아니면 null', () => {
  expect(hookWarning({ hasGitDir: false, hooksPath: '' })).toContain('.git 폴더가 없어');
  const set = hookWarning({ hasGitDir: true, hooksPath: '.husky' });
  expect(set).toContain('core.hooksPath(.husky)');
  expect(set).toContain('훅이 돌지 않아요');
  expect(hookWarning({ hasGitDir: true, hooksPath: '' })).toBe(null);
});

test('installHooks: .git 폴더가 없으면 아무것도 쓰지 않고 경고', () => {
  const root = tempRoot();
  expect(installHooks(root, { hooksPath: () => '' })).toContain('.git 폴더가 없어');
  expect(existsSync(join(root, '.git'))).toBe(false);
});

test('installHooks: 훅 두 개를 쓰고, 가짜 git 설정에 core.hooksPath가 있으면 경고', () => {
  const root = tempRoot();
  mkdirSync(join(root, '.git'));
  expect(installHooks(root, { hooksPath: () => '' })).toBe(null);
  expect(readFileSync(join(root, '.git', 'hooks', 'pre-commit'), 'utf8')).toBe('#!/bin/sh\nnode tools/hooks/pre-commit.mjs\n');
  expect(readFileSync(join(root, '.git', 'hooks', 'pre-push'), 'utf8')).toBe('#!/bin/sh\nnode tools/hooks/pre-push.mjs\n');
  const asked = [];
  const warning = installHooks(root, {
    hooksPath: (r) => {
      asked.push(r);
      return 'C:/hooks';
    },
  });
  expect(asked).toEqual([root]);
  expect(warning).toContain('core.hooksPath(C:/hooks)');
});

test('실제 git: 임시 저장소에 core.hooksPath를 넣으면 읽어서 경고한다', () => {
  const root = tempRoot();
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['config', 'core.hooksPath', 'fake-hooks'], { cwd: root });
  expect(readHooksPath(root)).toBe('fake-hooks');
  expect(installHooks(root)).toContain('core.hooksPath(fake-hooks)');
  expect(existsSync(join(root, '.git', 'hooks', 'pre-commit'))).toBe(true);
});
