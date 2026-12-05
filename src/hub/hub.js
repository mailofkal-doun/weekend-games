import { APP_NAME, APP_VERSION } from '../config.js';
import { GAMES } from '../games/registry.js';
import { loadPlayers, playerById } from '../kit/players.js';
import { sortNewestFirst, subjectParticle } from './buildlog.js';
import buildlog from '../data/buildlog.json';
import credits from '../data/credits.json';
import './hub.css';

const MODE_LABEL = { solo: '혼자', local2p: '둘이 한 폰', online: '각자 폰', cup: '토너먼트' };

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function link(href, className, text) {
  const a = el('a', className, text);
  a.href = href;
  return a;
}

export function shell(title, withBack) {
  const root = el('main', 'hub');
  const head = el('header', 'hub-head');
  if (withBack) head.append(link('#/', 'btn btn-back', '← 뒤로'));
  head.append(el('h1', 'hub-title', title));
  root.append(head);
  return root;
}

function gameCard(game) {
  const card = el('article', 'card');
  card.style.setProperty('--card-color', game.color);
  card.append(el('h2', 'card-title', game.title), el('p', 'card-tag', game.tagline));
  const row = el('div', 'card-modes');
  for (const mode of game.modes) {
    row.append(link(`#/play/${game.id}/${mode}`, 'btn btn-mode', MODE_LABEL[mode]));
  }
  card.append(row);
  return card;
}

/** 허브 오른쪽 위: 랭킹 버튼과 지금 하는 사람. 별명이 없으면 만들기 버튼 */
function headTools() {
  const box = el('div', 'hub-tools');
  box.append(link('#/rank', 'btn btn-ghost', '🏆 랭킹'));
  const { me } = loadPlayers();
  const p = me ? playerById(me) : null;
  const who = link('#/players', `btn btn-who${p ? '' : ' empty'}`, p ? `${p.emoji} ${p.name}` : '별명 만들기');
  if (p) who.style.setProperty('--pl-color', p.color);
  box.append(who);
  return box;
}

export function renderHub(root) {
  const page = shell(APP_NAME, false);
  page.firstChild.append(headTools());
  const list = el('section', 'cards');
  if (GAMES.length === 0) {
    const empty = el('article', 'card card-empty');
    empty.append(el('h2', 'card-title', '게임이 곧 들어와요'), el('p', 'card-tag', '조금만 기다려 주세요'));
    list.append(empty);
  } else {
    for (const game of GAMES) list.append(gameCard(game));
  }
  const foot = el('footer', 'hub-foot');
  foot.append(link('#/log', 'btn btn-ghost', '제작 기록'), link('#/credits', 'btn btn-ghost', '만든 사람들'));
  foot.append(el('span', 'version', `v${APP_VERSION}`));
  page.append(list, foot);
  root.replaceChildren(page);
}

export function renderLog(root) {
  const page = shell('제작 기록', true);
  const list = el('section', 'log');
  for (const e of sortNewestFirst(buildlog)) {
    const item = el('article', 'log-item');
    const date = new Date(e.at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
    item.append(
      el('p', 'log-date', `${date} · ${e.minutes}분`),
      el('p', 'log-said', `${e.by}${subjectParticle(e.by)} 말했어요: ${e.said}`),
      el('p', 'log-change', `→ AI가 바꿨어요: ${e.change}`),
    );
    list.append(item);
  }
  page.append(list);
  root.replaceChildren(page);
}

export function renderCredits(root) {
  const page = shell('만든 사람들', true);
  const box = el('section', 'credits');
  if (credits.planners.length) box.append(el('p', 'credit-line', `기획: ${credits.planners.join(', ')}`));
  box.append(
    el('p', 'credit-line', `만든 사람: ${credits.maker}`),
    el('p', 'credit-line', `그림·소리 자료: ${credits.assets}`),
    el('p', 'credit-line', `제목 글꼴: ${credits.font}`),
  );
  page.append(box);
  root.replaceChildren(page);
}
