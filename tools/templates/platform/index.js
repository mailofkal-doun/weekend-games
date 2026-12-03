// __GAME_TITLE__ (platform 틀: 발판을 뛰어 골까지로 시작)
import { assetUrl } from '../../kit/assets.js';
import { createParts } from '../../kit/parts.js';
import { createPhysics, steerVelocity, subSteps } from '../../kit/physics.js';
import { createPlatformerPad } from '../../kit/input/platformer.js';
import { getBest, setBest } from '../../kit/storage.js';
import { BODY, COURSE, GRAVITY, TUNE, createState, padBox, spawnPoint, step } from './rules.js';
import { createView } from './scene.js';
import { createHud } from './hud.js';

const RESULT_DELAY = 1.4; // "골인!"이 뜨고 결과 화면까지(초)
const ACCEL = 40; // 땅에서 빠르기가 바뀌는 정도(m/s²)
const AIR_ACCEL = 20; // 공중에서 빠르기가 바뀌는 정도(m/s²)
const IDLE = { mx: 0, mz: 0, jump: false };

// 소리 이름 → public/assets/audio의 파일
const SOUNDS = {
  '__GAME_ID__-fall': 'drop_001',
  '__GAME_ID__-goal': 'maximize_001',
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

/** @type {import('../registry.js').GameFactory} */
export default async function createGame(ctx) {
  const { engine, ui, sound, juice, layer, onExit } = ctx;
  loadSounds(sound);
  // 만든 것을 차례로 담아 두고 거꾸로 치운다. 준비하다 실패해도, 하나가 치우다 실패해도 나머지를 모두 치운다
  const { keep, disposeAll } = createParts();

  const spawn = spawnPoint();
  let physics;
  let view;
  let ch;
  let hud;
  let pad;
  try {
    physics = keep(await createPhysics());
    view = keep(createView(engine));
    await view.ready;
    for (const p of COURSE) {
      const { pos, half } = padBox(p);
      physics.addBox(pos, half);
    }
    ch = keep(physics.createCharacter(spawn, BODY.radius, BODY.halfHeight, { gravity: GRAVITY, jumpSpeed: TUNE.jump }));
    hud = keep(createHud(ui, { sound, best: getBest('__GAME_ID__') }));
    pad = keep(createPlatformerPad(layer));
    view.snap(ch);
  } catch (err) {
    disposeAll();
    throw err;
  }
  const vel = { x: 0, z: 0 };
  const want = { x: 0, z: 0 };
  let state = createState();
  let overT = 0;
  let resultShown = false;

  /** 한 조각(h초): 조이스틱 쪽으로 빠르기를 바꾸고 물리 캐릭터를 움직인다 */
  function move(h, input) {
    const len = Math.hypot(input.mx, input.mz);
    const k = len > 1 ? TUNE.speed / len : TUNE.speed;
    want.x = input.mx * k;
    want.z = input.mz * k;
    steerVelocity(vel, want, ch.grounded ? ACCEL : AIR_ACCEL, h);
    if (input.jump) ch.jump();
    physics.step(h);
    ch.move({ x: vel.x * h, z: vel.z * h }, h);
  }

  function respawn() {
    ch.teleport(spawn);
    vel.x = 0;
    vel.z = 0;
    view.snap(ch);
  }

  function restart() {
    state = createState();
    respawn();
    overT = 0;
    resultShown = false;
    ui.hide();
    hud.reset();
  }

  function showResult() {
    resultShown = true;
    // 보이는 값(0.1초 단위)으로 비교하고 저장한다
    const time = Math.floor(state.time * 10 + 1e-6) / 10;
    const record = setBest('__GAME_ID__', time, true);
    hud.showResult(time, record, { onAgain: restart, onExit });
  }

  return {
    update(dt) {
      // 히트스톱(dt = 0) 동안은 입력을 읽지 않아야 그 사이 누른 점프가 사라지지 않는다
      if (!(dt > 0)) return;
      const read = pad.read();
      const input = state.finished ? IDLE : read;
      const events = [];
      const { n, h } = subSteps(dt);
      for (let i = 0; i < n; i++) {
        // 점프는 첫 조각에만 넣는다(한 번 누르면 한 번)
        move(h, i === 0 ? input : { ...input, jump: false });
        if (ch.jumped) events.push({ type: 'jump' });
        if (ch.landed) events.push({ type: 'land', speed: ch.landed });
        const happened = step(state, ch.position, h);
        events.push(...happened);
        if (happened.some((e) => e.type === 'fall')) respawn();
      }
      view.update(dt, ch);
      view.playEvents(events, juice, sound);
      if (events.some((e) => e.type === 'goal')) hud.banner('골인!');
      hud.update(state);
      if (state.finished && !resultShown) {
        overT += dt;
        if (overT >= RESULT_DELAY) showResult();
      }
    },
    dispose: disposeAll,
  };
}
