import { test, expect } from 'vitest';
import { PROTOCOL_VERSION, encode, decode, makeHello, checkHello } from '../src/kit/net/protocol.js';

test('decode: JSON이 아니거나 모르는 종류, 8KB 넘는 메시지는 null', () => {
  expect(decode('garbage')).toBe(null);
  expect(decode(JSON.stringify({ t: 'zzz' }))).toBe(null);
  expect(decode('{"t":"ping","p":"' + 'a'.repeat(9000) + '"}')).toBe(null);
  expect(decode(encode({ t: 'ping' }))).toEqual({ t: 'ping' });
});

test('decode: 배열, null, 객체가 아닌 값, 안쪽이 큰 메시지, 문자열이 아닌 입력은 null', () => {
  expect(decode('[{"t":"ping"}]')).toBe(null);
  expect(decode('null')).toBe(null);
  expect(decode('"ping"')).toBe(null);
  expect(decode('42')).toBe(null);
  expect(decode('{"t":["ping"]}')).toBe(null);
  expect(decode('{"t":"toString"}')).toBe(null);
  expect(decode(JSON.stringify({ t: 'pos', deep: { more: ['x'.repeat(8200)] } }))).toBe(null);
  expect(decode(new ArrayBuffer(8))).toBe(null);
  expect(decode(undefined)).toBe(null);
});

test('decode: 아는 종류는 그대로 돌려준다', () => {
  for (const t of ['hello', 'accept', 'reject', 'input', 'snap', 'start', 'pos', 'finish', 'ping', 'bye', 'who', 'say']) {
    expect(decode(encode({ t, n: 1 }))).toEqual({ t, n: 1 });
  }
});

test('hello: 같은 앱 버전만 통과, 모양이 틀리면 malformed', () => {
  expect(PROTOCOL_VERSION).toBe(1);
  expect(checkHello(makeHello('0.1.3'), '0.1.3')).toEqual({ ok: true });
  expect(checkHello(makeHello('0.1.2'), '0.1.3')).toEqual({ ok: false, reason: 'version' });
  expect(checkHello({ t: 'hello' }, '0.1.3')).toEqual({ ok: false, reason: 'malformed' });
  expect(checkHello({ ...makeHello('0.1.3'), v: 2 }, '0.1.3')).toEqual({ ok: false, reason: 'version' });
  expect(checkHello({ t: 'ping' }, '0.1.3')).toEqual({ ok: false, reason: 'malformed' });
  expect(checkHello(null, '0.1.3')).toEqual({ ok: false, reason: 'malformed' });
});
