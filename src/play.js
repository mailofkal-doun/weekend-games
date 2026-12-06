import { GAMES } from './games/registry.js';
import { createEngine } from './kit/engine.js';
import { releaseGpu } from './kit/assets.js';
import { createUi } from './kit/ui.js';
import { createJuice } from './kit/juice.js';
import { createTouchLayer } from './kit/input/layer.js';
import { keepScreenOn } from './kit/wakelock.js';
import { APP_VERSION } from './config.js';
import { loadPlayers, playerById } from './kit/players.js';
import { createStats } from './kit/records.js';
import { createTalk } from './kit/net/talk.js';
import { pickPlayers } from './hub/pick-ui.js';

const LOADING_HTML = '<p class="wg-big wg-loading">불러오는 중…</p>';
const VERSION_MSG = '친구 앱 버전이 달라요. 둘 다 앱을 완전히 닫았다가 다시 열어 주세요';

/** 정리 한 단계. 실패해도 다음 단계는 계속한다 */
function safely(fn) {
  try {
    fn();
  } catch (e) {
    console.error(e);
  }
}

/** play 경로의 게임 항목. 모르는 게임이거나 그 게임에 없는 모드면 null */
export function resolvePlay(route, games) {
  if (route?.name !== 'play') return null;
  const entry = games.find((g) => g.id === route.gameId);
  if (!entry || !entry.modes.includes(route.mode)) return null;
  return entry;
}

/**
 * 게임 하나를 띄우고, 떠날 때 부를 정리 함수를 돌려준다.
 * opts: {appEl, uiEl, sound, goHub(message?), games?}
 * 각자 폰(online)이면 게임보다 먼저 방 화면(room-ui.js, 각자 폰 청크)을 띄우고, 이어진 방을 ctx.room으로 넘긴다.
 * 둘이 한 폰이면 게임 전에 두 자리에 누가 하는지 고르고(pick-ui.js), 결과는 ctx.stats로 랭킹에 남긴다.
 * 각자 폰이면 정해진 문구 대화(talk.js)를 화면에 띄운다.
 * 정리 순서: game → talk → room → juice → ui → 모델 GPU 자원 → engine → 터치 층. 한 단계가 실패해도 나머지는 정리한다.
 * 몇 번 다시 들어와도 캔버스·리스너·타이머·Peer가 쌓이지 않는다.
 */
export function mountPlay(route, { appEl, uiEl, sound, goHub, games = GAMES }) {
  const entry = resolvePlay(route, games);
  if (!entry) {
    goHub('게임을 찾을 수 없어요');
    return () => {};
  }

  uiEl.replaceChildren();
  const engine = createEngine(appEl);
  const ui = createUi(uiEl);
  const juice = createJuice(engine);
  const touch = createTouchLayer(appEl);
  let loading = ui.show(LOADING_HTML);
  let game = null;
  let room = null;
  let talk = null;
  let alive = true;
  const leave = new AbortController();
  // 각자 폰은 친구를 기다리는 동안 화면이 꺼지면 방이 멈춘다
  const releaseScreen = route.mode === 'online' ? keepScreenOn() : null;

  const ctx = {
    engine,
    ui,
    sound,
    juice,
    mode: route.mode,
    layer: touch.el,
    stats: null,
    onExit: () => goHub(),
  };
  const people = loadPlayers();
  const me = people.me ? playerById(people.me) : null;

  (async () => {
    try {
      if (route.mode === 'online') {
        const { openRoom } = await import('./hub/room-ui.js');
        if (!alive) return;
        const r = await openRoom(ui, { appVersion: APP_VERSION, signal: leave.signal });
        if (!alive) {
          r?.close();
          return;
        }
        if (!r) {
          goHub();
          return;
        }
        room = r;
        ctx.room = r;
        r.onClose((why) => {
          if (alive) goHub(why === 'left' ? '친구가 나갔어요' : '연결이 끊겼어요');
        });
        try {
          talk = createTalk(uiEl, r, { me });
        } catch (e) {
          // 대화 버튼이 안 떠도 게임은 한다
          console.error(e);
        }
        loading = ui.show(LOADING_HTML);
      }
      let players = [me];
      if (route.mode === 'local2p') {
        players = [null, null];
        if (people.list.length) {
          const picked = await pickPlayers(ui, { list: people.list, me: people.me, sides: entry.sides ?? ['1P', '2P'], signal: leave.signal });
          if (!alive) return;
          if (!picked) {
            goHub();
            return;
          }
          players = picked;
          loading = ui.show(LOADING_HTML);
        }
      }
      // 토너먼트는 판마다 두 사람이 바뀌어 게임이 stats.withPlayers로 자리를 정한다
      if (route.mode === 'cup') players = [null, null];
      if (entry.rank) ctx.stats = createStats({ gameId: entry.id, mode: route.mode, players });
      const mod = await entry.load();
      if (!alive) return;
      const g = await mod.default(ctx);
      if (!alive) {
        g.dispose();
        return;
      }
      game = g;
      if (loading.isConnected) ui.hide();
      engine.onUpdate((dt) => {
        game.update(dt);
        juice.update(dt);
      });
      engine.start();
    } catch (err) {
      if (!alive) return;
      if (err?.reason === 'version') {
        goHub(VERSION_MSG);
        return;
      }
      console.error(err);
      goHub('게임을 불러오지 못했어요');
    }
  })();

  return function teardown() {
    if (!alive) return;
    alive = false;
    safely(() => leave.abort());
    if (releaseScreen) safely(releaseScreen);
    safely(() => game?.dispose());
    game = null;
    safely(() => talk?.dispose());
    talk = null;
    safely(() => room?.close());
    room = null;
    safely(() => juice.dispose());
    safely(() => ui.dispose());
    // 캐시한 모델의 재질·텍스처·지오메트리를 놓아 지난 렌더러가 메모리에 남지 않게 한다(다음 판에 다시 올라간다)
    safely(releaseGpu);
    safely(() => engine.dispose());
    safely(() => touch.dispose());
  };
}
