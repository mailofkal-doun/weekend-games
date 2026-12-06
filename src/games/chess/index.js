import './chess.css';
import { assetUrl } from '../../kit/assets.js';
import { createParts } from '../../kit/parts.js';
import { createGame, legalMoves, applyMove, useItem, itemTargets, resign, timeout, inCheck, dangerSquares, materialScore } from './rules.js';
import { chooseMove, chooseItem } from './ai.js';
import { createChessView } from './scene.js';
import { createChessHud, ITEM_INFO } from './hud.js';
import { showMenu, loadOpts } from './menu.js';
import { createClock, tickClock } from './clock.js';
import { createChessLink } from './online.js';
import { showCup } from './cup-ui.js';
import { cupSideOf, cupPlayers } from './cup.js';
import { loadPlayers, playerById } from '../../kit/players.js';

const SOUNDS = {
  'chess-click': 'click_001',
  'chess-move': 'drop_001',
  'chess-capture': 'impactMetal_000',
  'chess-check': 'bong_001',
  'chess-win': 'maximize_001',
  'chess-end': 'back_001',
  'chess-item': 'forceField_000',
  'chess-pick': 'confirmation_001',
  'chess-error': 'error_001',
  'chess-box': 'tick_001',
};

let soundsLoading = null;
function loadSounds(sound) {
  soundsLoading ??= Promise.all(
    Object.entries(SOUNDS).map(([name, file]) => sound.load(name, assetUrl(`audio/${file}.ogg`))),
  );
}

const other = (c) => (c === 'w' ? 'b' : 'w');
const COLOR_NAME = { w: '흰색', b: '검은색' };
const PROMO_TEXT = { Q: '퀸으로', R: '룩으로', B: '비숍으로', N: '나이트로' };
const DRAW_WHY = {
  stalemate: '더 둘 수 있는 수가 없어요',
  repetition: '같은 자리가 세 번 나왔어요',
  fifty: '50수 동안 잡거나 폰을 움직이지 않았어요',
  material: '체크메이트할 말이 모자라요',
};
const WIN_HOW = { checkmate: '체크메이트!', king: '킹을 잡았어요!', resign: '기권했어요', time: '시간이 다 됐어요' };
const WAIT_HTML =
  '<p class="wg-big wg-loading">친구 화면을 기다리는 중…</p>' +
  '<div class="wg-choices"><button class="wg-choice ghost" data-act="hub">허브로</button></div>';
const READY_EVERY = 1000;
const TAP_SLOP = 14;

const randomSeed = () => Math.floor(Math.random() * 0x100000000) >>> 0;
function nick(id) {
  const p = playerById(id);
  return p ? `${p.emoji} ${p.name}` : '?';
}
/** 끝 글자에 받침이 있으면 '이', 없으면 '가' */
function iga(word) {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 ? '이' : '가';
}

/** 왕의 칸. 없으면 -1 */
function kingSquare(state, c) {
  return state.board.findIndex((p) => p && p.c === c && p.t === 'K');
}

/**
 * 체스. 혼자(컴퓨터와 대결), 둘이 한 폰, 각자 폰, 토너먼트 네 가지로 열린다.
 * 토너먼트는 대진표에서 고른 경기를 이 폰에서 둘이 한 폰처럼 두고, 끝나면 이긴 쪽을 대진표에 올린다.
 * 규칙 판단은 rules.js, 컴퓨터 수는 ai.js, 그리기는 scene.js가 하고 여기서는 차례·입력·시계·화면 흐름만 맡는다.
 * @type {import('../registry.js').GameFactory}
 */
export default async function createChess(ctx) {
  const { engine, ui, sound, juice, layer, onExit } = ctx;
  const inCup = ctx.mode === 'cup';
  const mode = inCup ? 'local2p' : ctx.mode;
  loadSounds(sound);
  const { keep, disposeAll } = createParts();
  const timers = new Set();
  const play = (name) => sound.play(name);

  let opts = loadOpts();
  let view;
  let hud;
  let link = null;
  let state = createGame();
  let history = [state];
  let phase = 'menu';
  let me = 'w';
  let aiColor = null;
  let clock = null;
  let paused = false;
  let aiThinking = false;
  let sel = -1;
  let selMoves = [];
  let pick = null;
  let lastMove = null;
  let token = 0;
  let reported = false;
  // 각자 폰
  let guestReady = false;
  let pending = null;
  let gotSetup = false;
  let hostColor = 'w';
  // 토너먼트: cupUi는 대진표 화면, cupMatch는 지금 두는 경기 {m, players[흰, 검 별명 번호], side, rec}
  let cupUi = null;
  let cupMatch = null;

  function later(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  }

  const humanTurn = () => mode === 'local2p' || state.turn === me;
  // 말이 움직이는 중에도 누를 수 있다(빨리 누른 손가락을 버리지 않는다)
  const canInteract = () => phase === 'play' && !paused && !state.result && humanTurn() && !aiThinking;

  /** 둘이 한 폰에서 c쪽 이름. 토너먼트 경기면 별명 */
  function sideName(c) {
    return cupMatch ? nick(cupMatch.players[c === 'w' ? 0 : 1]) : COLOR_NAME[c];
  }

  function whoName(c) {
    if (mode === 'local2p') return `${sideName(c)}${iga(sideName(c))} `;
    if (c === me) return '';
    return mode === 'solo' ? '컴퓨터가 ' : '친구가 ';
  }

  function clockNames() {
    if (mode === 'local2p') return cupMatch ? { w: sideName('w'), b: sideName('b') } : null;
    return { [me]: '나', [other(me)]: mode === 'solo' ? '컴퓨터' : '친구' };
  }

  function clearSel() {
    sel = -1;
    selMoves = [];
  }

  function refreshMarks() {
    if (phase !== 'play' && phase !== 'over') {
      view.mark({});
      return;
    }
    const seen = new Set();
    // 아이템 대상은 노란 고리로 보인다
    const targets = (pick?.squares ?? []).map((sq) => ({ sq, capture: true }));
    for (const m of selMoves) {
      if (seen.has(m.to)) continue;
      seen.add(m.to);
      targets.push({ sq: m.to, capture: m.capture !== undefined || !!m.ep || !!m.blocked });
    }
    const check = !state.result && inCheck(state, state.turn) ? kingSquare(state, state.turn) : -1;
    const danger = state.rules === 'easy' && !state.result && humanTurn() ? dangerSquares(state, state.turn) : [];
    view.mark({ selected: sel, targets, last: lastMove, check, danger });
  }

  function turnText() {
    if (phase !== 'play' || state.result) return '';
    let t;
    if (mode === 'local2p') t = `${sideName(state.turn)} 차례`;
    else if (state.turn === me) t = '내 차례';
    else t = mode === 'solo' ? '컴퓨터 생각 중…' : '친구 차례';
    if (state.rules === 'standard' && inCheck(state, state.turn)) t += ' · 체크!';
    if (state.item?.extra) t += ' · ⏩ 두 번';
    return t;
  }

  function refreshHud() {
    hud.setTurn(turnText());
    hud.setPick(pick ? pick.hint : null);
    hud.setClock(clock, phase === 'play' && !state.result ? state.turn : null, clockNames());
    if (state.rules === 'item' && phase === 'play') {
      const side = mode === 'local2p' ? state.turn : me;
      hud.setItems(state.item.inv[side], canInteract() && !state.item.used && !pick);
    } else {
      hud.setItems(null, false);
    }
    const undoable = state.rules === 'easy' && mode !== 'online' && phase === 'play';
    hud.setUndo(undoable, undoable && undoTarget() >= 0 && canInteract());
  }

  function refreshAll() {
    refreshMarks();
    refreshHud();
  }

  // ---- 수 두기 ----

  function applyAndShow(fn) {
    let r;
    try {
      r = fn();
    } catch (err) {
      console.error(err);
      play('chess-error');
      return false;
    }
    state = r.state;
    history.push(state);
    onEvents(r.events);
    return true;
  }

  function feedback(events) {
    const find = (t) => events.find((e) => e.type === t);
    let msg = null;
    if (find('capture')) {
      play('chess-capture');
      juice.vibrate?.(25);
    } else if (find('move') || find('castle') || find('swap')) {
      play('chess-move');
    }
    if (find('box')) play('chess-box');
    const used = find('item');
    if (used && ITEM_INFO[used.item]) {
      play('chess-item');
      msg = `${whoName(used.c)}${ITEM_INFO[used.item].icon} ${ITEM_INFO[used.item].name}!`;
    }
    const got = find('pickup');
    if (got) {
      play('chess-pick');
      msg = got.item ? `${whoName(got.c)}${ITEM_INFO[got.item]?.icon ?? ''} ${ITEM_INFO[got.item]?.name ?? ''} 얻었어요!` : '아이템 가방이 가득 찼어요';
    }
    const promo = find('promote');
    if (promo && PROMO_TEXT[promo.t]) msg = `${PROMO_TEXT[promo.t]} 승진!`;
    if (find('block')) {
      play('chess-item');
      msg = '방패가 막았어요!';
    }
    if (find('extra')) msg = '한 번 더!';
    if (find('check') && !find('end')) {
      play('chess-check');
      msg = state.rules === 'standard' ? '체크!' : '킹이 위험해요!';
    }
    if (msg) ui.toast(msg, 1300);
  }

  function onEvents(events) {
    const mv = events.find((e) => e.type === 'move');
    if (mv) lastMove = { from: mv.from, to: mv.to };
    clearSel();
    view.show(state, events);
    feedback(events);
    if (state.result) {
      finish();
      return;
    }
    if (mode === 'local2p' && opts.turn) {
      const my = token;
      later(() => {
        if (my === token) view.setSide(state.turn);
      }, 450);
    }
    refreshAll();
    scheduleAi();
  }

  function commitMove(move) {
    clearSel();
    if (mode === 'online') link.sendMove(move, clock ? clock[me] : null);
    applyAndShow(() => applyMove(state, move));
  }

  function commitItem(action) {
    pick = null;
    if (mode === 'online') link.sendItem(action);
    applyAndShow(() => useItem(state, action));
  }

  function boardTap(sq) {
    if (sel >= 0) {
      const ms = selMoves.filter((m) => m.to === sq);
      if (ms.length > 1 || ms[0]?.promo) {
        hud.promotion((t) => commitMove(ms.find((m) => m.promo === t) ?? ms[0]));
        return;
      }
      if (ms.length === 1) {
        commitMove(ms[0]);
        return;
      }
    }
    const p = state.board[sq];
    if (p && p.c === state.turn && sq !== sel) {
      sel = sq;
      selMoves = legalMoves(state, sq);
      play('chess-click');
    } else {
      clearSel();
    }
    refreshMarks();
  }

  function pickTap(sq) {
    if (!pick.squares.includes(sq)) {
      play('chess-error');
      return;
    }
    if (pick.item === 'shield') commitItem({ item: 'shield', sq });
    else if (pick.item === 'revive') commitItem({ item: 'revive', id: pick.id, sq });
    else if (pick.item === 'swap' && pick.a === undefined) {
      const squares = itemTargets(state, 'swap', sq) ?? [];
      if (!squares.length) {
        ui.toast('바꿀 상대 말이 없어요');
        return;
      }
      pick = { item: 'swap', a: sq, squares, hint: '바꿀 상대 말을 눌러요' };
      sel = sq;
      play('chess-click');
      refreshAll();
    } else if (pick.item === 'swap') commitItem({ item: 'swap', a: pick.a, b: sq });
  }

  function onItem(item) {
    if (!canInteract() || pick) return;
    const t = itemTargets(state, item);
    if (t === null || t === undefined) {
      ui.toast('지금은 쓸 수 없어요');
      return;
    }
    clearSel();
    if (item === 'again') {
      commitItem({ item: 'again' });
      return;
    }
    if (item === 'revive') {
      const seen = new Set();
      const list = state.captured[state.turn].filter((p) => t.includes(p.id) && !seen.has(p.t) && seen.add(p.t));
      if (!list.length) {
        ui.toast('되살릴 말이 없어요');
        return;
      }
      hud.revive(list, (id) => {
        const squares = itemTargets(state, 'revive', id) ?? [];
        if (!squares.length) {
          ui.toast('놓을 빈 칸이 없어요');
          return;
        }
        pick = { item: 'revive', id, squares, hint: ITEM_INFO.revive.hint };
        refreshAll();
      });
      return;
    }
    if (!t.length) {
      ui.toast('지금은 쓸 수 없어요');
      return;
    }
    pick = { item, squares: t, hint: ITEM_INFO[item].hint };
    refreshAll();
  }

  function cancelPick() {
    pick = null;
    clearSel();
    refreshAll();
  }

  // ---- 무르기(이지 모드) ----

  /** 되돌아갈 history 칸. 지금 차례에 아이템을 썼으면 이번 차례 처음, 아니면 앞 차례 처음(혼자 하기는 내 앞 차례) */
  function undoTarget() {
    if (state.rules !== 'easy' || mode === 'online' || phase !== 'play' || history.length < 2) return -1;
    const n = history.length - 1;
    const starts = [];
    for (let i = 0; i <= n; i++) if (i === 0 || history[i - 1].turn !== history[i].turn) starts.push(i);
    const cur = starts[starts.length - 1];
    if (n > cur) return cur;
    if (mode === 'local2p') return starts.length >= 2 ? starts[starts.length - 2] : -1;
    if (state.turn !== me) return -1;
    for (let k = starts.length - 2; k >= 0; k--) if (history[starts[k]].turn === me) return starts[k];
    return -1;
  }

  function undo() {
    const i = undoTarget();
    if (i < 0 || !canInteract()) return;
    token += 1;
    history = history.slice(0, i + 1);
    state = history[i];
    lastMove = null;
    pick = null;
    clearSel();
    view.show(state, []);
    if (mode === 'local2p' && opts.turn) view.setSide(state.turn);
    refreshAll();
  }

  // ---- 컴퓨터 ----

  function scheduleAi() {
    if (mode !== 'solo' || phase !== 'play' || state.result || state.turn !== aiColor) return;
    const my = token;
    aiThinking = true;
    refreshHud();
    const run = () => {
      if (my !== token || phase !== 'play' || state.result) return;
      if (paused || view.busy()) {
        later(run, 150);
        return;
      }
      if (state.rules === 'item' && !state.item.used) {
        const action = chooseItem(state, { level: opts.level });
        if (action) {
          aiThinking = false;
          applyAndShow(() => useItem(state, action));
          return;
        }
      }
      const move = chooseMove(state, { level: opts.level });
      aiThinking = false;
      if (move) applyAndShow(() => applyMove(state, move));
      else refreshAll();
    };
    // 화면에 "생각 중"이 먼저 그려지게 조금 기다린다
    later(run, 500);
  }

  // ---- 판 시작과 끝 ----

  function startGame(o, { seed = randomSeed(), myColor = 'w' } = {}) {
    token += 1;
    opts = o;
    reported = false;
    state = createGame({ rules: o.rules, seed });
    history = [state];
    lastMove = null;
    pick = null;
    paused = false;
    aiThinking = false;
    clearSel();
    if (mode === 'solo') {
      me = o.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : o.color;
      aiColor = other(me);
    } else {
      me = mode === 'online' ? myColor : 'w';
    }
    clock = mode === 'solo' ? null : createClock(o.clock);
    view.setStyle(o.style);
    view.show(state);
    view.setSide(mode === 'local2p' ? 'w' : me);
    phase = 'play';
    ui.hide();
    hud.show(true);
    refreshAll();
    if (mode === 'local2p') ui.toast(cupMatch ? `${sideName('w')} 흰색 먼저!` : '흰색 먼저!', 1300);
    else ui.toast(me === 'w' ? '나는 흰색, 먼저 둬요!' : '나는 검은색이에요', 1500);
    scheduleAi();
  }

  function resultText() {
    const { winner, reason } = state.result;
    if (!winner) {
      const a = materialScore(state, 'w');
      const b = materialScore(state, 'b');
      let note = mode === 'solo' ? '' : `토너먼트라면 남은 말 점수로: 흰색 ${a} · 검은색 ${b}${a === b ? ' (같으면 한 판 더)' : ''}`;
      if (cupMatch) {
        note = cupMatch.side === null
          ? `남은 말 점수도 같아요 (${a} : ${b}). 한 판 더 해요`
          : `남은 말 점수 ${a} : ${b} → ${nick(cupMatch.players[cupMatch.side])} 올라가요`;
      }
      return { title: '비겼어요', sub: DRAW_WHY[reason] ?? '', note, good: false };
    }
    let sub = WIN_HOW[reason] ?? '';
    if (reason === 'resign') {
      const loser = winner === 'w' ? 'b' : 'w';
      sub = mode === 'local2p' ? `${sideName(loser)}${iga(sideName(loser))} 기권했어요` : winner === me ? '친구가 기권했어요' : '내가 기권했어요';
    }
    if (mode === 'local2p') return { title: `${sideName(winner)} 승리!`, sub, note: '', good: true };
    if (winner === me) return { title: '내가 이겼어요!', sub, note: '', good: true };
    return { title: mode === 'solo' ? '컴퓨터가 이겼어요' : '친구가 이겼어요', sub, note: '', good: false };
  }

  function finish() {
    phase = 'over';
    if (!reported) {
      reported = true;
      // 랭킹: 첫 자리(stats.players[0])는 둘이 한 폰이면 흰색, 혼자·각자 폰이면 나.
      // 토너먼트는 판마다 두 별명을 자리에 앉힌다. 점수로 올라간 판도 랭킹에는 무승부다
      const side0 = mode === 'local2p' ? 'w' : me;
      const { winner } = state.result;
      const stats = cupMatch ? ctx.stats?.withPlayers(cupPlayers(cupMatch.players, loadPlayers().list)) : ctx.stats;
      stats?.match(winner ? (winner === side0 ? 0 : 1) : null);
      if (cupMatch) {
        const side = cupSideOf(state.result, { w: materialScore(state, 'w'), b: materialScore(state, 'b') });
        cupMatch = { ...cupMatch, side, rec: side === null ? null : cupUi.record(cupMatch.m, side) };
      }
    }
    pick = null;
    clearSel();
    refreshAll();
    hud.setTurn('');
    const my = token;
    later(() => {
      if (my !== token) return;
      const r = resultText();
      play(r.good ? 'chess-win' : 'chess-end');
      if (r.good) juice.shake?.(0.15, 250);
      const guest = mode === 'online' && !link.host;
      if (guest) r.note = [r.note, '친구가 다시 하기를 누르면 같이 시작해요'].filter(Boolean).join('\n');
      if (cupMatch) {
        showCupResult(r);
        return;
      }
      hud.result(r, {
        onAgain: guest ? null : again,
        onMenu: guest ? null : openMenu,
        onExit,
      });
    }, view.busy() ? 1200 : 700);
  }

  /** 토너먼트 경기 결과 화면. 비기고 점수도 같으면 한 판 더 */
  function showCupResult(r) {
    const { side, rec } = cupMatch;
    const won = rec?.champion !== null && rec?.champion !== undefined;
    let note = r.note;
    if (side !== null) {
      const where = rec ? (won ? '🏆 우승!' : '대진표에 올렸어요') : '대진표에 올리지 못했어요';
      note = [state.result.winner ? '' : note, where].filter(Boolean).join(' · ');
      if (rec && !rec.saved) note += ' (저장 안 됨)';
    }
    hud.result(
      { ...r, note },
      {
        onAgain: side === null ? again : null,
        onMenu: backToCup,
        onExit,
        labels: { again: '한 판 더', menu: won ? '우승 보기' : '대진표로' },
      },
    );
  }

  function startCupMatch(m, players, { rules, clock: minutes }) {
    cupMatch = { m, players, side: null, rec: null };
    startGame({ ...loadOpts(), rules, clock: minutes });
  }

  /** 체스판을 비우고 대진표로 돌아간다. 끝나지 않은 경기는 결과 없이 둔다 */
  function backToCup() {
    token += 1;
    phase = 'cup';
    cupMatch = null;
    paused = false;
    pick = null;
    clock = null;
    clearSel();
    hud.show(false);
    state = createGame({ rules: opts.rules });
    history = [state];
    lastMove = null;
    view.show(state);
    view.setSide('w');
    view.mark({});
    cupUi.open();
  }

  function again() {
    if (mode === 'online') hostStart(opts, other(hostColor));
    else startGame(opts);
  }

  function endBy(next) {
    if (next === state) return;
    state = next;
    history.push(state);
    onEvents([{ type: 'end', result: state.result }]);
  }

  function openMenu() {
    token += 1;
    phase = 'menu';
    paused = false;
    pick = null;
    clearSel();
    hud.show(false);
    state = createGame({ rules: opts.rules });
    history = [state];
    lastMove = null;
    view.show(state);
    view.mark({});
    const role = link && !link.host ? 'guest' : 'host';
    showMenu(ui, {
      mode,
      role,
      sound,
      onStart: (o) => (mode === 'online' ? hostStart(o) : startGame(o)),
      onExit,
      onChange: (o) => {
        opts = { ...opts, style: o.style };
        view.setStyle(o.style);
      },
    });
  }

  // ---- 각자 폰 ----

  function hostStart(o, color = Math.random() < 0.5 ? 'w' : 'b') {
    hostColor = color;
    const setup = { rules: o.rules, clock: o.clock, seed: randomSeed(), hostColor: color };
    if (!guestReady) {
      pending = { o, setup };
      const box = ui.show(WAIT_HTML);
      box.addEventListener('click', (e) => {
        if (e.target?.closest?.('[data-act]')?.dataset.act === 'hub') onExit();
      });
      return;
    }
    pending = null;
    link.sendSetup(setup);
    startGame(o, { seed: setup.seed, myColor: color });
  }

  function remoteTurnOk() {
    return phase === 'play' && !state.result && state.turn !== me;
  }

  function setupOnline() {
    link = keep(
      createChessLink(ctx.room, {
        onReady() {
          guestReady = true;
          if (pending) hostStart(pending.o, pending.setup.hostColor);
        },
        onSetup(s) {
          gotSetup = true;
          const o = { ...loadOpts(), rules: s.rules, clock: s.clock };
          startGame(o, { seed: s.seed, myColor: other(s.hostColor) });
        },
        onMove(move, left) {
          if (!remoteTurnOk()) return;
          if (clock && left !== null) clock = { ...clock, [other(me)]: left };
          if (!applyAndShow(() => applyMove(state, move))) ui.toast('친구가 둔 수를 받지 못했어요');
        },
        onItem(action) {
          if (!remoteTurnOk()) return;
          applyAndShow(() => useItem(state, action));
        },
        onResign() {
          if (phase === 'play' && !state.result) endBy(resign(state, other(me)));
        },
        onTimeup() {
          if (phase === 'play' && !state.result) endBy(timeout(state, other(me)));
        },
      }),
    );
    if (!link.host) {
      // 방장 게임이 늦게 준비돼도 받을 수 있게 setup이 올 때까지 다시 보낸다
      const ping = () => {
        if (gotSetup) return;
        link.sendReady();
        later(ping, READY_EVERY);
      };
      ping();
    }
  }

  // ---- 메뉴 버튼 ----

  function openPause() {
    if (phase !== 'play') return;
    if (mode !== 'online') paused = true;
    clearSel();
    pick = null;
    refreshAll();
    hud.pause({
      canResign: !state.result,
      canMenu: mode !== 'online',
      menuLabel: inCup ? '대진표로' : null,
      onResume: () => {
        paused = false;
        refreshAll();
      },
      onResign: () => {
        paused = false;
        ui.hide();
        const loser = mode === 'local2p' ? state.turn : me;
        if (mode === 'online') link.sendResign();
        endBy(resign(state, loser));
      },
      onMenu: inCup ? backToCup : openMenu,
      onExit,
    });
  }

  // ---- 터치 ----

  let down = null;
  const onDown = (e) => {
    down = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onUp = (e) => {
    const d = down;
    down = null;
    if (!d || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP) return;
    if (!canInteract()) return;
    const sq = view.pick(e.clientX, e.clientY);
    if (pick) {
      if (sq >= 0) pickTap(sq);
      return;
    }
    if (sq < 0) {
      clearSel();
      refreshMarks();
      return;
    }
    boardTap(sq);
  };
  const onCancelPtr = () => {
    down = null;
  };

  try {
    view = keep(createChessView(engine, { style: opts.style, juice, side: 'w' }));
    view.show(state);
    hud = keep(
      createChessHud(ui, {
        sound,
        onMenu: openPause,
        onUndo: undo,
        onItem,
        onCancel: cancelPick,
      }),
    );
    hud.show(false);
    layer.addEventListener('pointerdown', onDown);
    layer.addEventListener('pointerup', onUp);
    layer.addEventListener('pointercancel', onCancelPtr);
    keep({
      dispose() {
        layer.removeEventListener('pointerdown', onDown);
        layer.removeEventListener('pointerup', onUp);
        layer.removeEventListener('pointercancel', onCancelPtr);
        for (const id of timers) clearTimeout(id);
        timers.clear();
        token += 1;
      },
    });
    if (inCup) {
      phase = 'cup';
      cupUi = keep(showCup(ui, { onExit, sound, onPlay: startCupMatch }));
    } else {
      if (mode === 'online') setupOnline();
      openMenu();
    }
  } catch (err) {
    disposeAll();
    throw err;
  }

  let wasBusy = false;

  return {
    update(dt) {
      // 말이 다 움직이면 버튼(아이템·무르기)을 다시 누를 수 있게 그린다
      const busy = view.busy();
      if (wasBusy && !busy && phase === 'play') refreshHud();
      wasBusy = busy;
      if (phase !== 'play' || !clock || state.result || paused || !(dt > 0)) return;
      clock = tickClock(clock, state.turn, dt);
      if (clock[state.turn] <= 0) {
        if (mode !== 'online') endBy(timeout(state, state.turn));
        else if (state.turn === me) {
          link.sendTimeup();
          endBy(timeout(state, me));
        }
        return;
      }
      hud.setClock(clock, state.turn, clockNames());
    },
    dispose: disposeAll,
  };
}
