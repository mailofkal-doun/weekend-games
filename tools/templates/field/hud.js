import './style.css';

/** 남은 초 → "0:23" (올림: 0.2초 남아도 0:01) */
export function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec - 1e-6));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const bestText = (best) => (best === null ? '기록 없음' : `최고 ${best}`);

// 고정 문자열만 innerHTML로 넣고, 바뀌는 값은 textContent로 쓴다
const HUD_HTML =
  '<div class="__GAME_ID__-top">' +
  '<span class="__GAME_ID__-pill __GAME_ID__-time"></span>' +
  '<span class="__GAME_ID__-pill __GAME_ID__-score"></span>' +
  '<span class="__GAME_ID__-pill __GAME_ID__-best"></span>' +
  '</div>' +
  '<div class="__GAME_ID__-center __GAME_ID__-off"><div class="__GAME_ID__-banner wg-big"></div></div>';

const RESULT_HTML =
  '<p class="wg-big wg-title"></p><p class="__GAME_ID__-record"></p>' +
  '<div class="wg-choices"><button class="wg-choice" data-act="again">다시 하기</button>' +
  '<button class="wg-choice ghost" data-act="hub">허브로</button></div>';

/** 위쪽 줄(남은 시간, 점수, 최고), 가운데 큰 글씨, 결과 화면. best: 저장된 최고 점수 또는 null */
export function createHud(ui, { sound, best }) {
  const el = ui.hud(HUD_HTML);
  el.classList.add('__GAME_ID__-hud');
  const q = (s) => el.querySelector(s);
  const timeEl = q('.__GAME_ID__-time');
  const scoreEl = q('.__GAME_ID__-score');
  const bestEl = q('.__GAME_ID__-best');
  const center = q('.__GAME_ID__-center');
  const banner = q('.__GAME_ID__-banner');
  const shown = new Map();
  let bestNow = best;

  // 글자가 바뀔 때만 DOM을 건드린다
  function set(node, text) {
    if (shown.get(node) === text) return;
    shown.set(node, text);
    node.textContent = text;
  }

  return {
    update(state) {
      set(timeEl, `남은 시간 ${formatClock(state.time)}`);
      set(scoreEl, `점수 ${state.score}`);
      set(bestEl, bestText(bestNow));
    },
    banner(text) {
      center.classList.remove('__GAME_ID__-off');
      banner.textContent = text;
      banner.classList.remove('__GAME_ID__-pop');
      void banner.offsetWidth;
      banner.classList.add('__GAME_ID__-pop');
    },
    /** record: 이번 점수가 새 최고 기록인지 */
    showResult(score, record, { onAgain, onExit }) {
      if (record) bestNow = score;
      center.classList.add('__GAME_ID__-off');
      const box = ui.show(RESULT_HTML);
      box.querySelector('.wg-title').textContent = `점수 ${score}`;
      const rec = box.querySelector('.__GAME_ID__-record');
      rec.textContent = record ? '신기록!' : bestText(bestNow);
      rec.classList.toggle('__GAME_ID__-new', record);
      box.querySelector('[data-act="again"]').addEventListener('click', () => {
        sound.play('__GAME_ID__-click');
        onAgain();
      });
      box.querySelector('[data-act="hub"]').addEventListener('click', () => {
        sound.play('__GAME_ID__-click');
        onExit();
      });
    },
    reset() {
      center.classList.add('__GAME_ID__-off');
    },
    dispose() {
      el.classList.remove('__GAME_ID__-hud');
      el.replaceChildren();
    },
  };
}
