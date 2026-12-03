import { createPresence } from '../../kit/net/presence.js';
import { OBBY } from './rules.js';
import { formatTime } from './hud.js';

/**
 * 점프 챌린지 각자 폰: 둘이 같은 코스를 자기 폰에서 달리고, 친구는 반투명 유령으로 보인다.
 * 코스·물리·화면은 혼자 하기 흐름(index.js)을 그대로 쓰고, 여기서는 출발 신호·유령 위치·순위만 맡는다.
 * 받은 값은 모두 유한한 숫자인지 보고 코스 범위로 잘라서 쓴다. 받은 문자열은 화면에 넣지 않는다.
 */

const COUNT = 3;
const MAX_TIME = 3600;
const SPAWN_DX = 1.2;
const MARGIN = 5;

/** 출발 자리를 옆으로 옮겨 둘이 겹치지 않게 한다 */
export const spawnShift = (role) => (role === 'host' ? -SPAWN_DX : SPAWN_DX);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 코스 조각이 차지하는 상자에 여유를 둔 범위. 아래는 떨어짐 높이 아래까지 */
export function courseBounds(course, margin = MARGIN) {
  const min = { x: Infinity, y: OBBY.fallY - margin, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const p of course) {
    min.x = Math.min(min.x, p.pos[0] - p.half[0] - margin);
    min.z = Math.min(min.z, p.pos[2] - p.half[2] - margin);
    max.x = Math.max(max.x, p.pos[0] + p.half[0] + margin);
    max.y = Math.max(max.y, p.pos[1] + p.half[1] + margin);
    max.z = Math.max(max.z, p.pos[2] + p.half[2] + margin);
  }
  return { min, max };
}

/** 받은 자세를 코스 범위 안으로. 숫자가 아니면 null. 방향은 -π~π */
export function clampPose(pose, b) {
  if (!pose) return null;
  const { x, y, z, ry } = pose;
  if (![x, y, z, ry].every(Number.isFinite)) return null;
  return {
    x: clamp(x, b.min.x, b.max.x),
    y: clamp(y, b.min.y, b.max.y),
    z: clamp(z, b.min.z, b.max.z),
    ry: Math.atan2(Math.sin(ry), Math.cos(ry)),
    anim: pose.anim,
  };
}

/** 받은 골인 시간(초). 유한한 숫자가 아니면 null, 0~3600초로 자른다 */
export function readFinishTime(msg) {
  return Number.isFinite(msg?.time) ? clamp(msg.time, 0, MAX_TIME) : null;
}

/** 더 빠르거나 같으면 1등. 친구 기록이 없으면(나갔음) 1등 */
export function raceRank(mine, other) {
  return other === null || mine <= other ? 1 : 2;
}

const HUB_BUTTON = '<div class="wg-choices"><button class="wg-choice ghost" data-act="hub">허브로</button></div>';
const WAIT_HTML = '<p class="wg-big wg-loading">친구를 기다리는 중…</p>' + HUB_BUTTON;
const WAIT_GOAL_HTML = '<p class="wg-big wg-loading">친구가 골인하길 기다려요</p>' + HUB_BUTTON;
const RESULT_TOP = '<p class="wg-big wg-title"></p><p class="ob-time"></p><p class="ob-record"></p>';
const HOST_RESULT_HTML =
  RESULT_TOP +
  '<div class="wg-choices"><button class="wg-choice" data-act="again">다시 하기</button>' +
  '<button class="wg-choice ghost" data-act="hub">허브로</button></div>';
const GUEST_RESULT_HTML =
  RESULT_TOP +
  '<p class="ob-note">친구가 다시 하기를 누르면 같이 시작해요</p>' +
  HUB_BUTTON;

/**
 * 같이 달리기 진행. 단계: wait(친구 기다림) → count(3초) → race → done(골인).
 * 방장은 친구 위치가 처음 오면(친구 게임도 준비됨) start를 보내고, 양쪽은 start를 보내거나 받는 순간 카운트다운을 시작한다.
 * 다시 하기도 방장이 start를 보낸다. onRestart()는 코스를 처음 상태로 돌린다.
 * ghost: {update(dt, pose | null)}. update(dt, 내 자세)는 매 프레임 부른다.
 */
export function createObbyRace(room, { ui, sound, ghost, course, onRestart, onExit }) {
  const host = room.role === 'host';
  const presence = createPresence(room);
  const bounds = courseBounds(course);
  let phase = 'wait';
  let countT = 0;
  let mine = null;
  let other = null;
  let shown = false;
  let waiting = false;

  function begin() {
    onRestart();
    phase = 'count';
    countT = COUNT;
    mine = null;
    other = null;
    shown = false;
    waiting = false;
    ui.countdown(COUNT);
  }

  function exit() {
    sound.play('obby-click');
    onExit();
  }

  /** 기다리는 화면. 친구가 안 와도 허브로 나갈 수 있다 */
  function showWaiting(html) {
    const box = ui.show(html);
    box.addEventListener('click', (e) => {
      if (e.target?.closest?.('[data-act]')?.dataset.act === 'hub') exit();
    });
  }

  function render() {
    shown = true;
    const box = ui.show(host ? HOST_RESULT_HTML : GUEST_RESULT_HTML);
    box.querySelector('.wg-title').textContent = raceRank(mine, other) === 1 ? '1등!' : '2등';
    box.querySelector('.ob-time').textContent = `나 ${formatTime(mine)}`;
    box.querySelector('.ob-record').textContent = other === null ? '친구 기록 없음' : `친구 ${formatTime(other)}`;
    box.addEventListener('click', (e) => {
      const act = e.target?.closest?.('[data-act]')?.dataset.act;
      if (act === 'again' && host) {
        sound.play('obby-click');
        room.send({ t: 'start' });
        begin();
      } else if (act === 'hub') {
        exit();
      }
    });
  }

  const off = room.onMessage((msg) => {
    if (msg.t === 'start') {
      if (!host && phase !== 'count') begin();
    } else if (msg.t === 'finish' && (phase === 'race' || phase === 'done') && other === null) {
      other = readFinishTime(msg);
      if (other !== null && shown) render();
    }
  });
  showWaiting(WAIT_HTML);

  return {
    /** 출발 전·카운트다운 중에는 움직이지 않는다 */
    locked: () => phase === 'wait' || phase === 'count',
    update(dt, pose) {
      presence.update(dt);
      if (pose) presence.sendSelf(pose);
      const seen = clampPose(presence.others(), bounds);
      ghost.update(dt, seen);
      if (phase === 'wait' && host && seen) {
        room.send({ t: 'start' });
        begin();
      } else if (phase === 'count') {
        countT -= dt;
        if (countT <= 0) phase = 'race';
      }
    },
    /** 골인한 순간. 시간은 반올림하지 않고 보낸다(양쪽이 같은 두 수를 비교해야 순위가 엇갈리지 않는다) */
    finish(time) {
      mine = time;
      phase = 'done';
      room.send({ t: 'finish', time });
    },
    /** 친구도 골인했거나 친구가 끊겼으면 결과를 띄우고 true, 아니면 기다림 안내를 띄우고 false */
    showResult() {
      if (other === null && presence.others() !== null) {
        if (!waiting) showWaiting(WAIT_GOAL_HTML);
        waiting = true;
        return false;
      }
      render();
      return true;
    },
    dispose() {
      off();
      presence.dispose();
    },
  };
}
