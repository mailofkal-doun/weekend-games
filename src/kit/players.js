/**
 * 이 폰에서 노는 사람들. 이름은 글자로 받지 않고 동물 16종 × 색 6가지 조합에서 고른다(안전 규칙: 자유 글 입력 없음).
 * id는 조합 그대로("동물번호.색번호")라 한 폰 안에서 같은 별명은 하나뿐이다.
 */

export const ANIMALS = [
  { e: '🦁', n: '사자' }, { e: '🐯', n: '호랑이' }, { e: '🐰', n: '토끼' }, { e: '🦊', n: '여우' },
  { e: '🐧', n: '펭귄' }, { e: '🐻', n: '곰' }, { e: '🐼', n: '판다' }, { e: '🦉', n: '부엉이' },
  { e: '🐱', n: '고양이' }, { e: '🐶', n: '강아지' }, { e: '🐨', n: '코알라' }, { e: '🐵', n: '원숭이' },
  { e: '🐸', n: '개구리' }, { e: '🐬', n: '돌고래' }, { e: '🦖', n: '공룡' }, { e: '🦄', n: '유니콘' },
];

export const COLORS = [
  { n: '빨강', hex: '#ff5a5a' }, { n: '주황', hex: '#ff9a3c' }, { n: '노랑', hex: '#ffd23f' },
  { n: '초록', hex: '#4cd07d' }, { n: '파랑', hex: '#4da3ff' }, { n: '보라', hex: '#b07cff' },
];

export const MAX_PLAYERS = 12;
const KEY = 'wg:players';

const okA = (a) => Number.isInteger(a) && a >= 0 && a < ANIMALS.length;
const okC = (c) => Number.isInteger(c) && c >= 0 && c < COLORS.length;

/** 조합 → 별명. 범위 밖이면 null */
export function playerOf(a, c) {
  if (!okA(a) || !okC(c)) return null;
  return { id: `${a}.${c}`, a, c, emoji: ANIMALS[a].e, name: `${COLORS[c].n} ${ANIMALS[a].n}`, color: COLORS[c].hex };
}

export function playerById(id) {
  const m = /^(\d+)\.(\d+)$/.exec(String(id));
  return m ? playerOf(Number(m[1]), Number(m[2])) : null;
}

const store = (s) => s ?? globalThis.localStorage;

/** {list: 별명 배열, me: 지금 하는 사람 id 또는 null}. 저장값이 깨졌으면 맞는 것만 살린다 */
export function loadPlayers(storage) {
  let raw = null;
  try {
    raw = JSON.parse(store(storage)?.getItem(KEY) ?? 'null');
  } catch {
    raw = null;
  }
  const list = [];
  for (const id of Array.isArray(raw?.list) ? raw.list : []) {
    const p = playerById(id);
    if (p && !list.some((q) => q.id === p.id) && list.length < MAX_PLAYERS) list.push(p);
  }
  const me = list.some((p) => p.id === raw?.me) ? raw.me : (list[0]?.id ?? null);
  return { list, me };
}

function save(state, storage) {
  const s = store(storage);
  if (!s) return false;
  try {
    s.setItem(KEY, JSON.stringify({ v: 1, list: state.list.map((p) => p.id), me: state.me }));
    return true;
  } catch {
    return false;
  }
}

/** 새 별명을 만들고 지금 하는 사람으로 정한다. 이미 있거나 꽉 찼으면 {ok:false, why} */
export function addPlayer(a, c, storage) {
  const p = playerOf(a, c);
  if (!p) return { ok: false, why: 'bad' };
  const state = loadPlayers(storage);
  if (state.list.some((q) => q.id === p.id)) return { ok: false, why: 'taken' };
  if (state.list.length >= MAX_PLAYERS) return { ok: false, why: 'full' };
  state.list.push(p);
  state.me = p.id;
  return save(state, storage) ? { ok: true, player: p } : { ok: false, why: 'storage' };
}

export function setMe(id, storage) {
  const state = loadPlayers(storage);
  if (!state.list.some((p) => p.id === id)) return false;
  state.me = id;
  return save(state, storage);
}

export function removePlayer(id, storage) {
  const state = loadPlayers(storage);
  const list = state.list.filter((p) => p.id !== id);
  if (list.length === state.list.length) return false;
  return save({ list, me: state.me === id ? (list[0]?.id ?? null) : state.me }, storage);
}

export function currentPlayer(storage) {
  const { me } = loadPlayers(storage);
  return me ? playerById(me) : null;
}
