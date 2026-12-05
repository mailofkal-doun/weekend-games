import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { parseRoute, replaceWithHub } from './router.js';
import { createSound, wireUnlock } from './kit/sound.js';
import { showToast } from './kit/ui.js';
import { renderHub, renderLog, renderCredits } from './hub/hub.js';
import { renderPlayers, renderRank } from './hub/people.js';
import { createUpdateGate, checkWhenVisible } from './update-gate.js';

// 새 버전은 허브에서만 바로 적용하고, 게임 중이면 허브로 돌아왔을 때 적용한다
const updates = createUpdateGate({
  isHub: () => parseRoute(location.hash).name === 'hub',
  reload: () => location.reload(),
});
registerSW({
  immediate: true,
  onRegisteredSW: (url, registration) => checkWhenVisible(registration, document),
  onNeedReload: () => updates.needReload(),
});

// 앱 전체에서 소리 인스턴스는 하나. 게임에는 GameContext로 넘긴다
const sound = createSound();
wireUnlock(sound);

const app = document.querySelector('#app');
const ui = document.querySelector('#ui');
let teardown = null;
let pendingToast = null;

/** 허브로 돌아간다. 안내 문구가 있으면 허브를 그린 뒤 띄운다. */
function goHub(message) {
  pendingToast = message ?? null;
  replaceWithHub();
}

function show() {
  try {
    teardown?.();
  } catch (e) {
    console.error(e);
  } finally {
    teardown = null;
  }
  const route = parseRoute(location.hash);
  if (route.name === 'play') {
    // 게임 실행부(three.js 포함)는 처음 게임에 들어갈 때 받는다. 그 사이 떠나면 띄우지 않는다
    let left = false;
    let stop = null;
    teardown = () => {
      left = true;
      stop?.();
    };
    import('./play.js')
      .then(({ mountPlay }) => {
        if (!left) stop = mountPlay(route, { appEl: app, uiEl: ui, sound, goHub });
      })
      .catch(() => {
        if (!left) goHub('게임을 불러오지 못했어요');
      });
    return;
  }
  if (route.name === 'log') renderLog(ui);
  else if (route.name === 'credits') renderCredits(ui);
  else if (route.name === 'rank') renderRank(ui);
  else if (route.name === 'players') renderPlayers(ui);
  else renderHub(ui);
  if (pendingToast) {
    showToast(ui, pendingToast, 2000);
    pendingToast = null;
  }
  if (route.name === 'hub') updates.hubShown();
}

window.addEventListener('hashchange', show);
show();
