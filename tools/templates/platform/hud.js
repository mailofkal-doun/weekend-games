import './style.css';

/** 초 → "0:42.3" (0.1초 아래는 버린다) */
export function formatTime(sec) {
  const tenths = Number.isFinite(sec) && sec > 0 ? Math.floor(sec * 10 + 1e-6) : 0;
  const m = Math.floor(tenths / 600);
  const rest = tenths - m * 600;
  return `${m}:${String(Math.floor(rest / 10)).padStart(2, '0')}.${rest % 10}`;
}

const bestText = (best) => (best === null ? '기록 없음' : `최고 ${formatTime(best)}`);

// 고정 문자열만 innerHTML로 넣고, 바뀌는 값은 textContent로 쓴다
const HUD_HTML =
  '<div class="__GAME_ID__-top">' +
  '<span class="__GAME_ID__-pill __GAME_ID__-time"></span>' +
  '<span class="__GAME_ID__-pill __GAME_ID__-best"></span>' +
  '</div>' +
  '<div class="__GAME_ID__-center __GAME_ID__-off"><div class="__GAME_ID__-banner wg-big"></div></div>';

const RESULT_HTML =
  '<p class="wg-big wg-title">골인!</p><p class="__GAME_ID__-result-time"></p><p class="__GAME_ID__-record"></p>' +
  '<div class="wg-choices"><button class="wg-choice" data-act="again">다시 하기</button>' +
  '<button class="wg-choice ghost" data-act="hub">허브로</button></div>';

/** 위쪽 줄(시간, 최고), 가운데 큰 글씨, 결과 화면. best: 저장된 최고 기록(초) 또는 null */
export function createHud(ui, { sound, best }) {
  const el = ui.hud(HUD_HTML);
  el.classList.add('__GAME_ID__-hud');
  const q = (s) => el.querySelector(s);
  const timeEl = q('.__GAME_ID__-time');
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
      set(timeEl, formatTime(state.time));
      set(bestEl, bestText(bestNow));
    },
    banner(text) {
      center.classList.remove('__GAME_ID__-off');
      banner.textContent = text;
      banner.classList.remove('__GAME_ID__-pop');
      void banner.offsetWidth;
      banner.classList.add('__GAME_ID__-pop');
    },
    /** time: 골인 시간(초), record: 새 최고 기록인지 */
    showResult(time, record, { onAgain, onExit }) {
      if (record) bestNow = time;
      center.classList.add('__GAME_ID__-off');
      const box = ui.show(RESULT_HTML);
      box.querySelector('.__GAME_ID__-result-time').textContent = formatTime(time);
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
