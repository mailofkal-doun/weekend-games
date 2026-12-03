export function createSound() {
  const buffers = new Map();
  let ctx = null;

  function getCtx() {
    if (ctx) return ctx;
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  const sound = {
    muted: false,

    get state() {
      return ctx ? ctx.state : 'none';
    },

    async load(name, url) {
      try {
        const c = getCtx();
        if (!c) return;
        const res = await fetch(url);
        const data = await res.arrayBuffer();
        buffers.set(name, await c.decodeAudioData(data));
      } catch {
        // 소리가 없어도 게임은 계속된다
      }
    },

    play(name, opts = {}) {
      try {
        if (sound.muted || !ctx) return;
        const buf = buffers.get(name);
        if (!buf) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = opts.rate ?? 1;
        const gain = ctx.createGain();
        gain.gain.value = opts.volume ?? 1;
        src.connect(gain).connect(ctx.destination);
        src.start();
      } catch {
        // 재생 실패는 무시
      }
    },

    unlock() {
      try {
        const c = getCtx();
        if (c && c.state === 'suspended') c.resume()?.catch?.(() => {});
      } catch {
        // 무시
      }
    },
  };
  return sound;
}

const UNLOCK_EVENTS = ['pointerup', 'touchend', 'keydown'];

/**
 * 터치 활성화 이벤트마다 unlock()을 시도한다. 리스너는 떼지 않는다:
 * 전화가 오거나 다른 앱에 다녀와 다시 suspended가 되면 다음 터치에서 다시 깨운다(running이면 아무것도 안 한다).
 */
export function wireUnlock(sound, target = globalThis) {
  const handler = () => sound.unlock();
  for (const ev of UNLOCK_EVENTS) target.addEventListener(ev, handler);
}
