import { ANIMALS, CUP_RULES, CUP_CLOCKS, createCup, matchPlayers, playableMatches, setWinner, undoLast, champion, roundName, saveCup, loadCup, clearCup } from './cup.js';
import './cup.css';

/**
 * 토너먼트 화면. innerHTML에는 아래 고정 문자열만 들어가고, 동물 이름 같은 바뀌는 값은 textContent로 쓴다.
 * 글자 입력칸은 없다.
 */

const clockLabel = (c) => (c === 0 ? '제한 없음' : `${c}분`);

const SETUP_HTML =
  '<div class="cp-setup">' +
  '<p class="wg-big cp-head">토너먼트</p>' +
  '<p class="cp-label">규칙</p>' +
  `<div class="wg-choices">${Object.entries(CUP_RULES)
    .map(([k, name]) => `<button class="wg-choice ghost" data-act="rule" data-key="${k}">${name}</button>`)
    .join('')}</div>` +
  '<p class="cp-label">한 사람 시간</p>' +
  `<div class="wg-choices">${CUP_CLOCKS.map((c) => `<button class="wg-choice ghost" data-act="clock" data-key="${c}">${clockLabel(c)}</button>`).join('')}</div>` +
  '<div class="wg-choices"><button class="wg-choice" data-act="draw">추첨하기</button>' +
  '<button class="wg-choice ghost" data-act="exit">허브로</button></div>' +
  '</div>';

const cardHtml = (m) =>
  `<button class="cp-card" data-act="match" data-m="${m}">` +
  `<span class="cp-p" data-p="${m}-0"></span><span class="cp-p" data-p="${m}-1"></span></button>`;

const colHtml = (title, ms) =>
  `<div class="cp-col"><p class="cp-coltitle">${title}</p><div class="cp-cards">${ms.map(cardHtml).join('')}</div></div>`;

const BRACKET_HTML =
  '<div class="cp-wrap"><p class="cp-info"></p>' +
  `<div class="cp-board">${colHtml('8강', [0, 1, 2, 3])}${colHtml('4강', [4, 5])}${colHtml('결승', [6])}</div>` +
  '<div class="cp-foot">' +
  '<button class="wg-choice ghost" data-act="undo">되돌리기</button>' +
  '<button class="wg-choice ghost" data-act="again">새 토너먼트</button>' +
  '<button class="wg-choice ghost" data-act="exit">허브로</button></div></div>';

const PICK_HTML =
  '<div class="cp-pick"><p class="wg-big cp-head cp-ask"></p>' +
  '<div class="wg-choices cp-pickrow">' +
  '<button class="wg-choice cp-who" data-act="pick" data-side="0"></button>' +
  '<button class="wg-choice cp-who" data-act="pick" data-side="1"></button></div>' +
  '<button class="wg-choice ghost" data-act="cancel">취소</button></div>';

const CHAMP_HTML =
  '<div class="cp-champ"><p class="wg-big cp-head">우승!</p>' +
  '<p class="wg-big cp-bigemoji"></p><p class="wg-big cp-champname"></p>' +
  '<div class="wg-choices">' +
  '<button class="wg-choice" data-act="bracket">대진표 보기</button>' +
  '<button class="wg-choice ghost" data-act="again">새 토너먼트</button>' +
  '<button class="wg-choice ghost" data-act="exit">허브로</button></div></div>';

const CONFIRM_HTML =
  '<div class="cp-confirm"><p class="wg-big cp-head">지금 대진표를 지우고 새로 할까요?</p>' +
  '<div class="wg-choices"><button class="wg-choice" data-act="yes">예</button>' +
  '<button class="wg-choice ghost" data-act="no">아니요</button></div></div>';

const label = (i) => `${ANIMALS[i].emoji} ${ANIMALS[i].name}`;
const FEEDERS = { 4: [0, 1], 5: [2, 3], 6: [4, 5] };

/** 경기 m의 s번 자리 선수. 앞 경기가 끝났으면 그 승자, 아직이면 null */
function slotPlayer(cup, m, s) {
  if (m < 4) return cup.order[2 * m + s];
  const f = FEEDERS[m][s];
  const r = cup.results[f];
  if (r === null) return null;
  const prev = slotPlayer(cup, f, r);
  return prev;
}

/** ui(src/kit/ui.js) 안에 토너먼트 화면을 띄운다. */
export function showCup(ui, { onExit, sound = null, storage = globalThis.localStorage, rng = Math.random } = {}) {
  let disposed = false;
  let box = null;
  let handler = null;
  let cup = loadCup(storage);

  function screen(html, onAct) {
    detach();
    box = ui.show(html);
    handler = (e) => {
      const b = e.target?.closest?.('[data-act]');
      if (disposed || !b || b.disabled) return;
      try {
        sound?.play('chess-click');
      } catch {
        // 소리가 안 나도 화면은 계속 쓴다
      }
      onAct(b.dataset.act, b.dataset);
    };
    box.addEventListener('click', handler);
    return box;
  }

  function detach() {
    if (box && handler) box.removeEventListener?.('click', handler);
    box = null;
    handler = null;
  }

  const exit = () => onExit?.();

  function setup() {
    let rules = 'standard';
    let clock = 0;
    const b = screen(SETUP_HTML, (act, data) => {
      if (act === 'rule') rules = data.key;
      else if (act === 'clock') clock = Number(data.key);
      else if (act === 'draw') {
        cup = createCup({ rules, clock, rng });
        saveCup(cup, storage);
        bracket();
        return;
      } else if (act === 'exit') {
        exit();
        return;
      }
      mark();
    });
    function mark() {
      for (const k of Object.keys(CUP_RULES)) b.querySelector(`[data-act="rule"][data-key="${k}"]`).classList.toggle('ghost', k !== rules);
      for (const c of CUP_CLOCKS) b.querySelector(`[data-act="clock"][data-key="${c}"]`).classList.toggle('ghost', c !== clock);
    }
    mark();
  }

  function bracket() {
    if (!cup) {
      setup();
      return;
    }
    const b = screen(BRACKET_HTML, (act, data) => {
      if (act === 'match') pick(Number(data.m));
      else if (act === 'undo') {
        cup = undoLast(cup);
        saveCup(cup, storage);
        bracket();
      } else if (act === 'again') confirmReset(bracket);
      else if (act === 'exit') exit();
    });
    b.querySelector('.cp-info').textContent =
      `${CUP_RULES[cup.rules]} · ${cup.clock === 0 ? '시간 제한 없음' : `한 사람 ${cup.clock}분`} — 경기하는 폰도 똑같이 맞춰요`;
    const playable = playableMatches(cup);
    for (let m = 0; m < 7; m++) {
      const res = cup.results[m];
      const card = b.querySelector(`[data-m="${m}"]`);
      card.disabled = !playable.includes(m);
      card.classList.toggle('on', playable.includes(m));
      for (const s of [0, 1]) {
        const p = b.querySelector(`[data-p="${m}-${s}"]`);
        const who = slotPlayer(cup, m, s);
        p.textContent = who === null ? '?' : label(who);
        p.classList.toggle('win', res === s);
        p.classList.toggle('lose', res !== null && res !== s);
      }
    }
    b.querySelector('[data-act="undo"]').disabled = cup.log.length === 0;
  }

  function pick(m) {
    const players = matchPlayers(cup, m);
    if (!players || cup.results[m] !== null) return;
    const b = screen(PICK_HTML, (act, data) => {
      if (act === 'cancel') {
        bracket();
        return;
      }
      if (act !== 'pick') return;
      const side = Number(data.side);
      const next = setWinner(cup, m, side);
      cup = next;
      const saved = saveCup(cup, storage);
      ui.toast(`${label(players[side])} 승리!${saved ? '' : ' (저장 안 됨)'}`);
      if (champion(cup) !== null) champ();
      else bracket();
    });
    b.querySelector('.cp-ask').textContent = `${roundName(m)} 누가 이겼나요?`;
    b.querySelector('[data-side="0"]').textContent = label(players[0]);
    b.querySelector('[data-side="1"]').textContent = label(players[1]);
  }

  function champ() {
    const w = champion(cup);
    const b = screen(CHAMP_HTML, (act) => {
      if (act === 'bracket') bracket();
      else if (act === 'again') confirmReset(champ);
      else if (act === 'exit') exit();
    });
    b.querySelector('.cp-bigemoji').textContent = ANIMALS[w].emoji;
    b.querySelector('.cp-champname').textContent = ANIMALS[w].name;
  }

  /** back: 아니요를 눌렀을 때 돌아갈 화면 */
  function confirmReset(back) {
    screen(CONFIRM_HTML, (act) => {
      if (act === 'yes') {
        clearCup(storage);
        cup = null;
        setup();
      } else if (act === 'no') back();
    });
  }

  if (!cup) setup();
  else if (champion(cup) !== null) champ();
  else bracket();

  return {
    dispose() {
      disposed = true;
      detach();
      ui.hide?.();
    },
  };
}
