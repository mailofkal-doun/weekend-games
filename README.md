# 게임 허브

3D 웹 게임 모음 앱(PWA). 허브 화면에서 게임을 골라 실행한다.

## 실행

```
npm install
npm run dev      # 개발 서버
npm test         # 테스트
npm run build    # dist 폴더로 빌드
```

`npm install` 때 금지어 검사 훅 두 개(commit 전, push 전)가 설치된다. push 전 검사는 목록이 비어 있으면 push를 막는다.

## 직전 버전으로 되돌리기

1. `git log --oneline -5`로 되돌릴 commit을 찾는다.
2. `git revert --no-edit <commit>` — 기록을 지우지 않고 되돌리는 commit을 새로 만든다. force push는 하지 않는다.
3. package.json version의 patch를 올리고 제작 기록에 되돌림 항목을 넣은 뒤, "배포" 승인을 받고 push한다.
4. Actions가 테스트와 빌드를 거쳐 Pages에 다시 올린다(1~2분). 폰에서는 앱을 완전히 닫았다가 다시 열면 바뀐다.

급할 때: 저장소 Actions 탭에서 직전에 성공한 "Deploy to GitHub Pages" 실행을 열고 Re-run all jobs를 누른다. 그 commit 기준으로 다시 빌드한다(원래 실행 뒤 30일 안에만 된다). main은 그대로라 다음 push 때 다시 덮어쓴다.
