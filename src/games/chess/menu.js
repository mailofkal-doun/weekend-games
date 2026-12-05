/**
 * 체스 시작 메뉴. 규칙, 말 모양, (혼자) 컴퓨터 실력·내 색, (둘이·각자) 시간, (둘이) 판 돌리기를 고른다.
 * 고른 값은 다음에도 쓰도록 저장한다. innerHTML에는 아래 상수로 만든 고정 문자열만 들어간다.
 */

const KEY = 'wg:chess:opts';

export const OPTION_ROWS = {
  rules: { label: '규칙', values: ['standard', 'easy', 'item'], names: ['정식', '이지', '아이템'] },
  style: { label: '말 모양', values: ['classic', 'animal', 'robot'], names: ['정통', '동물', '로봇'] },
  level: { label: '컴퓨터', values: ['easy', 'normal', 'hard'], names: ['쉬움', '보통', '어려움'] },
  color: { label: '내 색', values: ['w', 'b', 'random'], names: ['흰색', '검은색', '아무거나'] },
  clock: { label: '시간', values: [0, 3, 5, 10], names: ['제한 없음', '3분', '5분', '10분'] },
  turn: { label: '판 돌리기', values: [true, false], names: ['켜기', '끄기'] },
};

export const DEFAULT_OPTS = { rules: 'standard', style: 'classic', level: 'normal', color: 'w', clock: 0, turn: true };

/** 모드별로 보여 줄 줄. online 손님은 말 모양만 고른다 */
export function rowsFor(mode, role = 'host') {
  if (mode === 'solo') return ['rules', 'style', 'level', 'color'];
  if (mode === 'local2p') return ['rules', 'style', 'clock', 'turn'];
  if (mode === 'online') return role === 'host' ? ['rules', 'style', 'clock'] : ['style'];
  return [];
}

/** 저장된 값 중 쓸 수 있는 것만 기본값 위에 얹는다 */
export function cleanOpts(raw) {
  const out = { ...DEFAULT_OPTS };
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, row] of Object.entries(OPTION_ROWS)) {
    if (row.values.includes(raw[k])) out[k] = raw[k];
  }
  return out;
}

export function loadOpts(storage = globalThis.localStorage) {
  try {
    return cleanOpts(JSON.parse(storage.getItem(KEY)));
  } catch {
    return { ...DEFAULT_OPTS };
  }
}

export function saveOpts(opts, storage = globalThis.localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(cleanOpts(opts)));
    return true;
  } catch {
    return false;
  }
}

function rowHtml(key) {
  const row = OPTION_ROWS[key];
  const btns = row.values
    .map((v, i) => `<button class="cs-opt" data-act="opt" data-key="${key}" data-i="${i}">${row.names[i]}</button>`)
    .join('');
  return `<div class="cs-row"><span class="cs-row-label">${row.label}</span><div class="cs-opts">${btns}</div></div>`;
}

const TITLE = { solo: '컴퓨터와 대결', local2p: '둘이 한 폰', online: '각자 폰' };

/** 메뉴 HTML. 고정 상수로만 만든다 */
export function menuHtml(mode, role = 'host') {
  const guest = mode === 'online' && role !== 'host';
  return (
    `<div class="cs-menu"><p class="wg-big cs-menu-title">체스 · ${TITLE[mode] ?? ''}</p>` +
    rowsFor(mode, role).map(rowHtml).join('') +
    (guest ? '<p class="cs-note">친구가 규칙을 고르면 바로 시작해요</p>' : '') +
    '<div class="wg-choices">' +
    (guest ? '' : '<button class="wg-choice" data-act="start">시작!</button>') +
    '<button class="wg-choice ghost" data-act="hub">허브로</button></div></div>'
  );
}

/**
 * 메뉴를 띄운다. onStart(opts)는 시작!을 누르면, onChange(opts)는 값을 바꿀 때마다 부른다.
 * 돌려준 객체의 opts()로 지금 고른 값을 읽는다.
 */
export function showMenu(ui, { mode, role = 'host', sound = null, storage, onStart, onExit, onChange }) {
  let opts = loadOpts(storage);
  const box = ui.show(menuHtml(mode, role));
  box.classList.add('cs-menu-layer');

  function paint() {
    for (const b of box.querySelectorAll('.cs-opt')) {
      const row = OPTION_ROWS[b.dataset.key];
      b.classList.toggle('on', row.values[Number(b.dataset.i)] === opts[b.dataset.key]);
    }
  }
  paint();

  box.addEventListener('click', (e) => {
    const b = e.target?.closest?.('[data-act]');
    if (!b) return;
    try {
      sound?.play('chess-click');
    } catch {
      // 소리 실패는 무시
    }
    if (b.dataset.act === 'opt') {
      const row = OPTION_ROWS[b.dataset.key];
      const v = row?.values[Number(b.dataset.i)];
      if (v === undefined) return;
      opts = { ...opts, [b.dataset.key]: v };
      saveOpts(opts, storage);
      paint();
      onChange?.(opts);
    } else if (b.dataset.act === 'start') {
      onStart?.(opts);
    } else if (b.dataset.act === 'hub') {
      onExit?.();
    }
  });

  return { opts: () => opts, box };
}
