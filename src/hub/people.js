import { GAMES } from '../games/registry.js';
import { ANIMALS, COLORS, MAX_PLAYERS, loadPlayers, addPlayer, setMe, removePlayer, playerOf } from '../kit/players.js';
import { timeRanking, matchRanking, removeRecords } from '../kit/records.js';
import { formatTime } from '../kit/time-format.js';
import { el, shell } from './hub.js';
import './people.css';

/**
 * 허브의 별명 화면(#/players)과 랭킹 화면(#/rank).
 * 바뀌는 값은 모두 textContent로 쓴다. 별명은 목록에서만 고르고 글자로 받지 않는다.
 */

function button(className, text, onClick) {
  const b = el('button', className, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function chip(p, on) {
  const b = el('button', 'pl-chip', `${p.emoji} ${p.name}`);
  b.type = 'button';
  b.style.setProperty('--pl-color', p.color);
  b.classList.toggle('on', on);
  return b;
}

export function renderPlayers(root) {
  let making = false;
  let removing = null;
  let deleting = false;
  let pickA = 0;
  let pickC = 4;

  function draw() {
    const { list, me } = loadPlayers();
    if (!list.length) making = true;
    const page = shell('누가 하나요?', true);
    const body = el('section', 'pl-body');

    if (list.length) {
      const row = el('div', 'pl-list');
      for (const p of list) {
        const c = chip(p, p.id === me && !deleting);
        if (deleting) c.classList.add('del');
        c.addEventListener('click', () => {
          if (deleting) {
            removing = p;
            draw();
            return;
          }
          setMe(p.id);
          location.hash = '#/';
        });
        row.append(c);
      }
      if (!deleting && list.length < MAX_PLAYERS && !making) {
        row.append(button('pl-chip pl-new', '+ 새 별명', () => {
          making = true;
          draw();
        }));
      }
      body.append(row);
    }

    if (removing) {
      const ask = el('div', 'pl-ask');
      ask.append(
        el('p', 'pl-ask-text', `${removing.emoji} ${removing.name}의 별명과 기록을 지울까요?`),
        button('btn btn-danger', '지우기', () => {
          removePlayer(removing.id);
          removeRecords(removing.id);
          removing = null;
          draw();
        }),
        button('btn btn-ghost', '아니요', () => {
          removing = null;
          draw();
        }),
      );
      body.append(ask);
    } else if (making) {
      body.append(maker(list));
    }

    const foot = el('footer', 'hub-foot');
    if (list.length && !making) {
      foot.append(button(`btn btn-ghost${deleting ? ' on' : ''}`, deleting ? '다 지웠어요' : '별명 지우기', () => {
        deleting = !deleting;
        removing = null;
        draw();
      }));
    }
    foot.append(el('span', 'pl-note', '이 폰에서 노는 사람을 골라요. 기록은 이 폰에만 남아요'));
    page.append(body, foot);
    root.replaceChildren(page);
  }

  function maker(list) {
    const box = el('div', 'pl-make');
    const animals = el('div', 'pl-animals');
    ANIMALS.forEach((a, i) => {
      const b = button('pl-pick', a.e, () => {
        pickA = i;
        draw();
      });
      b.classList.toggle('on', i === pickA);
      animals.append(b);
    });
    const colors = el('div', 'pl-colors');
    COLORS.forEach((c, i) => {
      const b = button('pl-pick pl-color', c.n, () => {
        pickC = i;
        draw();
      });
      b.style.setProperty('--pl-color', c.hex);
      b.classList.toggle('on', i === pickC);
      colors.append(b);
    });
    const p = playerOf(pickA, pickC);
    const taken = list.some((q) => q.id === p.id);
    const done = el('div', 'pl-done');
    const preview = el('span', 'pl-preview', `${p.emoji} ${p.name}`);
    preview.style.setProperty('--pl-color', p.color);
    const make = button('btn btn-mode', taken ? '이미 있어요' : '만들기', () => {
      if (addPlayer(pickA, pickC).ok) location.hash = '#/';
      else make.textContent = '저장하지 못했어요';
    });
    make.disabled = taken;
    done.append(preview, make);
    if (list.length) {
      done.append(button('btn btn-ghost', '취소', () => {
        making = false;
        draw();
      }));
    }
    box.append(animals, colors, done);
    return box;
  }

  draw();
}

const RANKED = () => GAMES.filter((g) => g.rank === 'match' || g.rank === 'time');
let rankGame = null;
let rankVs = 'h';

export function renderRank(root) {
  const games = RANKED();
  if (!games.some((g) => g.id === rankGame)) rankGame = games[0]?.id ?? null;

  function draw() {
    const { list } = loadPlayers();
    const game = games.find((g) => g.id === rankGame);
    const page = shell('랭킹', true);
    const tabs = el('div', 'rk-tabs');
    for (const g of games) {
      const b = button(`btn rk-tab${g.id === rankGame ? ' on' : ''}`, g.title, () => {
        rankGame = g.id;
        draw();
      });
      tabs.append(b);
    }
    if (game?.rank === 'match') {
      const sw = el('div', 'rk-vs');
      for (const [vs, name] of [['h', '사람끼리'], ['c', '컴퓨터와']]) {
        if (vs === 'c' && !game.modes.includes('solo')) continue;
        sw.append(button(`btn rk-tab small${rankVs === vs ? ' on' : ''}`, name, () => {
          rankVs = vs;
          draw();
        }));
      }
      tabs.append(sw);
    }

    const table = el('section', 'rk-table');
    const rows = !game ? [] : game.rank === 'time' ? timeRanking(game.id, list) : matchRanking(game.id, rankVs, list);
    if (!list.length) {
      table.append(el('p', 'rk-empty', '먼저 허브 오른쪽 위에서 별명을 만들어요'));
    } else if (!rows.length) {
      table.append(el('p', 'rk-empty', '아직 기록이 없어요. 한 판 하고 와요!'));
    } else {
      const head = el('div', 'rk-row rk-head');
      head.append(el('span', 'rk-no', '순위'), el('span', 'rk-name', '별명'));
      if (game.rank === 'time') head.append(el('span', 'rk-num wide', '최고 기록'));
      else head.append(el('span', 'rk-num', '승'), el('span', 'rk-num', '패'), el('span', 'rk-num', '무'));
      table.append(head);
      rows.forEach((r, i) => {
        const row = el('div', `rk-row${i < 3 ? ` top${i + 1}` : ''}`);
        const name = el('span', 'rk-name', `${r.player.emoji} ${r.player.name}`);
        name.style.setProperty('--pl-color', r.player.color);
        row.append(el('span', 'rk-no', String(i + 1)), name);
        if (game.rank === 'time') row.append(el('span', 'rk-num wide', formatTime(r.sec)));
        else row.append(el('span', 'rk-num', String(r.w)), el('span', 'rk-num', String(r.l)), el('span', 'rk-num', String(r.d)));
        table.append(row);
      });
    }
    const foot = el('footer', 'hub-foot');
    foot.append(el('span', 'pl-note', game?.rank === 'match' ? '승 많은 순 → 패 적은 순. 이 폰에서 만든 별명끼리의 기록이에요' : '빠른 순. 이 폰에서 만든 별명끼리의 기록이에요'));
    page.append(tabs, table, foot);
    root.replaceChildren(page);
  }

  draw();
}
