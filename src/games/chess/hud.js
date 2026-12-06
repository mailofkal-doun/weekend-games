import { formatClock } from './clock.js';

/**
 * 체스 게임 중 화면: 위쪽 시계 2개와 차례 글, 오른쪽 위 메뉴, 오른쪽 아이템 버튼, 왼쪽 아래 무르기.
 * innerHTML에는 고정 문자열만 넣고, 바뀌는 값은 textContent와 class로 쓴다.
 */

export const ITEM_INFO = {
  shield: { icon: '🛡️', name: '방패', hint: '방패를 씌울 내 말을 눌러요' },
  again: { icon: '⏩', name: '한 번 더', hint: '' },
  revive: { icon: '💖', name: '부활', hint: '되살릴 칸을 눌러요' },
  swap: { icon: '🔄', name: '자리바꾸기', hint: '자리를 바꿀 내 말을 눌러요' },
};

export const PIECE_NAME = { K: '킹', Q: '퀸', R: '룩', B: '비숍', N: '나이트', P: '폰' };
const PIECE_ICON = { Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟', K: '♚' };

const HUD_HTML =
  '<div class="cs-top">' +
  '<div class="cs-clock" data-c="w"><span class="cs-dot w"></span><span class="cs-clock-name">흰색</span><span class="cs-clock-time"></span></div>' +
  '<div class="cs-turn wg-big"></div>' +
  '<div class="cs-clock" data-c="b"><span class="cs-dot b"></span><span class="cs-clock-name">검은색</span><span class="cs-clock-time"></span></div>' +
  '</div>' +
  '<button class="cs-btn cs-menu-btn" data-act="menu">메뉴</button>' +
  '<div class="cs-pick off"><span class="cs-pick-text"></span><button class="cs-btn" data-act="cancel">취소</button></div>' +
  '<div class="cs-items"></div>' +
  '<button class="cs-btn cs-undo off" data-act="undo">↶ 무르기</button>';

const ITEM_BTN = '<button class="cs-item" data-act="item"><span class="cs-item-icon"></span><span class="cs-item-name"></span></button>';

const PROMO_HTML =
  '<p class="wg-big cs-title-sm">어떤 말로 바꿀까요?</p><div class="wg-choices cs-wrap">' +
  ['Q', 'R', 'B', 'N'].map((t) => `<button class="wg-choice cs-big-choice" data-act="promo" data-t="${t}">${PIECE_ICON[t]} ${PIECE_NAME[t]}</button>`).join('') +
  '</div>';

const REVIVE_HTML = '<p class="wg-big cs-title-sm">누구를 되살릴까요?</p><div class="wg-choices cs-wrap cs-revive"></div>' +
  '<div class="wg-choices"><button class="wg-choice ghost" data-act="cancel">취소</button></div>';

const PAUSE_HTML =
  '<p class="wg-big wg-title">잠깐 멈춤</p><div class="wg-choices cs-wrap">' +
  '<button class="wg-choice" data-act="resume">계속하기</button>' +
  '<button class="wg-choice ghost" data-act="resign">기권하기</button>' +
  '<button class="wg-choice ghost" data-act="menu">처음 메뉴</button>' +
  '<button class="wg-choice ghost" data-act="hub">허브로</button></div>';

const RESULT_HTML =
  '<p class="wg-big wg-title cs-result-title"></p><p class="cs-result-sub"></p><p class="cs-result-note"></p>' +
  '<div class="wg-choices cs-wrap">' +
  '<button class="wg-choice" data-act="again">다시 하기</button>' +
  '<button class="wg-choice ghost" data-act="menu">처음 메뉴</button>' +
  '<button class="wg-choice ghost" data-act="hub">허브로</button></div>';

function onAct(box, fn) {
  box.addEventListener('click', (e) => {
    const b = e.target?.closest?.('[data-act]');
    if (b && !b.disabled) fn(b.dataset.act, b);
  });
}

export function createChessHud(ui, { sound = null, onMenu, onUndo, onItem, onCancel }) {
  const el = ui.hud(HUD_HTML);
  el.classList.add('cs-hud');
  const turnEl = el.querySelector('.cs-turn');
  const clocks = { w: el.querySelector('[data-c="w"]'), b: el.querySelector('[data-c="b"]') };
  const pickEl = el.querySelector('.cs-pick');
  const pickText = el.querySelector('.cs-pick-text');
  const itemsEl = el.querySelector('.cs-items');
  const undoEl = el.querySelector('.cs-undo');
  const click = () => {
    try {
      sound?.play('chess-click');
    } catch {
      // 무시
    }
  };
  let itemKey = '';

  onAct(el, (act, b) => {
    click();
    if (act === 'menu') onMenu?.();
    else if (act === 'undo') onUndo?.();
    else if (act === 'item') onItem?.(b.dataset.item);
    else if (act === 'cancel') onCancel?.();
  });

  return {
    /** turn: 차례 글. clock: {w, b} ms 또는 null. active: 시간이 흐르는 쪽 */
    setTurn(text) {
      if (turnEl.textContent !== text) turnEl.textContent = text;
    },
    setClock(clock, active, names) {
      for (const c of ['w', 'b']) {
        const box = clocks[c];
        box.classList.toggle('on', active === c);
        box.classList.toggle('low', !!clock && clock[c] < 30000);
        const time = clock ? formatClock(clock[c]) : '';
        const t = box.querySelector('.cs-clock-time');
        if (t.textContent !== time) t.textContent = time;
        const name = names?.[c] ?? (c === 'w' ? '흰색' : '검은색');
        const n = box.querySelector('.cs-clock-name');
        if (n.textContent !== name) n.textContent = name;
      }
    },
    /** items: 지금 쓸 수 있는 쪽의 아이템 이름 배열(같은 것 여러 개 가능) 또는 null(아이템 모드 아님). enabled: 누를 수 있는지 */
    setItems(items, enabled) {
      const key = items ? `${items.join(',')}|${enabled}` : '';
      if (key === itemKey) return;
      itemKey = key;
      itemsEl.replaceChildren();
      if (!items) return;
      const counts = new Map();
      for (const it of items) counts.set(it, (counts.get(it) ?? 0) + 1);
      for (const [it, n] of counts) {
        const info = ITEM_INFO[it];
        if (!info) continue;
        const wrap = document.createElement('div');
        wrap.innerHTML = ITEM_BTN;
        const b = wrap.firstChild;
        b.dataset.item = it;
        b.disabled = !enabled;
        b.querySelector('.cs-item-icon').textContent = info.icon;
        b.querySelector('.cs-item-name').textContent = n > 1 ? `${info.name} ×${n}` : info.name;
        itemsEl.append(b);
      }
      if (counts.size === 0) {
        const empty = document.createElement('p');
        empty.className = 'cs-items-empty';
        empty.textContent = '? 상자를 먹으면 아이템!';
        itemsEl.append(empty);
      }
    },
    setUndo(visible, enabled) {
      undoEl.classList.toggle('off', !visible);
      undoEl.disabled = !enabled;
    },
    /** 아이템 대상 고르기 안내. text가 없으면 숨긴다 */
    setPick(text) {
      pickEl.classList.toggle('off', !text);
      turnEl.classList.toggle('off', !!text);
      if (text) pickText.textContent = text;
    },
    promotion(onPick) {
      const box = ui.show(PROMO_HTML);
      onAct(box, (act, b) => {
        click();
        if (act === 'promo') {
          ui.hide();
          onPick(b.dataset.t);
        }
      });
    },
    /** pieces: 되살릴 수 있는 말 [{id, t}] */
    revive(pieces, onPick, onBack) {
      const box = ui.show(REVIVE_HTML);
      const row = box.querySelector('.cs-revive');
      for (const p of pieces) {
        const b = document.createElement('button');
        b.className = 'wg-choice cs-big-choice';
        b.dataset.act = 'pick';
        b.dataset.id = String(p.id);
        b.textContent = `${PIECE_ICON[p.t] ?? ''} ${PIECE_NAME[p.t] ?? ''}`;
        row.append(b);
      }
      onAct(box, (act, b) => {
        click();
        ui.hide();
        if (act === 'pick') onPick(Number(b.dataset.id));
        else onBack?.();
      });
    },
    /** canResign·canMenu가 거짓이면 그 버튼을 숨긴다. menuLabel: 처음 메뉴 버튼 글(토너먼트는 대진표로) */
    pause({ canResign, canMenu, menuLabel, onResume, onResign, onMenu: toMenu, onExit }) {
      const box = ui.show(PAUSE_HTML);
      if (!canResign) box.querySelector('[data-act="resign"]').remove();
      if (!canMenu) box.querySelector('[data-act="menu"]').remove();
      else if (menuLabel) box.querySelector('[data-act="menu"]').textContent = menuLabel;
      onAct(box, (act) => {
        click();
        if (act === 'resume') {
          ui.hide();
          onResume?.();
        } else if (act === 'resign') onResign?.();
        else if (act === 'menu') toMenu?.();
        else if (act === 'hub') onExit?.();
      });
    },
    /** again·menu가 null이면 그 버튼을 숨긴다(각자 폰 손님). labels {again, menu}로 버튼 글을 바꾼다(토너먼트) */
    result({ title, sub, note }, { onAgain, onMenu: toMenu, onExit, labels = {} }) {
      const box = ui.show(RESULT_HTML);
      box.querySelector('.cs-result-title').textContent = title;
      box.querySelector('.cs-result-sub').textContent = sub ?? '';
      box.querySelector('.cs-result-note').textContent = note ?? '';
      if (!onAgain) box.querySelector('[data-act="again"]').remove();
      else if (labels.again) box.querySelector('[data-act="again"]').textContent = labels.again;
      const menuBtn = box.querySelector('[data-act="menu"]');
      if (!toMenu) menuBtn.remove();
      else {
        if (labels.menu) menuBtn.textContent = labels.menu;
        // 다시 하기가 없으면 메뉴 버튼이 첫 버튼이다
        if (!onAgain) menuBtn.classList.remove('ghost');
      }
      onAct(box, (act) => {
        click();
        if (act === 'again') onAgain?.();
        else if (act === 'menu') toMenu?.();
        else if (act === 'hub') onExit?.();
      });
    },
    show(visible) {
      el.classList.toggle('off', !visible);
    },
    dispose() {
      el.replaceChildren();
      el.classList.remove('cs-hud');
    },
  };
}
