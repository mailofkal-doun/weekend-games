/** 체스 시계. 한 사람 minutes분(0이면 시간 제한 없음 → null). 시간은 ms로 센다 */
export function createClock(minutes) {
  if (!(minutes > 0)) return null;
  const ms = minutes * 60000;
  return { w: ms, b: ms };
}

/** color 쪽 시간을 dt초만큼 줄인 새 시계. 0 아래로 내려가지 않는다 */
export function tickClock(clock, color, dt) {
  if (!clock || !(dt > 0)) return clock;
  return { ...clock, [color]: Math.max(0, clock[color] - dt * 1000) };
}

/** ms → "4:05". 남은 초는 올림(0.2초 남으면 0:01) */
export function formatClock(ms) {
  const s = Math.max(0, Math.ceil((Number.isFinite(ms) ? ms : 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
