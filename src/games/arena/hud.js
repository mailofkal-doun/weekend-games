import './arena.css';
import { ARENA } from './rules.js';

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const who01 = (w) => (w === 1 ? 1 : 0);

export function playerLabels(mode) {
  return mode === 'solo' ? ['1P', '컴퓨터'] : ['1P', '2P'];
}

export function hpPercent(hp) {
  return Math.max(0, Math.min(100, (num(hp) * 100) / ARENA.hp));
}

export function scoreText(score) {
  const s = (v) => Math.max(0, Math.floor(num(v)));
  return `${s(score?.[0])} : ${s(score?.[1])}`;
}

/** 카운트다운 중이면 '3', '2', '1', 아니면 null */
export function countdownLabel(state) {
  if (state.phase !== 'countdown') return null;
  const t = Number(state.phaseTime);
  if (!Number.isFinite(t)) return null;
  return String(Math.min(9, Math.max(1, Math.ceil(t))));
}

/**
 * 한 프레임 이벤트에서 탈락 안내 줄들을 만든다. 줄마다 차례로 큰 글씨로 띄운다. 탈락이 없으면 null.
 * round는 탈락이 난 라운드(다음 라운드는 +1).
 */
export function eventBanner(events, labels, round) {
  if (!events.some((e) => e.type === 'ko')) return null;
  const match = events.find((e) => e.type === 'match');
  const scored = events.find((e) => e.type === 'round');
  if (match) return ['탈락!', `${labels[who01(match.who)]} 최종 승리!`];
  if (!scored) return ['탈락!'];
  const next = Math.max(1, Math.floor(num(round))) + 1;
  return ['탈락!', `${labels[who01(scored.who)]} 득점!`, `${next}라운드`];
}

// 고정 문자열만 innerHTML로 넣고, 바뀌는 값은 textContent와 style로 쓴다
const HUD_HTML =
  '<div class="ar-top">' +
  '<div class="ar-side ar-p0"><span class="ar-name"></span><div class="ar-bar"><i class="ar-ghost"></i><i class="ar-fill"></i></div></div>' +
  '<div class="ar-mid"><div class="ar-score wg-big"></div><div class="ar-round"></div></div>' +
  '<div class="ar-side ar-p1"><div class="ar-bar"><i class="ar-ghost"></i><i class="ar-fill"></i></div><span class="ar-name"></span></div>' +
  '</div>' +
  '<div class="ar-center off"><div class="ar-big wg-big"></div><div class="ar-sub"></div></div>';

const RESULT_HTML =
  '<p class="wg-big wg-title"></p><p class="ar-result-sub"></p>' +
  '<div class="wg-choices"><button class="wg-choice" data-act="again">다시 하기</button>' +
  '<button class="wg-choice ghost" data-act="hub">허브로</button></div>';

const HINT = {
  solo: '왼쪽을 밀어 움직이고, 발사를 꾹!',
  local2p: '각자 자기 쪽 화면을 써요',
};

const GO_TIME = 0.7;
// 라운드 사이 2초(ARENA.roundOverTime) 안에 세 줄이 다 지나가게 한 줄 0.65초
const LINE_TIME = 0.65;
const BANNER_MIN = 1.8;

export function createHud(ui, { mode, sound }) {
  const labels = playerLabels(mode);
  const el = ui.hud(HUD_HTML);
  el.classList.add('ar-hud');
  const q = (s) => el.querySelector(s);
  const sides = [q('.ar-p0'), q('.ar-p1')].map((side, i) => {
    side.querySelector('.ar-name').textContent = labels[i];
    return { bar: side.querySelector('.ar-bar'), fill: side.querySelector('.ar-fill'), ghost: side.querySelector('.ar-ghost'), pct: -1 };
  });
  const scoreEl = q('.ar-score');
  const roundEl = q('.ar-round');
  const center = q('.ar-center');
  const bigEl = q('.ar-big');
  const subEl = q('.ar-sub');

  let prevPhase = null;
  let goT = 0;
  let lines = null;
  let bannerT = 0;
  let bannerLen = 0;
  const shown = { score: '', round: '', big: null, sub: null };

  function setText(node, key, text) {
    if (shown[key] === text) return false;
    shown[key] = text;
    node.textContent = text;
    return true;
  }

  function setCenter(big, sub) {
    if (big === null) {
      center.classList.add('off');
      shown.big = null;
      return;
    }
    center.classList.remove('off');
    if (setText(bigEl, 'big', big)) {
      bigEl.classList.remove('pop');
      void bigEl.offsetWidth;
      bigEl.classList.add('pop');
    }
    setText(subEl, 'sub', sub);
  }

  function update(state, dt) {
    state.players.forEach((p, i) => {
      const pct = Math.round(hpPercent(p.hp));
      const s = sides[i];
      if (pct === s.pct) return;
      s.pct = pct;
      s.fill.style.width = `${pct}%`;
      s.ghost.style.width = `${pct}%`;
      s.bar.classList.toggle('low', pct > 0 && pct <= 30);
    });
    setText(scoreEl, 'score', scoreText(state.score));
    const round = Math.max(1, Math.floor(num(state.round)));
    setText(roundEl, 'round', `${round}라운드`);

    if (prevPhase === 'countdown' && state.phase === 'fight') {
      goT = GO_TIME;
      sound.play('arena-go', { volume: 0.6 });
    }
    prevPhase = state.phase;
    goT = Math.max(0, goT - dt);
    bannerT = Math.max(0, bannerT - dt);

    const count = countdownLabel(state);
    if (count) {
      if (shown.big !== count) sound.play('arena-tick', { volume: 0.7 });
      setCenter(count, round === 1 ? HINT[mode] ?? '' : '');
    } else if (goT > 0) setCenter('시작!', '');
    else if (bannerT > 0) {
      const i = Math.min(lines.length - 1, Math.floor((bannerLen - bannerT) / LINE_TIME));
      setCenter(lines[i], '');
    } else setCenter(null);
  }

  return {
    update,
    showEvents(events, round) {
      const b = eventBanner(events, labels, round);
      if (!b) return;
      lines = b;
      bannerLen = Math.max(BANNER_MIN, b.length * LINE_TIME);
      bannerT = bannerLen;
    },
    showResult(state, { onAgain, onExit }) {
      bannerT = 0;
      setCenter(null);
      const w = who01(state.winner);
      const box = ui.show(RESULT_HTML);
      box.querySelector('.wg-title').textContent = `${labels[w]} 승리!`;
      box.querySelector('.ar-result-sub').textContent = mode === 'solo' && w === 1 ? '다시 도전해 볼까요?' : scoreText(state.score);
      box.querySelector('[data-act="again"]').addEventListener('click', () => {
        sound.play('arena-click');
        onAgain();
      });
      box.querySelector('[data-act="hub"]').addEventListener('click', () => {
        sound.play('arena-click');
        onExit();
      });
    },
    reset() {
      prevPhase = null;
      goT = 0;
      bannerT = 0;
      setCenter(null);
    },
    dispose() {
      el.classList.remove('ar-hud');
      el.replaceChildren();
    },
  };
}
