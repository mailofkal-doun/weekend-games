import {
  CUP_RULES, CUP_CLOCKS, CUP_MIN, CUP_MAX, createCup, slotOf, isBye, matchPlayers, playableMatches, setWinner, undoLast,
  champion, roundName, saveCup, loadCup, clearCup,
} from './cup.js';
import { loadPlayers, playerById } from '../../kit/players.js';
import './cup.css';

/**
 * 토너먼트 화면. innerHTML에는 고정 문자열과 별명 번호(숫자.숫자, players.js가 검사한 값)만 들어가고,
 * 별명 같은 바뀌는 글자는 textContent로 쓴다. 글자 입력칸은 없다.
 */

const clockLabel = (c) => (c === 0 ? '제한 없음' : `${c}분`);

const setupHtml = (list) =>
  '<div class="cp-setup">' +
  '<p class="wg-big cp-head">토너먼트</p>' +
  '<div class="cp-row"><p class="cp-label">규칙</p>' +
  `<div class="wg-choices">${Object.entries(CUP_RULES)
    .map(([k, name]) => `<button class="wg-choice ghost" data-act="rule" data-key="${k}">${name}</button>`)
    .join('')}</div></div>` +
  '<div class="cp-row"><p class="cp-label">한 사람 시간</p>' +
  `<div class="wg-choices">${CUP_CLOCKS.map((c) => `<button class="wg-choice ghost" data-act="clock" data-key="${c}">${clockLabel(c)}</button>`).join('')}</div></div>` +
  '<p class="cp-label cp-count"></p>' +
  `<div class="cp-roster">${list.map((p) => `<button class="cp-chip" data-act="who" data-id="${p.id}"></button>`).join('')}</div>` +
  '<div class="wg-choices"><button class="wg-choice" data-act="draw">추첨하기</button>' +
  '<button class="wg-choice ghost" data-act="exit">허브로</button></div>' +
  '</div>';

const cardHtml = (m) =>
  `<button class="cp-card" data-act="match" data-m="${m}">` +
  `<span class="cp-p" data-p="${m}-0"></span><span class="cp-p" data-p="${m}-1"></span></button>`;

const colHtml = (title, ms) =>
  `<div class="cp-col"><p class="cp-coltitle">${title}</p><div class="cp-cards">${ms.map(cardHtml).join('')}</div></div>`;

const COLUMNS = {
  8: [['8강', [0, 1, 2, 3]], ['4강', [4, 5]], ['결승', [6]]],
  4: [['4강', [0, 1]], ['결승', [2]]],
};

const bracketHtml = (size) =>
  '<div class="cp-wrap"><p class="cp-info"></p>' +
  `<div class="cp-board">${COLUMNS[size].map(([t, ms]) => colHtml(t, ms)).join('')}</div>` +
  '<div class="cp-foot">' +
  '<button class="wg-choice ghost" data-act="undo">되돌리기</button>' +
  '<button class="wg-choice ghost" data-act="again">새 토너먼트</button>' +
  '<button class="wg-choice ghost" data-act="exit">허브로</button></div></div>';

const PICK_HTML =
  '<div class="cp-pick"><p class="wg-big cp-head cp-ask"></p>' +
  '<button class="wg-choice cp-play" data-act="play">▶ 이 폰에서 두기</button>' +
  '<p class="cp-label cp-sides"></p>' +
  '<p class="cp-label cp-or">다른 폰에서 했다면 이긴 쪽을 눌러요</p>' +
  '<div class="wg-choices cp-pickrow">' +
  '<button class="wg-choice ghost cp-who" data-act="pick" data-side="0"></button>' +
  '<button class="wg-choice ghost cp-who" data-act="pick" data-side="1"></button>' +
  '<button class="wg-choice ghost" data-act="cancel">취소</button></div></div>';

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

function label(id) {
  const p = playerById(id);
  return p ? `${p.emoji} ${p.name}` : '?';
}

/** 별명을 그 별명 색으로 쓴다 */
function paint(el, id) {
  el.textContent = label(id);
  const p = playerById(id);
  if (p) el.style?.setProperty('--cp-color', p.color);
}

/**
 * ui(src/kit/ui.js) 안에 토너먼트 화면을 띄운다. 참가자는 이 폰의 허브 별명(storage의 wg:players)에서 고른다.
 * onPlay(m, [흰색 별명 번호, 검은색 별명 번호], {rules, clock}): "이 폰에서 두기"를 누르면 부른다. 끝나면 record → open으로 돌아온다.
 */
export function showCup(ui, { onExit, onPlay = null, sound = null, storage = globalThis.localStorage, rng = Math.random } = {}) {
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
    const { list } = loadPlayers(storage);
    // 처음엔 모두 참가. 9명 이상이면 아무도 안 고른 채로 시작한다
    const chosen = new Set(list.length <= CUP_MAX ? list.map((p) => p.id) : []);
    const b = screen(setupHtml(list), (act, data) => {
      if (act === 'rule') rules = data.key;
      else if (act === 'clock') clock = Number(data.key);
      else if (act === 'who') {
        if (!list.some((p) => p.id === data.id)) return;
        if (chosen.has(data.id)) chosen.delete(data.id);
        else if (chosen.size >= CUP_MAX) ui.toast(`${CUP_MAX}명까지 할 수 있어요`);
        else chosen.add(data.id);
      } else if (act === 'draw') {
        const ids = list.filter((p) => chosen.has(p.id)).map((p) => p.id);
        if (ids.length < CUP_MIN) return;
        cup = createCup({ rules, clock, ids, rng });
        saveCup(cup, storage);
        bracket();
        return;
      } else if (act === 'exit') {
        exit();
        return;
      }
      mark();
    });
    for (const p of list) paint(b.querySelector(`[data-id="${p.id}"]`), p.id);
    function mark() {
      for (const k of Object.keys(CUP_RULES)) b.querySelector(`[data-act="rule"][data-key="${k}"]`).classList.toggle('ghost', k !== rules);
      for (const c of CUP_CLOCKS) b.querySelector(`[data-act="clock"][data-key="${c}"]`).classList.toggle('ghost', c !== clock);
      for (const p of list) b.querySelector(`[data-id="${p.id}"]`).classList.toggle('on', chosen.has(p.id));
      const n = chosen.size;
      b.querySelector('.cp-count').textContent =
        list.length < CUP_MIN ? '허브 오른쪽 위에서 별명을 2개 이상 만들어요' : `참가 ${n}명${n < CUP_MIN ? ' · 2명 이상 골라요' : ''}`;
      b.querySelector('[data-act="draw"]').disabled = n < CUP_MIN;
    }
    mark();
  }

  function bracket() {
    if (!cup) {
      setup();
      return;
    }
    const b = screen(bracketHtml(cup.size), (act, data) => {
      if (act === 'match') pick(Number(data.m));
      else if (act === 'undo') {
        cup = undoLast(cup);
        saveCup(cup, storage);
        bracket();
      } else if (act === 'again') confirmReset(bracket);
      else if (act === 'exit') exit();
    });
    b.querySelector('.cp-info').textContent =
      `${CUP_RULES[cup.rules]} · ${cup.clock === 0 ? '시간 제한 없음' : `한 사람 ${cup.clock}분`} — 노란 칸을 눌러 경기해요`;
    const playable = playableMatches(cup);
    for (let m = 0; m < cup.size - 1; m++) {
      const res = cup.results[m];
      const bye = isBye(cup, m);
      const card = b.querySelector(`[data-m="${m}"]`);
      card.disabled = !playable.includes(m);
      card.classList.toggle('on', playable.includes(m));
      for (const s of [0, 1]) {
        const p = b.querySelector(`[data-p="${m}-${s}"]`);
        const who = slotOf(cup, m, s);
        if (who !== null) paint(p, who);
        else p.textContent = bye ? '부전승' : '?';
        p.classList.toggle('win', bye ? who !== null : res === s);
        p.classList.toggle('lose', bye ? who === null : res !== null && res !== s);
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
      if (act === 'play') {
        if (!onPlay) return;
        detach();
        onPlay(m, players.slice(), { rules: cup.rules, clock: cup.clock });
        return;
      }
      if (act !== 'pick') return;
      const side = Number(data.side);
      cup = setWinner(cup, m, side);
      const saved = saveCup(cup, storage);
      ui.toast(`${label(players[side])} 승리!${saved ? '' : ' (저장 안 됨)'}`);
      if (champion(cup) !== null) champ();
      else bracket();
    });
    b.querySelector('.cp-ask').textContent = `${roundName(cup, m)} 경기`;
    b.querySelector('.cp-sides').textContent = `흰색 ${label(players[0])} · 검은색 ${label(players[1])}`;
    paint(b.querySelector('[data-side="0"]'), players[0]);
    paint(b.querySelector('[data-side="1"]'), players[1]);
  }

  function champ() {
    const p = playerById(champion(cup));
    const b = screen(CHAMP_HTML, (act) => {
      if (act === 'bracket') bracket();
      else if (act === 'again') confirmReset(champ);
      else if (act === 'exit') exit();
    });
    b.querySelector('.cp-bigemoji').textContent = p?.emoji ?? '';
    const name = b.querySelector('.cp-champname');
    name.textContent = p?.name ?? '';
    if (p) name.style?.setProperty('--cp-color', p.color);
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

  function open() {
    if (!cup) setup();
    else if (champion(cup) !== null) champ();
    else bracket();
  }

  open();

  return {
    /** 이 폰에서 둔 경기 결과를 저장만 한다(화면은 그대로). 기록할 수 없는 경기면 null */
    record(m, side) {
      if (disposed || !cup || !playableMatches(cup).includes(m) || (side !== 0 && side !== 1)) return null;
      cup = setWinner(cup, m, side);
      return { saved: saveCup(cup, storage), champion: champion(cup) };
    },
    /** 대진표(우승했으면 우승 화면)를 다시 띄운다 */
    open() {
      if (!disposed) open();
    },
    dispose() {
      disposed = true;
      detach();
      ui.hide?.();
    },
  };
}
