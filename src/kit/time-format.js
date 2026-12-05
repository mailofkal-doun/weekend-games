/** 초 → "0:42.3" (0.1초 아래는 버린다). 점프 챌린지 화면과 허브 랭킹이 같이 쓴다 */
export function formatTime(sec) {
  const tenths = Number.isFinite(sec) && sec > 0 ? Math.floor(sec * 10 + 1e-6) : 0;
  const m = Math.floor(tenths / 600);
  const rest = tenths - m * 600;
  return `${m}:${String(Math.floor(rest / 10)).padStart(2, '0')}.${rest % 10}`;
}
