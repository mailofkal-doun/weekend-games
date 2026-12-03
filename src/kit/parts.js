/**
 * 게임이 만든 부품(dispose()가 있는 것)을 차례로 담아 두고 거꾸로 치운다.
 * 준비하다 실패해도 그때까지 만든 것을 모두 치우고, 하나가 치우다 실패해도 나머지는 계속 치운다.
 */
export function createParts() {
  const parts = [];
  return {
    /** 부품을 담고 그대로 돌려준다. null·undefined는 담지 않는다 */
    keep(part) {
      if (part) parts.push(part);
      return part;
    },
    disposeAll() {
      while (parts.length) {
        const part = parts.pop();
        try {
          part.dispose();
        } catch (e) {
          console.error(e);
        }
      }
    },
  };
}
