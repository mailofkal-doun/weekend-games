import { hostRoom, joinRoom } from '../kit/net/room.js';
import './room-ui.css';

/**
 * 각자 폰 방 화면(play.js가 게임보다 먼저 띄운다). 글자 입력칸 없이 버튼과 숫자 키패드만 쓴다.
 * innerHTML에는 아래 고정 문자열만 들어가고, 코드 숫자는 textContent로 쓴다.
 */

const CODE_LEN = 4;

const MENU_HTML =
  '<p class="wg-big wg-title">각자 폰</p>' +
  '<p class="rm-help">한 명은 방을 만들고, 한 명은 들어가요</p>' +
  '<div class="wg-choices"><button class="wg-choice" data-act="host">방 만들기</button>' +
  '<button class="wg-choice" data-act="join">들어가기</button></div>' +
  '<button class="wg-choice ghost" data-act="back">허브로</button>';

const HOSTING_HTML =
  '<p class="wg-big wg-loading">방 만드는 중…</p>' +
  '<button class="wg-choice ghost" data-act="back">그만하기</button>';

const CODE_HTML =
  '<p class="rm-help">친구에게 이 숫자를 알려 주세요</p>' +
  '<p class="wg-big rm-code"></p>' +
  '<p class="rm-help">이 화면을 켜 둔 채로 기다려요</p>' +
  '<button class="wg-choice ghost" data-act="back">그만하기</button>';

const ASK_HTML =
  '<p class="wg-big rm-ask">친구가 들어오려고 해요</p>' +
  '<div class="wg-choices"><button class="wg-choice" data-act="accept">수락</button>' +
  '<button class="wg-choice ghost" data-act="decline">거절</button></div>';

const KEYS_HTML =
  ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => `<button class="rm-key" data-act="key" data-key="${k}">${k}</button>`).join('') +
  '<button class="rm-key rm-word" data-act="del">지우기</button>' +
  '<button class="rm-key" data-act="key" data-key="0">0</button>' +
  '<button class="rm-key rm-word rm-go" data-act="go">들어가기</button>';

const KEYPAD_HTML =
  '<div class="rm-pad"><div class="rm-side">' +
  '<p class="rm-help">친구 폰에 나온 숫자를 눌러요</p>' +
  '<p class="wg-big rm-code rm-typed"></p>' +
  '<button class="wg-choice ghost" data-act="back">허브로</button>' +
  `</div><div class="rm-keys">${KEYS_HTML}</div></div>`;

const JOINING_HTML =
  '<p class="wg-big wg-loading">들어가는 중…</p>' +
  '<p class="rm-help">친구가 수락하면 시작해요</p>' +
  '<button class="wg-choice ghost" data-act="back">그만하기</button>';

const VERSION_MSG = '친구 앱 버전이 달라요. 둘 다 앱을 완전히 닫았다가 다시 열어 주세요';
const LEFT_MSG = '친구가 나갔어요';
const JOIN_FAIL_MSG = '연결하지 못했어요. 친구 폰에서 방 화면이 켜져 있는지 확인해 주세요';

const JOIN_FAIL = {
  notfound: '방을 찾을 수 없어요',
  declined: '친구가 거절했어요',
  busy: '이미 친구가 들어와 있어요',
};

/** 키패드 한 번 누르기. key: '0'~'9' 또는 'del'. 4자리를 넘기지 않는다 */
export function pressKey(digits, key) {
  if (key === 'del') return digits.slice(0, -1);
  if (typeof key !== 'string' || !/^[0-9]$/.test(key) || digits.length >= CODE_LEN) return digits;
  return digits + key;
}

const versionError = () => Object.assign(new Error('version'), { reason: 'version' });

/**
 * 방을 만들거나 코드로 들어가서 연결된 Room을 돌려준다. 그만두면(버튼, signal) null.
 * 손님 쪽은 버전이 다르면 reason이 'version'인 오류로 끝난다(부르는 쪽이 안내하고 허브로 보낸다).
 * 방장 쪽은 버전이 다른 손님을 돌려보내면 안내만 띄우고 계속 기다린다.
 * net은 시험용으로 바꿔 끼운다.
 */
export function openRoom(ui, { appVersion, signal, net = { hostRoom, joinRoom } }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      resolve(null);
      return;
    }
    let done = false;
    // 방장이 연 방(아직 넘기기 전)과 그 끊김 구독, 여는 중·들어가는 중 취소 장치
    let room = null;
    let code = '';
    let offClose = () => {};
    let pending = null;

    const onAbort = () => finish(null);
    signal?.addEventListener('abort', onAbort);

    function finish(value, err) {
      if (done) return;
      done = true;
      signal?.removeEventListener('abort', onAbort);
      pending?.abort();
      pending = null;
      offClose();
      if (room && room !== value) room.close();
      room = null;
      if (err) reject(err);
      else resolve(value);
    }

    function screen(html, onAct) {
      const box = ui.show(html);
      box.addEventListener('click', (e) => {
        const b = e.target?.closest?.('[data-act]');
        if (!done && b && !b.disabled) onAct(b.dataset.act, b.dataset.key);
      });
      return box;
    }

    const backOnly = (act) => {
      if (act === 'back') finish(null);
    };

    function menu() {
      screen(MENU_HTML, (act) => {
        if (act === 'host') host();
        else if (act === 'join') keypad();
        else if (act === 'back') finish(null);
      });
    }

    async function host() {
      screen(HOSTING_HTML, backOnly);
      const ctl = new AbortController();
      pending = ctl;
      let res;
      try {
        res = await net.hostRoom({ appVersion, onJoinRequest: askJoin, onRefuse, signal: ctl.signal });
      } catch {
        if (done) return;
        pending = null;
        ui.toast('방을 만들지 못했어요');
        menu();
        return;
      }
      if (done) {
        res.room.close();
        return;
      }
      pending = null;
      room = res.room;
      code = res.code;
      offClose = room.onClose(() => {
        room = null;
        offClose = () => {};
        ui.toast('연결이 끊겼어요');
        menu();
      });
      showCode();
    }

    function showCode() {
      const box = screen(CODE_HTML, backOnly);
      box.querySelector('.rm-code').textContent = code;
    }

    function onRefuse(reason) {
      if (!done && reason === 'version') ui.toast(VERSION_MSG, 4000);
    }

    /** gone: 묻는 사이 그 손님이 나가면 abort되는 signal. 그러면 안내하고 코드 화면으로 돌아간다 */
    function askJoin({ signal: gone } = {}) {
      if (done || !room || gone?.aborted) return Promise.resolve(false);
      return new Promise((answer) => {
        const left = () => {
          answer(false);
          if (done) return;
          ui.toast(LEFT_MSG);
          showCode();
        };
        gone?.addEventListener('abort', left, { once: true });
        screen(ASK_HTML, (act) => {
          gone?.removeEventListener('abort', left);
          if (act === 'accept') {
            answer(true);
            finish(room);
          } else if (act === 'decline') {
            answer(false);
            showCode();
          }
        });
      });
    }

    function keypad() {
      let digits = '';
      const box = screen(KEYPAD_HTML, (act, key) => {
        if (act === 'back') {
          finish(null);
          return;
        }
        if (act === 'go') {
          if (digits.length === CODE_LEN) join(digits);
          return;
        }
        digits = pressKey(digits, act === 'del' ? 'del' : key);
        render();
      });
      const typed = box.querySelector('.rm-typed');
      const go = box.querySelector('[data-act="go"]');
      function render() {
        typed.textContent = digits.padEnd(CODE_LEN, '_');
        go.disabled = digits.length !== CODE_LEN;
      }
      render();
    }

    async function join(c) {
      screen(JOINING_HTML, backOnly);
      const ctl = new AbortController();
      pending = ctl;
      try {
        const r = await net.joinRoom(c, { appVersion, signal: ctl.signal });
        if (done) {
          r.close();
          return;
        }
        pending = null;
        finish(r);
      } catch (err) {
        if (done) return;
        pending = null;
        if (err?.reason === 'version') {
          finish(null, versionError());
          return;
        }
        if (Object.hasOwn(JOIN_FAIL, err?.reason)) ui.toast(JOIN_FAIL[err.reason]);
        else ui.toast(JOIN_FAIL_MSG, 4000);
        if (err?.reason === 'notfound') keypad();
        else menu();
      }
    }

    menu();
  });
}
