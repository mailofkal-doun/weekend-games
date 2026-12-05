const MODES = ['solo', 'local2p', 'online', 'cup'];

/** 해시 뒤의 ?쿼리(예: ?debug=1)는 경로 판단에서 뺀다. */
export function parseRoute(hash) {
  const parts = String(hash || '').replace(/^#\/?/, '').split('?')[0].split('/');
  if (parts[0] === 'log' && parts.length === 1) return { name: 'log' };
  if (parts[0] === 'credits' && parts.length === 1) return { name: 'credits' };
  if (parts[0] === 'rank' && parts.length === 1) return { name: 'rank' };
  if (parts[0] === 'players' && parts.length === 1) return { name: 'players' };
  if (parts[0] === 'play' && parts.length === 3 && parts[1] && MODES.includes(parts[2])) {
    return { name: 'play', gameId: parts[1], mode: parts[2] };
  }
  return { name: 'hub' };
}

/** 게임 화면을 방문 기록에서 지우고 허브로 간다. 뒤로 가기를 눌러도 끝난 게임으로 돌아가지 않는다. */
export function replaceWithHub(loc = location) {
  loc.replace('#/');
}
