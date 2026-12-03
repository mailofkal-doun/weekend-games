// __GAME_TITLE__ (field 틀: 시간 안에 동전 모으기로 시작)
import { assetUrl } from '../../kit/assets.js';
import { createParts } from '../../kit/parts.js';
import { getBest, setBest } from '../../kit/storage.js';
import { createState, step } from './rules.js';
import { createView } from './scene.js';
import { createHud } from './hud.js';
import { createControls } from './controls.js';

const RESULT_DELAY = 1.4; // "끝!"이 뜨고 결과 화면까지(초)

// 소리 이름 → public/assets/audio의 파일
const SOUNDS = {
  '__GAME_ID__-pick': 'confirmation_001',
  '__GAME_ID__-end': 'bong_001',
  '__GAME_ID__-click': 'click_001',
};

// 소리는 앱 전체가 함께 쓰므로 한 번만 받는다. 실패하면 다음에 들어올 때 다시 받는다
let soundsLoading = null;
function loadSounds(sound) {
  soundsLoading ??= Promise.all(
    Object.entries(SOUNDS).map(([name, file]) => sound.load(name, assetUrl(`audio/${file}.ogg`))),
  ).catch(() => {
    soundsLoading = null;
  });
}

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

/** @type {import('../registry.js').GameFactory} */
export default async function createGame(ctx) {
  const { engine, ui, sound, juice, layer, onExit } = ctx;
  loadSounds(sound);
  // 만든 것을 차례로 담아 두고 거꾸로 치운다. 준비하다 실패해도, 하나가 치우다 실패해도 나머지를 모두 치운다
  const { keep, disposeAll } = createParts();

  let state = createState(newSeed());
  let view;
  let hud;
  let controls;
  try {
    view = keep(createView(engine));
    await view.ready;
    hud = keep(createHud(ui, { sound, best: getBest('__GAME_ID__') }));
    controls = keep(createControls(layer));
    view.reset(state);
  } catch (err) {
    disposeAll();
    throw err;
  }
  let overT = 0;
  let resultShown = false;

  function restart() {
    state = createState(newSeed());
    overT = 0;
    resultShown = false;
    ui.hide();
    hud.reset();
    view.reset(state);
  }

  function showResult() {
    resultShown = true;
    const record = state.score > 0 && setBest('__GAME_ID__', state.score, false);
    hud.showResult(state.score, record, { onAgain: restart, onExit });
  }

  return {
    update(dt) {
      // 히트스톱(dt = 0) 동안은 입력을 읽지 않아야 그 사이 누른 버튼이 사라지지 않는다
      if (!(dt > 0)) return;
      const events = step(state, controls.read(), dt);
      view.update(state, dt);
      view.playEvents(events, juice, sound);
      if (events.some((e) => e.type === 'end')) hud.banner('끝!');
      hud.update(state);
      if (state.over && !resultShown) {
        overT += dt;
        if (overT >= RESULT_DELAY) showResult();
      }
    },
    dispose: disposeAll,
  };
}
