/** Rect = {x0, y0, x1, y1} (CSS px, 화면 기준) */

export function inRect(r, x, y) {
  return x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
}

/** 영역 안에서 시작된, 아직 아무도 잡지 않은 손가락만 잡는다. 잡으면 state.id에 기록. */
export function claimPointer(state, ev, region) {
  if (state.id !== null) return false;
  if (!inRect(region, ev.x, ev.y)) return false;
  state.id = ev.pointerId;
  return true;
}

const MOVE_W = 0.45; // 혼자 하기: 좌우 각 45%
const BODY_TOP = 0.25; // 혼자 하기: 위쪽 25%는 비워 둔다(HUD)
const OUTER = 0.6; // 둘이 하기: 각 절반에서 바깥쪽 60%가 move

export function soloLayout(w, h) {
  const y0 = h * BODY_TOP;
  return {
    move: { x0: 0, y0, x1: w * MOVE_W, y1: h },
    act: { x0: w * (1 - MOVE_W), y0, x1: w, y1: h },
  };
}

export function splitLayout(w, h) {
  const half = w / 2;
  const cut = half * OUTER;
  const full = (x0, x1) => ({ x0, y0: 0, x1, y1: h });
  return {
    p1: { move: full(0, cut), act: full(cut, half) },
    p2: { act: full(half, half + (half - cut)), move: full(half + (half - cut), w) },
  };
}
