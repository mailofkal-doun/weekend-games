import { test, expect, vi, afterEach } from 'vitest';
import { renderCredits } from '../src/hub/hub.js';

/** createElement만 흉내 낸 가짜 document. 붙인 순서대로 글자를 모을 수 있다 */
function fakeDocument() {
  const node = (tag) => ({
    tag,
    className: '',
    textContent: '',
    children: [],
    style: { setProperty() {} },
    append(...kids) {
      this.children.push(...kids);
    },
    replaceChildren(...kids) {
      this.children = kids;
    },
  });
  return { createElement: node, root: node('div') };
}
const lines = (n) => [n.textContent, ...n.children.flatMap(lines)].filter(Boolean);

afterEach(() => vi.unstubAllGlobals());

test('만든 사람들 화면에 제목 글꼴과 라이선스(OFL 1.1)가 나온다', () => {
  const doc = fakeDocument();
  vi.stubGlobal('document', doc);
  renderCredits(doc.root);
  const text = lines(doc.root);
  expect(text).toContain('제목 글꼴: Black Han Sans (SIL Open Font License 1.1)');
  expect(text).toContain('그림·소리 자료: Kenney (CC0)');
});
