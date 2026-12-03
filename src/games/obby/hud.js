import './obby.css';

/** 초 → "0:42.3" (0.1초 아래는 버린다) */
export function formatTime(sec) {
  const tenths = Number.isFinite(sec) && sec > 0 ? Math.floor(sec * 10 + 1e-6) : 0;
  const m = Math.floor(tenths / 600);
  const rest = tenths - m * 600;
  return `${m}:${String(Math.floor(rest / 10)).padStart(2, '0')}.${rest % 10}`;
}

/**
 * 골인 기록 정리. 보이는 값(0.1초 단위)으로 비교하고, 신기록이면 save(값)를 부른다.
 * 저장이 실패하거나 예외가 나도 멈추지 않고, 이번 판에서 본 최고 기록은 메모리에 남긴다.
 */
export function recordResult(time, prevBest, save) {
  const shown = Math.floor(time * 10 + 1e-6) / 10;
  const record = prevBest === null || prevBest === undefined || shown < prevBest;
  if (record) {
    try {
      save(shown);
    } catch {
      // 저장 공간을 못 써도 게임은 계속된다
    }
  }
  return { shown, record, best: record ? shown : prevBest };
}

// 고정 문자열만 innerHTML로 넣고, 바뀌는 값은 textContent와 style로 쓴다
const HUD_HTML =
  '<div class="ob-fade"></div>' +
  '<div class="ob-timer wg-big">0:00.0</div>' +
  '<div class="ob-center off"><div class="ob-banner wg-big"></div></div>';

const RESULT_HTML =
  '<p class="wg-big wg-title">골인!</p><p class="ob-time"></p><p class="ob-record"></p>' +
  '<div class="wg-choices"><button class="wg-choice" data-act="again">다시 하기</button>' +
  '<button class="wg-choice ghost" data-act="hub">허브로</button></div>';

/** best: 저장된 최고 기록(초) 또는 null. save: 신기록을 저장하는 함수(storage.setBest) */
export function createHud(ui, { sound, best, save }) {
  const el = ui.hud(HUD_HTML);
  el.classList.add('ob-hud');
  const timer = el.querySelector('.ob-timer');
  const fadeEl = el.querySelector('.ob-fade');
  const center = el.querySelector('.ob-center');
  const banner = el.querySelector('.ob-banner');
  let shownTime = '';
  let shownDark = -1;
  let bestNow = best;

  return {
    update(state) {
      const t = formatTime(state.time);
      if (t !== shownTime) {
        shownTime = t;
        timer.textContent = t;
      }
    },
    fade(dark) {
      const d = Math.round(dark * 100) / 100;
      if (d === shownDark) return;
      shownDark = d;
      fadeEl.style.opacity = String(d);
    },
    banner(text) {
      center.classList.remove('off');
      banner.textContent = text;
      banner.classList.remove('pop');
      void banner.offsetWidth;
      banner.classList.add('pop');
    },
    hideBanner() {
      center.classList.add('off');
    },
    showResult(time, { onAgain, onExit }) {
      center.classList.add('off');
      const r = recordResult(time, bestNow, save);
      bestNow = r.best;
      const box = ui.show(RESULT_HTML);
      box.querySelector('.ob-time').textContent = formatTime(r.shown);
      const rec = box.querySelector('.ob-record');
      rec.textContent = r.record ? '신기록!' : `최고 ${formatTime(r.best)}`;
      rec.classList.toggle('new', r.record);
      box.querySelector('[data-act="again"]').addEventListener('click', () => {
        sound.play('obby-click');
        onAgain();
      });
      box.querySelector('[data-act="hub"]').addEventListener('click', () => {
        sound.play('obby-click');
        onExit();
      });
    },
    reset() {
      center.classList.add('off');
      shownTime = '';
    },
    dispose() {
      el.classList.remove('ob-hud');
      el.replaceChildren();
    },
  };
}
