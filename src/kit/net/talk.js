import { playerOf } from '../players.js';
import './talk.css';

/**
 * 각자 폰 대화. 글자를 치는 칸은 없고, 정해진 문구·이모지의 번호만 주고받는다(안전 규칙: 자유 글 입력 없음).
 * 받는 쪽은 번호를 이 목록에서 다시 찾아 보여 주므로 다른 글자는 화면에 나올 수 없다.
 * 'who'로 서로의 별명 조합(동물·색 번호)만 알려 준다.
 */

export const PHRASES = ['안녕!', '잘 부탁해!', '잘했어!', '아깝다!', '한 판 더?', '잠깐만!', '고마워!', '재밌었어!'];
export const EMOJIS = ['👍', '😆', '😮', '😅', '🎉', '❤️'];
export const SAYINGS = [...PHRASES, ...EMOJIS];

export const SEND_GAP = 1500;
export const SHOW_GAP = 800;
const SHOW_MS = 2600;

/** {t:'say', i} → 보여 줄 문구. 목록에 없는 번호면 null */
export function readSay(msg) {
  return Number.isInteger(msg?.i) && msg.i >= 0 && msg.i < SAYINGS.length ? SAYINGS[msg.i] : null;
}

/** {t:'who', a, c} → 별명. 범위 밖이면 null */
export function readWho(msg) {
  return playerOf(msg?.a, msg?.c);
}

const PANEL_HTML =
  '<div class="tk-phrases"></div><div class="tk-emojis"></div>';

/**
 * root: 화면 층(#ui). me: 내 별명 또는 null. now: 시각 함수(시험용)
 * 대화 버튼은 게임 화면과 결과 화면 위에 늘 떠 있다.
 */
export function createTalk(root, room, { me = null, now = () => performance.now() } = {}) {
  let friend = null;
  let lastSent = -Infinity;
  let lastShown = -Infinity;
  let bubbleTimer = 0;
  let answered = false;

  const wrap = document.createElement('div');
  wrap.className = 'tk-wrap';
  const btn = document.createElement('button');
  btn.className = 'tk-btn';
  btn.textContent = '💬';
  const panel = document.createElement('div');
  panel.className = 'tk-panel off';
  panel.innerHTML = PANEL_HTML;
  const bubble = document.createElement('div');
  bubble.className = 'tk-bubble off';
  wrap.append(btn, panel);
  root.append(wrap, bubble);

  const addButton = (box, i, cls) => {
    const b = document.createElement('button');
    b.className = cls;
    b.dataset.i = String(i);
    b.textContent = SAYINGS[i];
    box.append(b);
  };
  PHRASES.forEach((_, i) => addButton(panel.querySelector('.tk-phrases'), i, 'tk-say'));
  EMOJIS.forEach((_, j) => addButton(panel.querySelector('.tk-emojis'), PHRASES.length + j, 'tk-say tk-emoji'));

  function show(who, text, mine) {
    bubble.replaceChildren();
    const name = document.createElement('span');
    name.className = 'tk-who';
    name.textContent = who ? `${who.emoji} ${who.name}` : mine ? '나' : '친구';
    const said = document.createElement('span');
    said.className = 'tk-said';
    said.textContent = text;
    bubble.append(name, said);
    bubble.classList.toggle('mine', mine);
    bubble.classList.remove('off');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.add('off'), SHOW_MS);
  }

  const onButton = (e) => {
    e.stopPropagation();
    panel.classList.toggle('off');
  };
  const onPanel = (e) => {
    e.stopPropagation();
    const b = e.target?.closest?.('[data-i]');
    if (!b) return;
    const t = now();
    if (t - lastSent < SEND_GAP) return;
    lastSent = t;
    const i = Number(b.dataset.i);
    room.send({ t: 'say', i });
    panel.classList.add('off');
    show(me, SAYINGS[i], true);
  };
  btn.addEventListener('click', onButton);
  panel.addEventListener('click', onPanel);
  // 터치가 게임 화면으로 새지 않게 막는다
  for (const ev of ['pointerdown', 'touchstart']) wrap.addEventListener(ev, (e) => e.stopPropagation());

  const off = room.onMessage((msg) => {
    if (msg.t === 'who') {
      friend = readWho(msg) ?? friend;
      // 내가 먼저 보낸 인사를 친구가 못 받았을 수 있어 한 번만 되돌려 보낸다
      if (me && !answered) {
        answered = true;
        room.send({ t: 'who', a: me.a, c: me.c });
      }
    } else if (msg.t === 'say') {
      const text = readSay(msg);
      const t = now();
      if (text === null || t - lastShown < SHOW_GAP) return;
      lastShown = t;
      show(friend, text, false);
    }
  });
  if (me) room.send({ t: 'who', a: me.a, c: me.c });

  return {
    friend: () => friend,
    dispose() {
      off();
      clearTimeout(bubbleTimer);
      btn.removeEventListener('click', onButton);
      panel.removeEventListener('click', onPanel);
      wrap.remove();
      bubble.remove();
    },
  };
}
