import { assetUrl } from '../../kit/assets.js';
import { createArenaState, stepArena, botInput } from './rules.js';
import { WALLS } from './map.js';
import { createArenaView } from './scene.js';
import { createHud } from './hud.js';
import { createPads } from './controls.js';

/** 캐릭터별 스킬: 1P(주황) 대시, 2P·컴퓨터(보라) 방패 */
const SKILLS = ['dash', 'shield'];
const RESULT_DELAY = 1.4;

const SOUNDS = {
  'arena-fire': 'laserSmall_000',
  'arena-hit': 'impactMetal_000',
  'arena-ko': 'explosionCrunch_000',
  'arena-shield': 'forceField_000',
  'arena-dash': 'laserRetro_000',
  'arena-heal': 'confirmation_001',
  'arena-tick': 'tick_001',
  'arena-go': 'maximize_001',
  'arena-round': 'bong_001',
  'arena-match': 'confirmation_001',
  'arena-click': 'click_001',
};

// 소리 인스턴스는 앱 전체에 하나라 한 번만 받는다
let soundsLoading = null;
function loadSounds(sound) {
  soundsLoading ??= Promise.all(
    Object.entries(SOUNDS).map(([name, file]) => sound.load(name, assetUrl(`audio/${file}.ogg`))),
  );
}

/** @type {import('../registry.js').GameFactory} */
export default async function createArena(ctx) {
  const { engine, ui, sound, juice, mode, layer, onExit } = ctx;
  const newState = () => createArenaState({ walls: WALLS, skills: SKILLS });
  let state = newState();
  loadSounds(sound);

  const view = createArenaView(engine, state);
  try {
    await view.ready;
  } catch (err) {
    view.dispose();
    throw err;
  }
  const hud = createHud(ui, { mode, sound });
  const pads = createPads(layer, mode, SKILLS);
  let overT = 0;
  let resultShown = false;

  function restart() {
    state = newState();
    overT = 0;
    resultShown = false;
    ui.hide();
    hud.reset();
    view.sync(state, 1);
  }

  return {
    update(dt) {
      // 히트스톱(dt = 0) 동안은 입력을 읽지 않아야 그 사이 누른 스킬이 사라지지 않는다
      if (!(dt > 0)) return;
      const in0 = pads[0].read();
      const in1 = mode === 'solo' ? botInput(state, 1) : pads[1].read();
      stepArena(state, [in0, in1], dt);
      view.sync(state, 1);
      view.playEvents(state.events, juice, sound);
      hud.showEvents(state.events, state.round);
      hud.update(state, dt);
      pads.forEach((pad, i) => pad.setCooldown(state.players[i].skillCd));
      if (state.phase === 'matchOver' && !resultShown) {
        overT += dt;
        if (overT >= RESULT_DELAY) {
          resultShown = true;
          ctx.stats?.match(state.winner);
          hud.showResult(state, { onAgain: restart, onExit });
        }
      }
    },
    dispose() {
      for (const pad of pads) pad.dispose();
      hud.dispose();
      view.dispose();
    },
  };
}
