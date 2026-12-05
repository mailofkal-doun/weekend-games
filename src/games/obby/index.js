import { assetUrl } from '../../kit/assets.js';
import { createParts } from '../../kit/parts.js';
import { createPhysics, subSteps } from '../../kit/physics.js';
import { createPlatformerPad } from '../../kit/input/platformer.js';
import { COURSE } from './course.js';
import { createObbyState, obbyStep, respawnFade } from './rules.js';
import { createObbySim } from './sim.js';
import { createObbyView, createGhostView } from './scene.js';
import { createHud, recordResult } from './hud.js';
import { createObbyRace, spawnShift } from './online.js';

const RESULT_DELAY = 1.4;
const IDLE = { mx: 0, mz: 0, jump: false };

const SOUNDS = {
  'obby-checkpoint': 'bong_001',
  'obby-fall': 'drop_001',
  'obby-finish': 'maximize_001',
  'obby-bonk': 'impactMetal_000',
  'obby-click': 'click_001',
};

// 소리 인스턴스는 앱 전체에 하나라 한 번만 받는다
let soundsLoading = null;
function loadSounds(sound) {
  soundsLoading ??= Promise.all(
    Object.entries(SOUNDS).map(([name, file]) => sound.load(name, assetUrl(`audio/${file}.ogg`))),
  );
}

/**
 * 각자 폰(online)이면 같은 흐름에 친구 유령과 출발 신호(online.js)만 더한다. 혼자 하기는 race·ghost가 null이다.
 * @type {import('../registry.js').GameFactory}
 */
export default async function createObby(ctx) {
  const { engine, ui, sound, juice, layer, onExit } = ctx;
  const online = ctx.mode === 'online';
  loadSounds(sound);
  // 만든 것을 차례로 담아 두고 거꾸로 치운다. 준비하다 실패해도, 하나가 치우다 실패해도 나머지를 모두 치운다
  const { keep, disposeAll } = createParts();
  const spawnDx = online ? spawnShift(ctx.room.role) : 0;
  const newState = () => {
    const s = createObbyState(COURSE);
    if (spawnDx) s.respawn.x += spawnDx;
    return s;
  };
  let state = newState();
  let view;
  let sim;
  let ch;
  let hud;
  let pad;
  let race = null;
  let respawned = false;
  let wasPushed = false;
  let overT = 0;
  let resultShown = false;

  /** clock: 움직이는 조각 시계. 혼자 하기는 그대로 이어 가고, 각자 폰은 0으로 맞춰 두 폰의 발판을 같이 움직인다 */
  function restart(clock = state.clock) {
    state = newState();
    state.clock = clock;
    sim.respawn(state.respawn);
    view.reset();
    view.snap(ch);
    hud.reset();
    ui.hide();
    respawned = false;
    overT = 0;
    resultShown = false;
  }

  try {
    const physics = keep(await createPhysics());
    view = keep(createObbyView(engine, COURSE));
    const ghost = online ? keep(createGhostView(engine)) : null;
    await Promise.all([view.ready, ghost?.ready]);
    sim = keep(createObbySim(physics, COURSE, state.respawn));
    ch = sim.character;
    // 별명이 있으면 그 사람 최고 기록, 없으면 예전처럼 이 폰 기록 하나(kit/records.js)
    const stats = ctx.stats;
    hud = keep(createHud(ui, { sound, best: stats?.best() ?? null, save: (v) => stats?.saveBest(v) }));
    pad = keep(createPlatformerPad(layer));
    view.snap(ch);
    if (online) {
      race = keep(createObbyRace(ctx.room, { ui, sound, ghost, course: COURSE, onRestart: () => restart(0), onExit }));
    }
  } catch (err) {
    disposeAll();
    throw err;
  }

  return {
    update(dt) {
      // 히트스톱(dt = 0) 동안은 입력을 읽지 않아야 그 사이 누른 점프가 사라지지 않는다
      if (!(dt > 0)) return;
      const read = pad.read();
      const events = [];
      let jump = read.jump;
      const { n, h } = subSteps(dt);
      for (let i = 0; i < n; i++) {
        // 떨어져서 어두워지는 동안과 골인 뒤에는 조작하지 않는다
        const locked = state.finished || (state.fallT > 0 && !respawned) || race?.locked();
        sim.step(h, locked ? IDLE : { mx: read.mx, mz: read.mz, jump }, state.clock + h);
        jump = false;
        if (ch.jumped) events.push({ type: 'jump' });
        if (ch.landed) events.push({ type: 'land', speed: ch.landed });
        if (ch.pushed && !wasPushed) events.push({ type: 'bonk' });
        wasPushed = ch.pushed;
        events.push(...obbyStep(state, ch.position, h, COURSE));
        if (respawnFade(state.fallT).teleport && !respawned) {
          sim.respawn(state.respawn);
          view.snap(ch);
          respawned = true;
        }
        if (state.fallT === 0) respawned = false;
      }
      view.update(dt, ch, state.clock);
      view.playEvents(events, juice, sound);
      if (events.some((e) => e.type === 'finish')) {
        hud.banner('골인!');
        race?.finish(state.time);
        // 각자 폰은 결과 화면이 따로라 여기서 기록을 남긴다(혼자 하기는 hud.showResult가 남긴다)
        if (race && ctx.stats) recordResult(state.time, ctx.stats.best(), ctx.stats.saveBest);
      }
      hud.update(state);
      hud.fade(respawnFade(state.fallT).dark);
      race?.update(dt, view.pose(ch));
      if (state.finished && !resultShown) {
        overT += dt;
        if (overT >= RESULT_DELAY) {
          if (race) {
            hud.hideBanner();
            resultShown = race.showResult();
          } else {
            resultShown = true;
            hud.showResult(state.time, { onAgain: restart, onExit });
          }
        }
      }
    },
    dispose: disposeAll,
  };
}
