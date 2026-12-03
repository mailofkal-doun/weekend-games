import { test, expect, vi } from 'vitest';
import { createUpdateGate, checkWhenVisible } from '../src/update-gate.js';

function gateAt(route) {
  const where = { route };
  const reload = vi.fn();
  const gate = createUpdateGate({ isHub: () => where.route === 'hub', reload });
  return { where, reload, gate };
}

test('허브에서 새 버전이 오면 바로 한 번 다시 불러온다', () => {
  const { reload, gate } = gateAt('hub');
  gate.needReload();
  expect(reload).toHaveBeenCalledTimes(1);
  gate.hubShown();
  expect(reload).toHaveBeenCalledTimes(1);
});

test('게임 중에는 다시 불러오지 않고, 허브로 돌아오면 정확히 한 번', () => {
  const { where, reload, gate } = gateAt('play');
  gate.needReload();
  expect(reload).not.toHaveBeenCalled();
  where.route = 'hub';
  gate.hubShown();
  expect(reload).toHaveBeenCalledTimes(1);
  gate.hubShown();
  expect(reload).toHaveBeenCalledTimes(1);
});

test('새 버전이 없으면 허브를 그려도 다시 불러오지 않는다', () => {
  const { reload, gate } = gateAt('hub');
  gate.hubShown();
  expect(reload).not.toHaveBeenCalled();
});

function fakeDoc() {
  const doc = new EventTarget();
  doc.visibilityState = 'visible';
  doc.show = (state) => {
    doc.visibilityState = state;
    doc.dispatchEvent(new Event('visibilitychange'));
  };
  return doc;
}

test('앱이 다시 보일 때마다 업데이트를 한 번씩 확인하고, 숨을 때는 확인하지 않는다', async () => {
  const doc = fakeDoc();
  const registration = { update: vi.fn(() => Promise.resolve()) };
  checkWhenVisible(registration, doc);
  doc.show('hidden');
  expect(registration.update).not.toHaveBeenCalled();
  doc.show('visible');
  expect(registration.update).toHaveBeenCalledTimes(1);
  doc.show('hidden');
  doc.show('visible');
  expect(registration.update).toHaveBeenCalledTimes(2);
});

test('업데이트 확인이 실패해도(오프라인) 예외가 새지 않고, 등록이 없으면 아무것도 달지 않는다', async () => {
  const doc = fakeDoc();
  const registration = { update: vi.fn(() => Promise.reject(new Error('offline'))) };
  checkWhenVisible(registration, doc);
  doc.show('visible');
  await new Promise((r) => setTimeout(r, 0));
  expect(registration.update).toHaveBeenCalledTimes(1);
  const spy = vi.spyOn(doc, 'addEventListener');
  checkWhenVisible(undefined, doc);
  expect(spy).not.toHaveBeenCalled();
});
