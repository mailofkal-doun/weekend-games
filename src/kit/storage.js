const key = (gameId) => `wg:best:${gameId}`;

export function getBest(gameId) {
  try {
    const raw = localStorage.getItem(key(gameId));
    if (raw === null) return null;
    const v = Number(raw);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** 새 기록이면 저장하고 true. 저장소 오류는 false. */
export function setBest(gameId, value, lowerIsBetter = false) {
  try {
    const prev = getBest(gameId);
    const better = prev === null || (lowerIsBetter ? value < prev : value > prev);
    if (!better) return false;
    localStorage.setItem(key(gameId), String(value));
    return true;
  } catch {
    return false;
  }
}
